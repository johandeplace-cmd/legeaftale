import test from 'node:test';
import assert from 'node:assert/strict';
import ICAL from 'ical.js';
import { busy } from '../public/js/calendar.js';

process.env.TZ = 'Europe/Copenhagen';
const TZ = 'BEGIN:VTIMEZONE\r\nTZID:Europe/Copenhagen\r\nBEGIN:STANDARD\r\nDTSTART:19701025T030000\r\nRRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nEND:STANDARD\r\nBEGIN:DAYLIGHT\r\nDTSTART:19700329T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE\r\n';
const cal = (...ev) => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n' + TZ + ev.map((e, i) => `BEGIN:VEVENT\r\n${/UID/.test(e) ? '' : `UID:${i}\r\n`}${e}\r\nEND:VEVENT\r\n`).join('') + 'END:VCALENDAR';
const run = (...ev) => busy(ICAL, cal(...ev), '2027-01-04', 14);
const L = 'TZID=Europe/Copenhagen';

test('enkelt aftale rundes ud til halve timer, også i UTC', () => {
  assert.deepEqual(run(`DTSTART;${L}:20270105T161000\r\nDTEND;${L}:20270105T165000\r\nSUMMARY:Svømning`), [{ d: '2027-01-05', s: 16, e: 17, t: 'Svømning' }]);
  assert.deepEqual(run('DTSTART:20270105T150000Z\r\nDTEND:20270105T160000Z')[0], { d: '2027-01-05', s: 16, e: 17, t: 'Optaget' });
});
test('ugentlig aftale med undtagelse og flytning', () => {
  const r = run(`UID:a\r\nDTSTART;${L}:20260901T160000\r\nDTEND;${L}:20260901T170000\r\nRRULE:FREQ=WEEKLY\r\nSUMMARY:Fodbold`,
    `UID:a\r\nRECURRENCE-ID;${L}:20270112T160000\r\nDTSTART;${L}:20270113T150000\r\nDTEND;${L}:20270113T160000\r\nSUMMARY:Fodbold`);
  assert.deepEqual(r.map(x => [x.d, x.s]), [['2027-01-05', 16], ['2027-01-13', 15]]);
});
test('heldags-, aflyste, frie og gamle aftaler tæller ikke', () => {
  assert.deepEqual(run('DTSTART;VALUE=DATE:20270105\r\nDTEND;VALUE=DATE:20270106', `DTSTART;${L}:20270105T160000\r\nDTEND;${L}:20270105T170000\r\nSTATUS:CANCELLED`,
    `DTSTART;${L}:20270105T160000\r\nDTEND;${L}:20270105T170000\r\nTRANSP:TRANSPARENT`, `DTSTART;${L}:20261205T160000\r\nDTEND;${L}:20261205T170000`), []);
});
test('aftale over midnat deles på dage', () => {
  assert.deepEqual(run(`DTSTART;${L}:20270105T180000\r\nDTEND;${L}:20270106T100000`).map(x => [x.d, x.s, x.e]), [['2027-01-05', 18, 20], ['2027-01-06', 8, 10]]);
});
