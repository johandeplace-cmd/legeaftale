import { addDays, ageAt, danish, daysBetween, split, HORIZON } from './util.js';

const MINE = '(SELECT id FROM kids WHERE family_id = ?1)';
const VEN = `(SELECT friend_id FROM links WHERE status = 'ven' AND kid_id IN ${MINE})`;
/* Lege familien har noget med at gøre: egne, inviterede og venners åbne lege. Hvem der må se en åben leg afgøres i viewPlay. */
const PLAYS = `(SELECT p.id FROM plays p WHERE p.status <> 'aflyst' AND p.d >= ?2 AND (
  p.kid_id IN ${MINE}
  OR p.id IN (SELECT play_id FROM guests WHERE kid_id IN ${MINE})
  OR (p.open = 1 AND p.d >= ?3 AND p.kid_id IN ${VEN})))`;

/** Må `viewer` (et barn-id) se en åben leg? Afgøres af værtens egne kredse. */
export const canSeeOpen = (play, hostLink) =>
  !!(play.open && play.status === 'aftalt' && hostLink?.status === 'ven' && !hostLink.hidden && split(play.circles).some(c => split(hostLink.circles).includes(c)));

const kort = k => ({ allergy: k.allergy, pets: k.pets, pickup: k.pickup, phone: k.phone, note: k.note });

