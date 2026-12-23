// The leaderboard. Runs on Vercel and keeps its data in an Upstash Redis database.
// GET: the best 50.  POST: join or send a new total.  DELETE: remove your entry.
import {say, no, redis, guard, body, sha, ipOf, read} from './_lib.mjs';

// the browser keeps a secret id; only a fingerprint of it is stored, so nobody can read ids out of the board and use them
const memberOf = id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) ? sha('crosstalk:' + id).slice(0, 24) : null;
const RUDE = /fuck|shit|cunt|nigg|fagg|hitler|nazi|rape|porn|penis|vagina|fotze|hure|wichs|schlampe|arschl|sieg ?heil/;
const plain = n => n.toLowerCase().replace(/[013457]/g, c => ({0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't'})[c]).replace(/[_-]/g, '');
const nameOk = n => typeof n === 'string' && n === n.trim() && /^[\p{L}\p{N}_ -]{3,16}$/u.test(n);

const tooFast = async req => {
  const key = 'rate:' + ipOf(req), [n] = await redis(['INCR', key], ['EXPIRE', key, '60', 'NX']);
  return n > 20;
};

export const GET = guard(async () => {
  const [ids] = await redis(['ZRANGE', 'board', '0', '49', 'REV']);
  if (!ids.length) return say(200, {rows: []});
  const [rows] = await redis(['HMGET', 'rows', ...ids]);
  return say(200, {rows: rows.filter(Boolean).map(read).map(({name, total, stage}) => ({name, total, stage}))}, {'cache-control': 'public, s-maxage=15, stale-while-revalidate=30'});
});

export const POST = guard(async req => {
  const b = await body(req), me = memberOf(b?.id);
  if (!b || !me) return no(400, 'odd');
  if (!nameOk(b.name)) return no(400, 'name');
  if (RUDE.test(plain(b.name))) return no(400, 'word');
  const {total, stage, t} = b, whole = (v, m) => Number.isFinite(v) ? Math.max(0, Math.min(m, Math.floor(v))) : 0;
  // a limit that no real game can reach: money per place
  if (!Number.isFinite(total) || !Number.isInteger(stage) || !Number.isFinite(t) || total < 0 || t < 0 || stage < 0 || stage > 60 || total > 1e21 * 1000 ** stage) return no(400, 'odd');
  if (await tooFast(req)) return no(429, 'slow');
  const low = b.name.toLowerCase();
  const [[owner], old, list, out] = await redis(['HMGET', 'names', low], ['HGET', 'rows', me], ['LRANGE', 'cmd:' + me, '0', '-1'], ['HGET', 'out', me]);
  // taken off the board by the admin: only pressing Join brings a player back
  if (out && b.join !== true) return no(410, 'removed');
  if (owner && owner !== me) return no(409, 'taken');
  const was = read(old), ack = whole(b.ack, 1e12), now = Date.now();
  // orders from the admin page: drop those the game has carried out, hand over the rest
  const done = list.filter(c => read(c).n <= ack), cmds = list.map(read).filter(c => c.n > ack);
  if (done.length) await redis(...done.map(c => ['LREM', 'cmd:' + me, '1', typeof c === 'string' ? c : JSON.stringify(c)]));
  if (out) await redis(['HDEL', 'out', me]);
  if (!owner) { const [mine] = await redis(['HSETNX', 'names', low, me]); if (!mine) return no(409, 'taken') }
  if (was && was.name.toLowerCase() !== low) await redis(['HDEL', 'names', was.name.toLowerCase()]);
  // starting over never lowers a score, and until the game has carried out a reset its old score does not count
  const waits = cmds.some(c => c.do === 'reset'), keepOld = was && (waits || was.total > total);
  const row = {...(keepOld ? was : {total, stage, t: Math.floor(t)}), name: b.name, joined: was?.joined || was?.at || now, at: now, v: String(b.v || '').slice(0, 12),
    now: waits ? {total: 0, stage: 0, t: 0, money: 0, blends: 0} : {total, stage, t: Math.floor(t), money: whole(b.money, 1e300), blends: whole(b.blends, 28)}};
  const [, , rank] = await redis(['HSET', 'rows', me, JSON.stringify(row)], ['ZADD', 'board', String(row.total), me], ['ZREVRANK', 'board', me], ['HSET', 'days:' + me, new Date(now).toISOString().slice(0, 10), String(row.now.total)]);
  return say(200, {rank: rank + 1, total: row.total, stage: row.stage, ...(cmds.length ? {cmds} : {})});
});

export const DELETE = guard(async req => {
  const me = memberOf((await body(req))?.id);
  if (!me) return no(400, 'odd');
  if (await tooFast(req)) return no(429, 'slow');
  const [old] = await redis(['HGET', 'rows', me]);
  if (old) { const o = read(old); await redis(['HDEL', 'names', o.name.toLowerCase()], ['HDEL', 'rows', me], ['ZREM', 'board', me], ['DEL', 'cmd:' + me], ['DEL', 'days:' + me]) }
  return say(200, {});
});
