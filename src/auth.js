import { danish, fail, rand, sha, text } from './util.js';

const COOKIE = '__Host-lg';
const TTL = 180 * 864e5;

/* Adgangskoden forlader aldrig telefonen. Klienten strækker den med PBKDF2 (600.000 runder) og sender
   en 256-bit nøgle, som her gemmes saltet og hashet. Det holder også CPU-forbruget nede i Workeren. */
const checkKey = k => (typeof k === 'string' && /^[0-9a-f]{64}$/.test(k) ? k : fail('Ugyldig adgangskode'));
export const checkEmail = v => {
  const e = text(v, 200).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : fail('Skriv en gyldig e-mail');
};
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

function recoveryCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  while (s.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(24))) if (b < 248 && s.length < 16) s += abc[b % 31];
  return s.match(/.{4}/g).join('-');
}
const normCode = c => text(c, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');

async function limit(env, key, max, windowMs) {
  const now = Date.now();
  const r = await env.DB.batch([
    env.DB.prepare('INSERT INTO attempts (key, at) VALUES (?, ?)').bind(key, now),
    env.DB.prepare('SELECT count(*) n FROM attempts WHERE key = ? AND at > ?').bind(key, now - windowMs),
  ]);
  if (r[1].results[0].n > max) fail('For mange forsøg. Vent lidt, og prøv igen.', 429);
}
const ip = req => req.headers.get('cf-connecting-ip') || 'lokal';

const cookie = (v, age) => `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export async function startSession(env, userId) {
  const token = rand(32);
  await env.DB.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)').bind(await sha(token), userId, Date.now() + TTL).run();
  return cookie(token, TTL / 1000);
}
export const clearCookie = cookie('', 0);
const readToken = req => (req.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-lg=([0-9a-f]{64})/)?.[1];

export async function currentUser(env, req) {
  const t = readToken(req);
  if (!t) return null;
  return env.DB.prepare('SELECT u.id, u.family_id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?')
    .bind(await sha(t), Date.now()).first();
}
export async function logout(env, req) {
  const t = readToken(req);
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha(t)).run();
}

export const checkBirth = v => {
  const today = danish().day;
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v) || v > today.slice(0, 7) || +v.slice(0, 4) < +today.slice(0, 4) - 17) fail('Vælg barnets fødselsmåned');
  return v;
};
export const getInvite = (env, code) =>
  env.DB.prepare('SELECT i.*, k.name AS kid FROM invites i LEFT JOIN kids k ON k.id = i.kid_id WHERE i.code = ? AND i.expires > ?').bind(text(code, 64), Date.now()).first();

export async function signup(env, req, b) {
  await limit(env, 'opret:' + ip(req), 10, 36e5);
  const email = checkEmail(b.email), key = checkKey(b.key), name = text(b.name, 60, 'Dit navn');
  if (b.consent !== true) fail('Du skal acceptere, at oplysningerne gemmes');
  let join = null;
  if (b.join) {
    join = await getInvite(env, b.join);
    if (join?.type !== 'voksen') fail('Linket er udløbet. Bed om et nyt.', 410);
  }
  const kid = join ? null : { name: text(b.kid?.name, 40, 'Barnets navn'), birth: checkBirth(b.kid?.birth) };
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) fail('Der findes allerede en konto med den e-mail. Log ind i stedet.', 409);

  const now = Date.now(), fam = join ? join.family_id : rand(), id = rand(), salt = rand(), code = recoveryCode();
  const q = [];
  if (join) q.push(env.DB.prepare('DELETE FROM invites WHERE code = ?').bind(join.code));
  else q.push(env.DB.prepare('INSERT INTO families (id, feed, created) VALUES (?, ?, ?)').bind(fam, rand(24), now));
  q.push(env.DB.prepare('INSERT INTO users (id, family_id, email, name, salt, hash, recovery, consent_at, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, fam, email, name, salt, await sha(salt + key), await sha(normCode(code)), now, now));
  if (kid) q.push(env.DB.prepare('INSERT INTO kids (id, family_id, name, birth, created) VALUES (?, ?, ?, ?, ?)').bind(rand(8), fam, kid.name, kid.birth, now));
  await env.DB.batch(q);
  return { user: { id, family_id: fam, name, email }, recovery: code };
}

export async function login(env, req, b) {
  const email = checkEmail(b.email), key = checkKey(b.key);
  await limit(env, 'ip:' + ip(req), 40, 9e5);
  await limit(env, 'login:' + email, 10, 9e5);
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!same(await sha((u?.salt || 'x') + key), u?.hash || 'x'.repeat(64))) fail('E-mail eller adgangskode er forkert', 401);
  return u;
}

export async function reset(env, req, b) {
  const email = checkEmail(b.email), key = checkKey(b.key);
  await limit(env, 'ip:' + ip(req), 40, 9e5);
  await limit(env, 'nulstil:' + email, 10, 9e5);
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!same(await sha(normCode(b.code)), u?.recovery || 'x'.repeat(64))) fail('E-mail eller gendannelseskode er forkert', 401);
  const salt = rand(), code = recoveryCode();
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET salt = ?, hash = ?, recovery = ? WHERE id = ?').bind(salt, await sha(salt + key), await sha(normCode(code)), u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
  ]);
  return { user: u, recovery: code };
}
