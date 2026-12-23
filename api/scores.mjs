// The leaderboard. Runs on Vercel and keeps its data in an Upstash Redis database.
// GET: the best 50.  POST: join or send a new total.  DELETE: remove your entry.
import {createHash} from 'node:crypto';

const env = end => Object.entries(process.env).find(([k, v]) => v && k.endsWith(end))?.[1];
const say = (status, body, head = {}) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json', 'cache-control': 'no-store', ...head}});
const no = (status, e) => say(status, {e});

async function redis(...commands) {
  const url = env('KV_REST_API_URL') || env('REDIS_REST_URL'), token = env('KV_REST_API_TOKEN') || env('REDIS_REST_TOKEN');
  if (!url || !token) throw 'setup';
  const r = await fetch(url.replace(/\/$/, '') + '/pipeline', {method: 'POST', headers: {authorization: 'Bearer ' + token}, body: JSON.stringify(commands)});
  if (!r.ok) throw 'down';
  return (await r.json()).map(x => { if (x.error) throw 'down'; return x.result });
}

// the browser keeps a secret id; only a fingerprint of it is stored, so nobody can read ids out of the board and use them
const memberOf = id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id) ? createHash('sha256').update('crosstalk:' + id).digest('hex').slice(0, 24) : null;
const RUDE = /fuck|shit|cunt|nigg|fagg|hitler|nazi|rape|porn|penis|vagina|fotze|hure|wichs|schlampe|arschl|sieg ?heil/;
const plain = n => n.toLowerCase().replace(/[013457]/g, c => ({0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't'})[c]).replace(/[_-]/g, '');
const nameOk = n => typeof n === 'string' && n === n.trim() && /^[\p{L}\p{N}_ -]{3,16}$/u.test(n);

const guard = fn => async req => {
  try { return await fn(req) } catch (e) { return no(503, e === 'setup' ? 'setup' : 'down') }
};
const body = async req => { try { const t = await req.text(); return t.length < 2000 ? JSON.parse(t) : null } catch { return null } };
const tooFast = async req => {
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim(), key = 'rate:' + createHash('sha256').update(ip).digest('hex').slice(0, 16);
  const [n] = await redis(['INCR', key], ['EXPIRE', key, '60', 'NX']);
  return n > 20;
};

export const GET = guard(async () => {
  const [ids] = await redis(['ZRANGE', 'board', '0', '49', 'REV']);
  if (!ids.length) return say(200, {rows: []});
  const [rows] = await redis(['HMGET', 'rows', ...ids]);
  return say(200, {rows: rows.filter(Boolean).map(r => typeof r === 'string' ? JSON.parse(r) : r).map(({name, total, stage}) => ({name, total, stage}))}, {'cache-control': 'public, s-maxage=15, stale-while-revalidate=30'});
});

export const POST = guard(async req => {
  const b = await body(req), me = memberOf(b?.id);
  if (!b || !me) return no(400, 'odd');
  if (!nameOk(b.name)) return no(400, 'name');
  if (RUDE.test(plain(b.name))) return no(400, 'word');
  const {total, stage, t} = b;
  // limits a real game can never reach: money per place, and at least ten minutes for every place left behind
  if (!Number.isFinite(total) || !Number.isInteger(stage) || !Number.isFinite(t) || total < 0 || stage < 0 || stage > 60 || t < stage * 600 || total > 1e21 * 1000 ** stage) return no(400, 'odd');
  if (await tooFast(req)) return no(429, 'slow');
  const low = b.name.toLowerCase();
  const [[owner], old] = await redis(['HMGET', 'names', low], ['HGET', 'rows', me]);
  if (owner && owner !== me) return no(409, 'taken');
  const was = old ? (typeof old === 'string' ? JSON.parse(old) : old) : null;
  if (!owner) { const [mine] = await redis(['HSETNX', 'names', low, me]); if (!mine) return no(409, 'taken') }
  if (was && was.name.toLowerCase() !== low) await redis(['HDEL', 'names', was.name.toLowerCase()]);
  // starting over never lowers a score
  const row = was && was.total > total ? {...was, name: b.name} : {name: b.name, total, stage, t: Math.floor(t), at: Date.now()};
  const [, , rank] = await redis(['HSET', 'rows', me, JSON.stringify(row)], ['ZADD', 'board', String(row.total), me], ['ZREVRANK', 'board', me]);
  return say(200, {rank: rank + 1, total: row.total, stage: row.stage});
});

export const DELETE = guard(async req => {
  const me = memberOf((await body(req))?.id);
  if (!me) return no(400, 'odd');
  if (await tooFast(req)) return no(429, 'slow');
  const [old] = await redis(['HGET', 'rows', me]);
  if (old) { const o = typeof old === 'string' ? JSON.parse(old) : old; await redis(['HDEL', 'names', o.name.toLowerCase()], ['HDEL', 'rows', me], ['ZREM', 'board', me]) }
  return say(200, {});
});
