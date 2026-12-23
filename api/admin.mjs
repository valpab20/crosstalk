// The admin page talks to this. Every request needs the password from the ADMIN_KEY setting in Vercel.
// GET: all players.  GET ?player=: one player's days and waiting orders.  POST: add money, reset, undo a reset, cancel an order, or remove the player from the leaderboard.
import {timingSafeEqual} from 'node:crypto';
import {say, no, redis, guard, body, sha, ipOf, read} from './_lib.mjs';

const locked = fn => guard(async req => {
  const key = process.env.ADMIN_KEY;
  if (!key || key.length < 12) return no(503, 'key');
  const slot = 'tries:' + ipOf(req), [tries] = await redis(['GET', slot]);
  if (+tries >= 10) return no(429, 'slow');
  const given = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!timingSafeEqual(Buffer.from(sha(given)), Buffer.from(sha(key)))) { await redis(['INCR', slot], ['EXPIRE', slot, '900', 'NX']); return no(401, 'wrong') }
  return fn(req);
});
const isPlayer = m => typeof m === 'string' && /^[0-9a-f]{24}$/.test(m);

export const GET = locked(async req => {
  const one = new URL(req.url, 'http://x').searchParams.get('player');
  if (one !== null) {
    if (!isPlayer(one)) return no(400, 'odd');
    const [days, cmds] = await redis(['HGETALL', 'days:' + one], ['LRANGE', 'cmd:' + one, '0', '-1']), list = [];
    if (Array.isArray(days)) for (let i = 0; i < days.length; i += 2) list.push([days[i], +days[i + 1]]); else for (const d in days || {}) list.push([d, +days[d]]);
    return say(200, {days: list.sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-90), cmds: cmds.map(read)});
  }
  const [ids, log] = await redis(['ZRANGE', 'board', '0', '1999', 'REV'], ['LRANGE', 'log', '0', '49']);
  if (!ids.length) return say(200, {players: [], log: log.map(read)});
  const [rows, ...waiting] = await redis(['HMGET', 'rows', ...ids], ...ids.map(m => ['LLEN', 'cmd:' + m]));
  return say(200, {players: ids.map((id, i) => ({id, waiting: waiting[i], ...read(rows[i])})).filter(p => p.name), log: log.map(read)});
});

export const POST = locked(async req => {
  const b = await body(req);
  if (!b || !isPlayer(b.player)) return no(400, 'odd');
  const [old, list] = await redis(['HGET', 'rows', b.player], ['LRANGE', 'cmd:' + b.player, '0', '-1']), row = read(old);
  if (!row) return no(404, 'gone');
  const note = c => ['LPUSH', 'log', JSON.stringify({at: Date.now(), name: row.name, ...c})], trim = ['LTRIM', 'log', '0', '199'];
  if (b.do === 'cancel') {
    const c = list.find(x => read(x).n === b.n);
    if (!c) return no(404, 'late');
    await redis(['LREM', 'cmd:' + b.player, '1', typeof c === 'string' ? c : JSON.stringify(c)], note({do: 'cancel'}), trim);
    return say(200, {});
  }
  // open games keep sending their score, so the removed player is remembered until they join again by hand
  if (b.do === 'remove') {
    await redis(['HSET', 'out', b.player, String(Date.now())], ['HDEL', 'names', row.name.toLowerCase()], ['HDEL', 'rows', b.player], ['ZREM', 'board', b.player], ['DEL', 'cmd:' + b.player], ['DEL', 'days:' + b.player], note({do: 'remove'}), trim);
    return say(200, {});
  }
  if (!['add', 'reset', 'undo'].includes(b.do)) return no(400, 'odd');
  if (b.do === 'add' && !(Number.isFinite(b.amount) && b.amount >= 1 && b.amount <= 1e100)) return no(400, 'amount');
  if (list.length >= 20) return no(409, 'full');
  const [n] = await redis(['INCR', 'cmdn']), c = {n, do: b.do, ...(b.do === 'add' ? {amount: Math.floor(b.amount), count: b.count === true} : {})};
  const all = [['RPUSH', 'cmd:' + b.player, JSON.stringify(c)], note({do: b.do, amount: c.amount, count: c.count}), trim];
  // a reset empties the leaderboard entry straight away; the game follows as soon as it is open
  if (b.do === 'reset') all.push(['HSET', 'rows', b.player, JSON.stringify({...row, total: 0, stage: 0, t: 0, now: {total: 0, stage: 0, t: 0, money: 0, blends: 0}})], ['ZADD', 'board', '0', b.player]);
  await redis(...all);
  return say(200, {n});
});
