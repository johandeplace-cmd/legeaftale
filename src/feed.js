import { danish, addDays, fmt } from './util.js';

const icsEsc = s => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
// Linjer over 75 bytes skal foldes. 60 tegn holder også med æ, ø og å.
const fold = l => l.replace(/(.{60})(?=.)/gu, '$1\r\n ');

/** Kalenderabonnement med familiens aftalte lege. Tokenet i adressen er hemmeligt. */
export async function feed(env, token) {
  const { results } = await env.DB.prepare(`SELECT p.*, k.id kid, k.name, vk.name venue, vf.addr v_addr, vk.family_id vfam, f.id fid,
      EXISTS (SELECT 1 FROM links l JOIN kids a ON a.id = l.kid_id JOIN kids b ON b.id = l.friend_id
        WHERE l.status = 'ven' AND a.family_id = f.id AND b.family_id = vk.family_id) ven,
      (SELECT group_concat(n, ', ') FROM (SELECT name n FROM kids WHERE id = p.kid_id AND id <> k.id
        UNION ALL SELECT x.name FROM guests g JOIN kids x ON x.id = g.kid_id WHERE g.play_id = p.id AND g.st = 'ja' AND x.id <> k.id)) med
    FROM families f JOIN kids k ON k.family_id = f.id
    JOIN plays p ON p.status = 'aftalt' AND (p.kid_id = k.id OR p.id IN (SELECT play_id FROM guests WHERE kid_id = k.id AND st = 'ja'))
    LEFT JOIN kids vk ON vk.id = p.venue_id LEFT JOIN families vf ON vf.id = vk.family_id
    WHERE f.feed = ? AND p.d >= ?`).bind(token, addDays(danish().day, -30)).all();
  const at = (d, h) => d.replace(/-/g, '') + 'T' + fmt(h).replace(':', '') + '00';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Legeaftale//DA', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Legeaftaler', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Copenhagen',
    'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'END:DAYLIGHT', 'END:VTIMEZONE'];
  for (const p of results.filter(p => p.med)) {
    const place = p.venue ? (p.vfam === p.fid ? 'Hjemme hos os' : 'Hjemme hos ' + p.venue) : p.place, addr = p.venue ? (p.vfam === p.fid || p.ven ? p.v_addr : '') : p.addr;
    lines.push('BEGIN:VEVENT', `UID:${p.id}-${p.kid}@legeaftale`, `DTSTAMP:${new Date(p.created).toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART;TZID=Europe/Copenhagen:${at(p.d, p.s)}`, `DTEND;TZID=Europe/Copenhagen:${at(p.d, p.e)}`,
      `SUMMARY:${icsEsc(`${p.name} leger med ${p.med}`)}`, `LOCATION:${icsEsc([place, addr].filter(Boolean).join(', '))}`, 'END:VEVENT');
  }
  return lines.concat('END:VCALENDAR', '').map(fold).join('\r\n');
}
