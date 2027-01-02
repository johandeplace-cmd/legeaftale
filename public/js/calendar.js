import { getText } from './api.js';

const pad = n => String(n).padStart(2, '0');
const dayKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

/** Finder optaget tid i en iCal-tekst fra dag `from` og `days` dage frem. Køres på telefonen, så aftalernes titler ikke gemmes på serveren. */
export function busy(ICAL, text, from, days) {
  const start = new Date(from + 'T00:00:00'), end = new Date(start);
  end.setDate(end.getDate() + days);
  const comp = new ICAL.Component(ICAL.parse(text)), out = [];
  for (const z of comp.getAllSubcomponents('vtimezone')) {
    const tz = new ICAL.Timezone(z);
    if (!ICAL.TimezoneService.has(tz.tzid)) ICAL.TimezoneService.register(tz);
  }
  const all = comp.getAllSubcomponents('vevent').map(e => new ICAL.Event(e));
  const masters = all.filter(e => !e.isRecurrenceException());
  for (const x of all.filter(e => e.isRecurrenceException())) masters.find(m => m.uid === x.uid)?.relateException(x);

  const add = (ev, s, e) => {
    const c = ev.component;
    if (s.isDate || c.getFirstPropertyValue('status') === 'CANCELLED' || c.getFirstPropertyValue('transp') === 'TRANSPARENT') return;
    const a = s.toJSDate(), b = e.toJSDate();
    if (b <= start || a >= end) return;
    // Del på dage, og rund ud til hele halve timer inden for appens døgn, kl. 8-20.
    for (const d = new Date(Math.max(a, start)); d < b && d < end; d.setDate(d.getDate() + 1), d.setHours(0, 0, 0, 0)) {
      const h = t => (dayKey(t) === dayKey(d) ? t.getHours() + t.getMinutes() / 60 : t < d ? 0 : 24);
      const from = Math.max(8, Math.floor(h(a) * 2) / 2), to = Math.min(20, Math.ceil(h(b) * 2) / 2);
      if (to > from) out.push({ d: dayKey(d), s: from, e: to, t: ev.summary || 'Optaget' });
    }
  };
  for (const ev of masters) {
    if (!ev.isRecurring()) { if (ev.startDate && ev.endDate) add(ev, ev.startDate, ev.endDate); continue; }
    const it = ev.iterator();
    for (let n = 0, t; n < 5000 && (t = it.next()); n++) {
      if (t.toJSDate() >= end) break;
      const o = ev.getOccurrenceDetails(t);
      add(o.item, o.startDate, o.endDate);
    }
  }
  return out.sort((x, y) => (x.d + pad(x.s) < y.d + pad(y.s) ? -1 : 1));
}

export async function loadCalendars(cals, kidIds, from, days) {
  if (!cals.length) return { events: [], failed: [] };
  const { default: ICAL } = await import('/vendor/ical.min.js');
  const events = [], failed = [];
  await Promise.all(cals.map(async c => {
    try {
      const b = busy(ICAL, await getText('calendar/' + c.id), from, days);
      for (const kid of c.kid ? [c.kid] : kidIds) events.push(...b.map(e => ({ ...e, kid, src: c.name })));
    } catch { failed.push(c.name); }
  }));
  return { events, failed };
}
