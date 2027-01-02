/* Web push uden indhold: serveren vækker kun telefonen, og service workeren henter selv teksten med
   brugerens login. Så ser Apple, Google og Mozilla aldrig navne eller tidspunkter. */
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = new TextEncoder();
const EC = { name: 'ECDSA', namedCurve: 'P-256' };

const HOSTS = ['fcm.googleapis.com', '.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];
export function okEndpoint(v) {
  let u;
  try { u = new URL(v); } catch { return false; }
  return u.protocol === 'https:' && !u.port && String(v).length < 1000 && HOSTS.some(h => (h[0] === '.' ? u.hostname.endsWith(h) : u.hostname === h));
}

export async function vapid(env) {
  const get = () => env.DB.prepare("SELECT value FROM config WHERE key = 'vapid'").first('value');
  let v = await get();
  if (!v) {
    const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
    const made = JSON.stringify({ pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)), jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) });
    await env.DB.prepare("INSERT OR IGNORE INTO config (key, value) VALUES ('vapid', ?)").bind(made).run();
    v = await get();
  }
  return JSON.parse(v);
}

export async function pushTo(env, familyIds) {
  if (!familyIds.length) return;
  const { results } = await env.DB.prepare('SELECT s.endpoint FROM subs s JOIN users u ON u.id = s.user_id WHERE u.family_id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify([...new Set(familyIds)])).all();
  if (!results.length) return;
  const v = await vapid(env);
  const key = await crypto.subtle.importKey('jwk', v.jwk, EC, false, ['sign']);
  const jwts = {};
  const jwt = aud => (jwts[aud] ??= (async () => {
    const body = b64(enc.encode('{"typ":"JWT","alg":"ES256"}')) + '.' +
      b64(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.CONTACT ? 'mailto:' + env.CONTACT : 'https://github.com/johandeplace-cmd/legeaftale' })));
    return body + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(body)));
  })());
  await Promise.allSettled(results.map(async ({ endpoint }) => {
    const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '7200', Urgency: 'high', Authorization: `vapid t=${await jwt(new URL(endpoint).origin)}, k=${v.pub}` } });
    if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint).run();
  }));
}

/** Gemmer beskeder til familier og vækker deres telefoner. items: [familyId, titel, tekst, fane?] */
export async function notify(env, ctx, items) {
  if (!items.length) return;
  const now = Date.now();
  const st = env.DB.prepare('INSERT INTO notes (family_id, title, body, tab, at) VALUES (?, ?, ?, ?, ?)');
  await env.DB.batch(items.map(([f, t, b, tab]) => st.bind(f, t, b, tab || 'aftaler', now)));
  ctx.waitUntil(pushTo(env, items.map(i => i[0])));
}
