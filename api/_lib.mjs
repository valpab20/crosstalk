// shared by the leaderboard and the admin page. The underscore keeps Vercel from turning this file into an address of its own
import {createHash} from 'node:crypto';

export const env = end => Object.entries(process.env).find(([k, v]) => v && k.endsWith(end))?.[1];
export const say = (status, body, head = {}) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json', 'cache-control': 'no-store', ...head}});
export const no = (status, e) => say(status, {e});

export async function redis(...commands) {
  const url = env('KV_REST_API_URL') || env('REDIS_REST_URL'), token = env('KV_REST_API_TOKEN') || env('REDIS_REST_TOKEN');
  if (!url || !token) throw 'setup';
  const r = await fetch(url.replace(/\/$/, '') + '/pipeline', {method: 'POST', headers: {authorization: 'Bearer ' + token}, body: JSON.stringify(commands)});
  if (!r.ok) throw 'down';
  return (await r.json()).map(x => { if (x.error) throw 'down'; return x.result });
}

export const guard = fn => async req => {
  try { return await fn(req) } catch (e) { return no(503, e === 'setup' ? 'setup' : 'down') }
};
export const body = async req => { try { const t = await req.text(); return t.length < 2000 ? JSON.parse(t) : null } catch { return null } };
export const sha = t => createHash('sha256').update(t).digest('hex');
export const ipOf = req => sha((req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim()).slice(0, 16);
export const read = v => v == null ? null : typeof v === 'string' ? JSON.parse(v) : v;
