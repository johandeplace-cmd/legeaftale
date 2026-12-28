const enc = new TextEncoder();

/** Strækker adgangskoden på telefonen, så serveren aldrig får den at se. */
export async function passKey(email, password) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: enc.encode('legeaftale:v1:' + email.trim().toLowerCase()) }, base, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function call(path, opt) {
  let r;
  try { r = await fetch('/api/' + path, opt); } catch { throw Object.assign(new Error('Ingen forbindelse. Tjek nettet, og prøv igen.'), { status: 0 }); }
  if (r.ok) return r;
  const j = await r.json().catch(() => ({}));
  throw Object.assign(new Error(j.error || 'Der skete en fejl. Prøv igen om lidt.'), { status: r.status });
}
export const get = path => call(path).then(r => r.json());
export const getText = path => call(path).then(r => r.text());
export const post = (path, body = {}) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
