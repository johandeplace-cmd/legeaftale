import { ApiError, fail, text } from './util.js';
import { clearCookie, currentUser, getInvite, login, logout, reset, signup, startSession } from './auth.js';
import { actions, deleteAccount, exportData, fetchCalendar } from './actions.js';
import { loadState } from './state.js';
import { vapid } from './push.js';
import { feed } from './feed.js';
import { tick } from './cron.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});

async function body(req) {
  // JSON og samme oprindelse kræves, så andre sider ikke kan handle på brugerens vegne.
  if (req.headers.get('origin') !== new URL(req.url).origin) fail('Forespørgslen blev afvist', 403);
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) fail('Forkert format', 415);
  const t = await req.text();
  if (t.length > 20000) fail('For meget data', 413);
  let b;
  try { b = JSON.parse(t || '{}'); } catch { fail('Forkert format'); }
  return b && typeof b === 'object' ? b : fail('Forkert format');
}

async function open(req, env, name, b) {
  if (name === 'logout') { await logout(env, req); return json({ ok: 1 }, 200, { 'set-cookie': clearCookie }); }
  const r = name === 'signup' ? await signup(env, req, b) : name === 'reset' ? await reset(env, req, b) : { user: await login(env, req, b) };
  return json({ recovery: r.recovery, state: await loadState(env, r.user) }, 200, { 'set-cookie': await startSession(env, r.user.id) });
}

async function route(req, env, ctx) {
  const { pathname } = new URL(req.url), get = req.method === 'GET';
  if (pathname.startsWith('/cal/')) {
    const t = pathname.match(/^\/cal\/([0-9a-f]{48})\.ics$/)?.[1];
    if (!get || !t) return new Response('Findes ikke', { status: 404 });
    return new Response(await feed(env, t), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300' } });
  }
  const name = pathname.slice(5);
  if (get && name.startsWith('invite/')) {
    const i = await getInvite(env, name.slice(7));
    return i ? json({ type: i.type, kid: i.kid, by: i.by_name, tag: i.tag, circles: i.circles ? i.circles.split(',') : [] }) : fail('Linket er udløbet. Bed om et nyt.', 410);
  }
  if (get && name === 'config') return json({ contact: env.CONTACT || '' });
  if (!get && req.method !== 'POST') fail('Findes ikke', 404);
  const b = get ? null : await body(req);
  if (!get && ['signup', 'login', 'reset', 'logout'].includes(name)) return open(req, env, name, b);

  const user = (await currentUser(env, req)) || fail('Log ind for at fortsætte', 401);
  if (get) {
    if (name === 'state') return json(await loadState(env, user));
    if (name === 'push-key') return json({ key: (await vapid(env)).pub });
    if (name === 'export') return json(await exportData(env, user), 200, { 'content-disposition': 'attachment; filename="legeaftale-data.json"' });
    if (name.startsWith('calendar/')) {
      const c = await env.DB.prepare('SELECT url FROM calendars WHERE id = ? AND family_id = ?').bind(name.slice(9), user.family_id).first();
      return new Response(await fetchCalendar((c || fail('Findes ikke', 404)).url), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    }
    fail('Findes ikke', 404);
  }
  if (name === 'push-pull') {
    // Service workeren henter de beskeder, denne telefon endnu ikke har vist.
    const ep = text(b.endpoint, 1000), s = await env.DB.prepare('SELECT last_note FROM subs WHERE endpoint = ? AND user_id = ?').bind(ep, user.id).first();
    if (!s) return json({ notes: [] });
    const { results } = await env.DB.prepare('SELECT id, title, body, tab FROM notes WHERE family_id = ? AND id > ? ORDER BY id LIMIT 5').bind(user.family_id, s.last_note).all();
    if (results.length) await env.DB.prepare('UPDATE subs SET last_note = ? WHERE endpoint = ?').bind(results.at(-1).id, ep).run();
    return json({ notes: results });
  }
  if (name === 'account.delete') {
    await deleteAccount({ env, ctx, user, b });
    return json({ ok: 1 }, 200, { 'set-cookie': clearCookie });
  }
  if (!Object.hasOwn(actions, name)) fail('Findes ikke', 404);
  const extra = await actions[name]({ env, ctx, user, b });
  const me = await currentUser(env, req);
  return json({ ...extra, state: await loadState(env, me) });
}

export default {
  async fetch(req, env, ctx) {
    try {
      return await route(req, env, ctx);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Der skete en fejl hos os. Prøv igen om lidt.' }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    await tick(env, ctx, event.scheduledTime);
  },
};
