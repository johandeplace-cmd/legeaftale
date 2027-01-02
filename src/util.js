export const CIRCLES = ['skole', 'fritid', 'familie', 'lokal'];
export const HORIZON = 14; // dage man kan melde ledig og booke frem

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (message, status = 400) => { throw new ApiError(status, message); };

const enc = new TextEncoder();
export const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const rand = (bytes = 16) => hex(crypto.getRandomValues(new Uint8Array(bytes)));

const dk = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Copenhagen', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
/** Dansk dato og klokkeslæt (som decimaltime) for et tidspunkt i ms. */
export function danish(ms = Date.now()) {
  const p = Object.fromEntries(dk.formatToParts(ms).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour + p.minute / 60 };
}
export const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export function ageAt(birth, day) {
  const [y, m] = birth.split('-').map(Number), [Y, M] = day.split('-').map(Number);
  return Y - y - (M < m ? 1 : 0);
}

const DAYL = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MON = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const fmt = h => String(Math.floor(h)).padStart(2, '0') + ':' + (h % 1 ? '30' : '00');
export const when = p => {
  const d = new Date(p.d + 'T12:00:00Z');
  return `${DAYL[d.getUTCDay()]} ${d.getUTCDate()}. ${MON[d.getUTCMonth()]} kl. ${fmt(p.s)}-${fmt(p.e)}`;
};

// Validering af input. Alt fra klienten går gennem disse.
export const text = (v, max, name) => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  if (name && !s) fail(`${name} mangler`);
  return s;
};
export const circles = (v, required = true) => {
  const a = CIRCLES.filter(c => Array.isArray(v) && v.includes(c));
  if (required && !a.length) fail('Vælg mindst én kreds');
  return a.join(',');
};
export const split = s => (s ? s.split(',') : []);
export const hour = v => (typeof v === 'number' && v >= 8 && v <= 20 && v * 2 === Math.floor(v * 2) ? v : fail('Ugyldigt klokkeslæt'));
export const range = (s, e) => { hour(s); hour(e); if (e <= s) fail('Sluttid skal være efter starttid'); return [s, e]; };
export const futureDay = v => {
  const today = danish().day;
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v) || v < today || v >= addDays(today, HORIZON)) fail('Vælg en dag inden for de næste to uger');
  return v;
};