/** Alt hvad en familie må se, samlet ét sted. Intet andet endpoint udleverer andre familiers data. */
export async function loadState(env, user) {
  const fid = user.family_id, today = danish().day, past = addDays(today, -365), end = addDays(today, HORIZON);
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const [fam, users, kids, links, parents, avail, plays, guests, ratings, notes, cals] = (await env.DB.batch([
    q('SELECT * FROM families WHERE id = ?1', fid),
    q('SELECT id, name, phone, email FROM users WHERE family_id = ?1 ORDER BY created', fid),
    q('SELECT * FROM kids WHERE family_id = ?1 ORDER BY birth, created', fid),
    q(`SELECT l.kid_id kid, l.status, l.circles, l.tag, l.wish, l.hidden, k.*, f.addr, f.note fnote,
         r.circles r_circles, r.hidden r_hidden, r.status r_status
       FROM links l JOIN kids k ON k.id = l.friend_id JOIN families f ON f.id = k.family_id
       LEFT JOIN links r ON r.kid_id = l.friend_id AND r.friend_id = l.kid_id
       WHERE l.kid_id IN ${MINE} ORDER BY k.name`, fid),
    q(`SELECT family_id, name, phone, email FROM users WHERE family_id IN
         (SELECT k.family_id FROM links l JOIN kids k ON k.id = l.friend_id WHERE l.kid_id IN ${MINE}) ORDER BY created`, fid),
    q(`SELECT * FROM avail WHERE d >= ?2 AND d < ?3 AND (kid_id IN ${MINE} OR kid_id IN ${VEN})`, fid, today, end),
    q(`SELECT p.*, h.name h_name, vk.name v_name, vk.family_id v_fam, vf.addr v_addr FROM plays p JOIN kids h ON h.id = p.kid_id
       LEFT JOIN kids vk ON vk.id = p.venue_id LEFT JOIN families vf ON vf.id = vk.family_id
       WHERE p.id IN ${PLAYS}`, fid, past, today),
    q(`SELECT g.*, k.name FROM guests g JOIN kids k ON k.id = g.kid_id WHERE g.play_id IN ${PLAYS}`, fid, past, today),
    q(`SELECT * FROM ratings WHERE kid_id IN ${MINE}`, fid),
    q('SELECT id, title, body, tab FROM notes WHERE family_id = ?1 ORDER BY id DESC LIMIT 20', fid),
    q('SELECT id, kid_id kid, name FROM calendars WHERE family_id = ?1', fid),
  ])).map(r => r.results);

  const by = (rows, k) => rows.reduce((m, r) => ((m[r[k]] ??= []).push(r), m), {});
  const gBy = by(guests, 'play_id'), aBy = by(avail, 'kid_id'), pBy = by(parents, 'family_id');
  const windows = id => Object.fromEntries((aBy[id] || []).map(a => [a.d, [a.s, a.e]]));
  const rate = Object.fromEntries(ratings.map(r => [r.play_id + r.kid_id, r.v]));
  const linkOf = Object.fromEntries(links.map(l => [l.kid + l.id, l]));
  const venFam = new Set(links.filter(l => l.status === 'ven').map(l => l.family_id));
  const people = {};

  const out = { upcoming: [], past: [] };
  for (const kid of kids) for (const p of plays) {
    const v = viewPlay(p, kid.id);
    if (v) (p.d >= today ? out.upcoming : out.past).push(v);
  }

  function viewPlay(p, me) {
    const own = p.kid_id === me, all = gBy[p.id] || [], mine = all.find(g => g.kid_id === me);
    if (!own) {
      if (p.status === 'forslag' || mine?.st === 'lukket') return null;
      const l = linkOf[me + p.kid_id];
      const asHostSees = l && { status: l.r_status, hidden: l.r_hidden, circles: l.r_circles };
      if (!mine && !(p.d >= today && canSeeOpen(p, asHostSees))) return null;
    }
    const meSt = own ? 'ja' : mine?.st || null;
    if (p.d < today && (p.status !== 'aftalt' || meSt !== 'ja')) return null;
    // Når der spørges bredt, må de spurgte ikke kunne se, hvem der ellers er spurgt.
    let gs = !own && p.status === 'spørger' ? [] : all.filter(g => g.kid_id !== me && g.st !== 'lukket');
    if (p.d < today) gs = gs.filter(g => g.st === 'ja');
    if (p.d < today && own && !gs.length) return null;
    people[p.kid_id] ??= { id: p.kid_id, name: p.h_name };
    gs.forEach(g => (people[g.kid_id] ??= { id: g.kid_id, name: g.name }));
    if (p.venue_id) people[p.venue_id] ??= { id: p.venue_id, name: p.v_name };
    const home = p.venue_id && p.v_fam === fid;
    // En privat adresse vises kun for familiens nuværende venner, og først når man er med, eller når værten selv har inviteret.
    const seeAddr = home || (venFam.has(p.v_fam) && (meSt === 'ja' || (meSt === 'afventer' && p.venue_id === p.kid_id)));
    return {
      id: p.id + ':' + me, kid: me, d: p.d, s: p.s, e: p.e, host: own ? 'os' : p.kid_id, me: own ? undefined : meSt,
      guests: gs.map(g => ({ id: g.kid_id, st: g.st })), taken: 1 + all.filter(g => g.st === 'ja' || g.st === 'afventer').length,
      place: p.venue_id ? (home ? 'Hjemme hos os' : 'Hjemme hos ' + p.v_name) : p.place, home: !!home, venue: p.venue_id,
      addr: p.venue_id ? (seeAddr ? p.v_addr : '') : p.addr,
      drop: { who: p.drop_who, t: p.drop_t }, pick: { who: p.pick_who, t: p.pick_t }, note: p.note,
      open: !!p.open, max: p.max, circles: split(p.circles), series: p.series || undefined,
      st: p.status === 'aftalt' ? undefined : p.status, rating: rate[p.id + me] ?? null,
    };
  }

  // Fælles historik og kommende aftaler pr. ven
  const together = (kid, fr, list) => list.filter(p => p.kid === kid && !p.st && (p.host === 'os' || p.me === 'ja') &&
    (p.host === fr || p.guests.some(g => g.id === fr && g.st === 'ja')));

  const friends = links.map(l => {
    const ven = l.status === 'ven', old = together(l.kid, l.id, out.past), next = together(l.kid, l.id, out.upcoming);
    const ps = pBy[l.family_id] || [];
    const f = {
      id: l.id, kid: l.kid, name: l.name, age: ageAt(l.birth, today), parent: ps[0]?.name || 'Forælderen',
      circles: split(l.circles), tag: l.tag, status: l.status, avail: {},
      last: old.length ? Math.min(...old.map(p => daysBetween(p.d, today))) : null,
      rating: old.reduce((n, p) => n + (p.rating || 0), 0),
      host: { us: old.filter(p => p.home).length, them: old.filter(p => p.venue === l.id).length },
    };
    if (!ven) return f;
    f.card = { parents: ps.map(p => [p.name, p.phone, p.email]), addr: l.addr, note: l.fnote };
    if (next.length) f.kort = kort(l);
    const me = kids.find(k => k.id === l.kid);
    if (!l.r_hidden && l.r_status === 'ven' && split(l.share).some(c => split(l.r_circles).includes(c))) f.avail = windows(l.id);
    f.wish = !!l.wish; f.hidden = !!l.hidden;
    return me ? f : null;
  }).filter(Boolean);

  return {
    today, me: { id: user.id, name: user.name },
    kids: Object.fromEntries(kids.map(k => [k.id, {
      id: k.id, name: k.name, birth: k.birth, age: ageAt(k.birth, today), ...kort(k),
      share: Object.fromEntries(split(k.share).map(c => [c, 1])),
      wish: friends.filter(f => f.kid === k.id && f.wish).map(f => f.id),
      hidden: friends.filter(f => f.kid === k.id && f.hidden).map(f => f.id),
    }])),
    mine: Object.fromEntries(kids.map(k => [k.id, windows(k.id)])),
    friends, people, plays: out.upcoming, past: out.past,
    adults: users.filter(u => u.id !== user.id).map(u => ({ id: u.id, name: u.name })),
    fam: { parents: users.map(u => [u.name, u.phone, u.email]), addr: fam[0].addr, note: fam[0].note },
    remind: { day: !!fam[0].remind_day, min: !!fam[0].remind_min },
    feed: `/cal/${fam[0].feed}.ics`, calendars: cals, notes: notes.reverse(),
  };
}
