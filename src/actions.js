import { addDays, circles, danish, fail, futureDay, hour, HORIZON, rand, range, split, text, when } from './util.js';
import { checkBirth, getInvite } from './auth.js';
import { notify, okEndpoint } from './push.js';
import { canSeeOpen } from './state.js';

/* Hver handling får { env, ctx, user, b } og må kun røre ved familiens egne børn. ownKid og ownPlay håndhæver det. */
const db = (env, sql, ...a) => env.DB.prepare(sql).bind(...a);
const newFeed = (env, fid) => db(env, 'UPDATE families SET feed = ? WHERE id = ?', rand(24), fid);
const shutOut = (env, fid) => [newFeed(env, fid), db(env, "DELETE FROM invites WHERE family_id = ? AND type = 'voksen'", fid)];
const ownKid = async ({ env, user }, id) =>
  (await db(env, 'SELECT * FROM kids WHERE id = ? AND family_id = ?', text(id, 40), user.family_id).first()) || fail('Barnet findes ikke', 404);
const link = (env, a, b) => db(env, 'SELECT * FROM links WHERE kid_id = ? AND friend_id = ?', a, b).first();
const playRef = v => { const [pid, kid] = text(v, 80).split(':'); return { pid, kid: kid || '' }; };
async function ownPlay(c) {
  const { pid, kid } = playRef(c.b.id), k = await ownKid(c, kid);
  const p = await db(c.env, "SELECT * FROM plays WHERE id = ? AND kid_id = ? AND status <> 'aflyst'", pid, kid).first();
  return { p: p || fail('Aftalen findes ikke længere', 404), k };
}
const guestFams = async (env, pid, ...st) => (await db(env,
  'SELECT DISTINCT k.family_id f FROM guests g JOIN kids k ON k.id = g.kid_id WHERE g.play_id = ? AND g.st IN (SELECT value FROM json_each(?))', pid, JSON.stringify(st)).all()).results.map(r => r.f);
const guestInsert = (env, pid, ids) => ids.map(id => db(env, "INSERT INTO guests (play_id, kid_id, st) VALUES (?, ?, 'afventer')", pid, id));

/** Opretter næste uges forslag for en fast leg, hvis dagen er inden for kalenderen. */
export async function nextInSeries(env, series) {
  const last = await db(env, 'SELECT * FROM plays WHERE series = ? ORDER BY d DESC LIMIT 1', series).first();
  if (!last) return;
  const today = danish().day;
  let d = addDays(last.d, 7);
  while (d < today) d = addDays(d, 7);
  if (d >= addDays(today, HORIZON)) return;
  const id = rand();
  await env.DB.batch([
    db(env, `INSERT OR IGNORE INTO plays (id, kid_id, status, d, s, e, venue_id, place, addr, drop_who, drop_t, pick_who, pick_t, open, max, circles, series, created)
      SELECT ?, kid_id, 'forslag', ?, s, e, venue_id, place, addr, drop_who, drop_t, pick_who, pick_t, open, max, circles, series, ? FROM plays WHERE id = ?`, id, d, Date.now(), last.id),
    // Kun børn, der stadig er venner, kommer med. Åbne leges tilmeldte skal selv melde sig igen.
    db(env, `INSERT INTO guests (play_id, kid_id, st) SELECT ?1, g.kid_id, 'afventer' FROM guests g
      WHERE g.play_id = ?2 AND EXISTS (SELECT 1 FROM plays WHERE id = ?1)
      AND EXISTS (SELECT 1 FROM links l WHERE l.kid_id = ?3 AND l.friend_id = g.kid_id AND l.status = 'ven')`, id, last.id, last.kid_id),
  ]);
}

export const actions = {
  async 'kid.save'(c) {
    const { env, user, b } = c;
    const v = [text(b.name, 40, 'Barnets navn'), checkBirth(b.birth), text(b.allergy, 200), text(b.pets, 200), text(b.phone, 40), text(b.pickup, 200), text(b.note, 500)];
    if (b.id) {
      await ownKid(c, b.id);
      await db(env, 'UPDATE kids SET name = ?, birth = ?, allergy = ?, pets = ?, phone = ?, pickup = ?, note = ? WHERE id = ?', ...v, b.id).run();
    } else {
      if ((await db(env, 'SELECT count(*) n FROM kids WHERE family_id = ?', user.family_id).first('n')) >= 10) fail('Der kan højst være 10 børn i en familie');
      await db(env, 'INSERT INTO kids (name, birth, allergy, pets, phone, pickup, note, id, family_id, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...v, rand(8), user.family_id, Date.now()).run();
    }
  },
  async 'kid.delete'(c) {
    const k = await ownKid(c, c.b.id);
    if ((await db(c.env, 'SELECT count(*) n FROM kids WHERE family_id = ?', c.user.family_id).first('n')) < 2) fail('Familien skal have mindst ét barn. Slet kontoen i stedet.');
    await tellCancelled(c, [k.id]);
    await db(c.env, 'DELETE FROM kids WHERE id = ?', k.id).run();
  },
  async 'kid.share'(c) {
    const k = await ownKid(c, c.b.id);
    await db(c.env, 'UPDATE kids SET share = ? WHERE id = ?', circles(c.b.circles, false), k.id).run();
  },
  async 'fam.save'({ env, user, b }) {
    await env.DB.batch([
      db(env, 'UPDATE families SET addr = ?, note = ? WHERE id = ?', text(b.addr, 200), text(b.note, 300), user.family_id),
      db(env, 'UPDATE users SET name = ?, phone = ? WHERE id = ?', text(b.name, 60, 'Dit navn'), text(b.phone, 40), user.id),
    ]);
  },
  async 'remind.set'({ env, user, b }) {
    await db(env, 'UPDATE families SET remind_day = ?, remind_min = ? WHERE id = ?', b.day ? 1 : 0, b.min ? 1 : 0, user.family_id).run();
  },
  async 'feed.rotate'({ env, user }) {
    await newFeed(env, user.family_id).run();
  },
  /** Lukker en anden voksen ude: konto, sessioner og push ryger, og kalenderlink og ubrugte voksen-links holder op med at virke. */
  async 'adult.remove'({ env, user, b }) {
    const id = text(b.id, 40);
    if (id === user.id) fail('Du kan slette din egen konto nederst under Familie');
    const [r] = await env.DB.batch([
      // Fjerner to voksne hinanden samtidig, vinder den første, så familien aldrig står uden voksne.
      db(env, 'DELETE FROM users WHERE id = ?1 AND family_id = ?2 AND EXISTS (SELECT 1 FROM users WHERE id = ?3)', id, user.family_id, user.id),
      ...shutOut(env, user.family_id),
    ]);
    if (!r.meta.changes) fail('Den voksne er allerede fjernet', 404);
  },
  async 'avail.set'(c) {
    const k = await ownKid(c, c.b.kid), days = Object.entries(c.b.days || {});
    if (!days.length || days.length > HORIZON) fail('Vælg mindst én dag');
    await c.env.DB.batch(days.map(([d, w]) => {
      futureDay(d);
      return w === null ? db(c.env, 'DELETE FROM avail WHERE kid_id = ? AND d = ?', k.id, d)
        : db(c.env, 'INSERT INTO avail (kid_id, d, s, e) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET s = excluded.s, e = excluded.e', k.id, d, ...range(...(Array.isArray(w) ? w : [])));
    }));
  },

  // --- Invitationer og venskaber ---
  async 'invite.create'(c) {
    const { env, user, b } = c, code = rand(12);
    const open = await db(env, 'SELECT count(*) n FROM invites WHERE family_id = ? AND expires > ?', user.family_id, Date.now()).first('n');
    if (open >= 50) fail('I har for mange aktive links. Slå de gamle fra først.');
    if (b.type === 'voksen') await db(env, "INSERT INTO invites (code, type, family_id, by_name, expires) VALUES (?, 'voksen', ?, ?, ?)", code, user.family_id, user.name, Date.now() + 2 * 864e5).run();
    else {
      const k = await ownKid(c, b.kid);
      await db(env, "INSERT INTO invites (code, type, family_id, kid_id, circles, tag, by_name, expires) VALUES (?, 'ven', ?, ?, ?, ?, ?, ?)",
        code, user.family_id, k.id, circles(b.circles), text(b.tag, 60), user.name, Date.now() + 30 * 864e5).run();
    }
    return { code };
  },
  async 'invite.revoke'({ env, user }) {
    await db(env, 'DELETE FROM invites WHERE family_id = ?', user.family_id).run();
  },
  async 'invite.accept'(c) {
    const { env, ctx, user, b } = c, k = await ownKid(c, b.kid), i = await getInvite(env, b.code);
    if (i?.type !== 'ven') fail('Linket er udløbet. Bed om et nyt.', 410);
    if (i.family_id === user.family_id) fail('Det er jeres eget link. Send det til en anden familie.');
    const mine = await link(env, k.id, i.kid_id);
    if (mine?.status === 'ven') fail(`${k.name} og ${i.kid} er allerede venner`);
    if (mine?.status === 'afventer') return; // allerede sendt
    if (mine?.status === 'anmodning') return actions['friend.approve']({ ...c, b: { kid: k.id, friend: i.kid_id } });
    const ins = 'INSERT INTO links (kid_id, friend_id, status, circles, tag, created) VALUES (?, ?, ?, ?, ?, ?)';
    await env.DB.batch([
      db(env, ins, k.id, i.kid_id, 'afventer', circles(b.circles), text(b.tag, 60) || i.tag, Date.now()),
      db(env, ins, i.kid_id, k.id, 'anmodning', i.circles, i.tag, Date.now()),
    ]);
    await notify(env, ctx, [[i.family_id, `${user.name} har åbnet jeres invitation`, `Godkend, hvis ${k.name} og ${i.kid} skal være venner.`, 'venner']]);
  },
  async 'friend.approve'(c) {
    const { env, ctx, user, b } = c, k = await ownKid(c, b.kid), l = await link(env, k.id, text(b.friend, 40));
    if (l?.status !== 'anmodning') fail('Anmodningen findes ikke længere', 404);
    await db(env, "UPDATE links SET status = 'ven' WHERE (kid_id = ?1 AND friend_id = ?2) OR (kid_id = ?2 AND friend_id = ?1)", k.id, l.friend_id).run();
    const f = await db(env, 'SELECT name, family_id FROM kids WHERE id = ?', l.friend_id).first();
    await notify(env, ctx, [[f.family_id, `${user.name} har godkendt`, `${f.name} og ${k.name} er nu venner. I kan se hinandens ledige tid og kontaktkort.`, 'venner']]);
  },
  async 'friend.remove'(c) {
    const { env, b } = c, k = await ownKid(c, b.kid), f = text(b.friend, 40), today = danish().day;
    // Venskabet ophører for begge, og kommende lege mellem de to børn falder væk.
    await env.DB.batch([
      db(env, 'DELETE FROM links WHERE (kid_id = ?1 AND friend_id = ?2) OR (kid_id = ?2 AND friend_id = ?1)', k.id, f),
      db(env, `DELETE FROM guests WHERE (kid_id = ?1 AND play_id IN (SELECT id FROM plays WHERE kid_id = ?2 AND d >= ?3))
        OR (kid_id = ?2 AND play_id IN (SELECT id FROM plays WHERE kid_id = ?1 AND d >= ?3))`, k.id, f, today),
      db(env, `UPDATE plays SET venue_id = NULL, place = 'Sted aftales', addr = '' WHERE d >= ?3
        AND ((kid_id = ?1 AND venue_id = ?2) OR (kid_id = ?2 AND venue_id = ?1))`, k.id, f, today),
    ]);
  },
  async 'friend.update'(c) {
    const { env, b } = c, k = await ownKid(c, b.kid), l = await link(env, k.id, text(b.friend, 40));
    if (!l) fail('Vennen findes ikke længere', 404);
    await db(env, 'UPDATE links SET circles = ?, wish = ?, hidden = ? WHERE kid_id = ? AND friend_id = ?',
      b.circles ? circles(b.circles) : l.circles, 'wish' in b ? +!!b.wish : l.wish, 'hidden' in b ? +!!b.hidden : l.hidden, k.id, l.friend_id).run();
  },

  // --- Legeaftaler ---
  async 'play.create'(c) {
    const { env, ctx, user, b } = c, k = await ownKid(c, b.kid), d = futureDay(b.d), [s, e] = range(b.s, b.e);
    const ids = [...new Set(Array.isArray(b.guests) ? b.guests.map(x => text(x, 40)) : [])];
    if (!ids.length || ids.length > 40) fail('Vælg mindst én ven');
    const friends = (await db(env, `SELECT k.id, k.name, k.family_id FROM links l JOIN kids k ON k.id = l.friend_id
      WHERE l.kid_id = ? AND l.status = 'ven' AND k.id IN (SELECT value FROM json_each(?))`, k.id, JSON.stringify(ids)).all()).results;
    if (friends.length !== ids.length) fail('En af de valgte er ikke længere i vennekredsen');
    if ((await db(env, "SELECT count(*) n FROM plays WHERE kid_id = ? AND d >= ? AND status <> 'aflyst'", k.id, danish().day).first('n')) >= 40) fail('Der er for mange kommende aftaler');
    const ask = !!b.ask, open = !ask && !!b.open;
    const max = ask ? 2 : Math.min(12, Math.max(ids.length + 1, Math.floor(+b.max) || 4));
    const venue = b.venue === 'os' ? k.id : b.venue ? (ids.includes(b.venue) && !ask ? b.venue : fail('Vælg et sted')) : null;
    const who = w => (['vært', 'hver', 'selv'].includes(w) || ids.includes(w) ? w : 'hver');
    const p = { d, s, e }, pid = rand(), series = !ask && b.repeat ? rand() : null;
    await env.DB.batch([
      db(env, `INSERT INTO plays (id, kid_id, status, d, s, e, venue_id, place, addr, drop_who, drop_t, pick_who, pick_t, note, open, max, circles, series, created)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, pid, k.id, ask ? 'spørger' : 'aftalt', d, s, e, venue,
      venue ? '' : text(b.place, 100, 'Sted'), venue ? '' : text(b.addr, 200), who(b.drop?.who), hour(b.drop?.t ?? s), who(b.pick?.who), hour(b.pick?.t ?? e),
      text(b.note, 500), +open, max, open ? circles(b.circles) : '', series, Date.now()),
      ...guestInsert(env, pid, ids),
      db(env, 'INSERT OR IGNORE INTO avail (kid_id, d, s, e) VALUES (?, ?, ?, ?)', k.id, d, s, e),
    ]);
    if (series) await nextInSeries(env, series);
    await notify(env, ctx, friends.map(f => [f.family_id, ask ? `Er ${f.name} fri?` : `${k.name} vil gerne lege med ${f.name}`,
      `${user.name} ${ask ? 'spørger' : 'inviterer'} ${when(p)}.${ask ? ' Første ja får legen.' : ''}`]));
  },
  async 'play.answer'(c) {
    const { env, ctx, b } = c, { pid, kid } = playRef(b.id), k = await ownKid(c, kid);
    const gone = () => fail('Aftalen findes ikke længere', 404);
    const p = await db(env, 'SELECT p.*, h.family_id f, h.name h FROM plays p JOIN kids h ON h.id = p.kid_id WHERE p.id = ?', pid).first() || gone();
    if (p.d < danish().day || p.kid_id === k.id) gone();
    const g = await db(env, 'SELECT st FROM guests WHERE play_id = ? AND kid_id = ?', pid, k.id).first();
    if (g?.st === 'lukket') fail('En anden familie nåede at sige ja først', 409);
    if (!['aftalt', 'spørger'].includes(p.status)) gone();
    if (!g && !canSeeOpen(p, await link(env, p.kid_id, k.id))) gone();

    if (b.v !== 'ja') {
      await db(env, "INSERT INTO guests (play_id, kid_id, st) VALUES (?, ?, 'nej') ON CONFLICT DO UPDATE SET st = 'nej'", pid, k.id).run();
      if (g) await notify(env, ctx, [[p.f, `${k.name} kan ikke`, `Legen ${when(p)}.`]]);
      return;
    }
    if (p.status === 'spørger') {
      // Betinget opdatering, så to samtidige ja'er aldrig begge kan vinde.
      const [r] = await env.DB.batch([
        db(env, "UPDATE plays SET status = 'aftalt', winner = ? WHERE id = ? AND status = 'spørger'", k.id, pid),
        db(env, `UPDATE guests SET st = CASE WHEN kid_id = ?1 THEN 'ja' WHEN st = 'afventer' THEN 'lukket' ELSE st END
          WHERE play_id = ?2 AND EXISTS (SELECT 1 FROM plays WHERE id = ?2 AND winner = ?1)`, k.id, pid),
      ]);
      if (!r.meta.changes) fail('En anden familie nåede at sige ja først', 409);
      const lost = await guestFams(env, pid, 'lukket');
      await notify(env, ctx, [[p.f, `${k.name} sagde ja først`, `Legen ${when(p)} er aftalt.`],
        ...lost.filter(f => f !== c.user.family_id).map(f => [f, 'En anden nåede det først', `${p.h} har fundet en legekammerat ${when(p)}.`])]);
      return;
    }
    const r = await db(env, `INSERT INTO guests (play_id, kid_id, st) SELECT p.id, ?1, 'ja' FROM plays p WHERE p.id = ?2 AND p.status = 'aftalt'
      AND 1 + (SELECT count(*) FROM guests WHERE play_id = p.id AND st IN ('ja','afventer') AND kid_id <> ?1) < p.max
      ON CONFLICT DO UPDATE SET st = 'ja'`, k.id, pid).run();
    if (!r.meta.changes) fail('Der er desværre ikke flere pladser', 409);
    if (g?.st !== 'ja') await notify(env, ctx, [[p.f, `${k.name} kommer og leger`, `Legen ${when(p)}.`]]);
  },
  async 'play.cancel'(c) {
    const { p, k } = await ownPlay(c), fams = p.status === 'forslag' ? [] : await guestFams(c.env, p.id, 'ja', 'afventer');
    await db(c.env, "UPDATE plays SET status = 'aflyst' WHERE id = ?", p.id).run();
    if (p.series) await nextInSeries(c.env, p.series);
    await notify(c.env, c.ctx, fams.map(f => [f, p.status === 'spørger' ? 'Forespørgsel trukket tilbage' : 'Legeaftale aflyst', `Legen med ${k.name} ${when(p)}.`]));
  },
  async 'play.confirm'(c) {
    const { p, k } = await ownPlay(c);
    if (p.status !== 'forslag') return;
    await db(c.env, "UPDATE plays SET status = 'aftalt' WHERE id = ?", p.id).run();
    const fams = await guestFams(c.env, p.id, 'afventer');
    await notify(c.env, c.ctx, fams.map(f => [f, `${k.name} vil gerne lege igen`, `${c.user.name} inviterer ${when(p)}.`]));
  },
  async 'series.stop'(c) {
    const { p } = await ownPlay(c);
    if (!p.series) return;
    await c.env.DB.batch([
      db(c.env, "DELETE FROM plays WHERE series = ? AND status = 'forslag'", p.series),
      db(c.env, 'UPDATE plays SET series = NULL WHERE series = ?', p.series),
    ]);
  },
  async 'play.open'(c) {
    const { p } = await ownPlay(c);
    if (p.status !== 'aftalt') fail('Vent, til aftalen er på plads');
    const r = (await db(c.env, "SELECT l.circles FROM guests g JOIN links l ON l.kid_id = ? AND l.friend_id = g.kid_id WHERE g.play_id = ? AND g.st <> 'nej'", p.kid_id, p.id).all()).results;
    const cs = circles(r.flatMap(x => split(x.circles)), false) || circles(['skole', 'fritid', 'familie', 'lokal']);
    const n = await db(c.env, "SELECT count(*) n FROM guests WHERE play_id = ? AND st IN ('ja','afventer')", p.id).first('n');
    await db(c.env, 'UPDATE plays SET open = 1, circles = ?, max = ? WHERE id = ?', cs, Math.min(12, Math.max(p.max, n + 3)), p.id).run();
  },
  async 'play.rate'(c) {
    const { pid, kid } = playRef(c.b.id), k = await ownKid(c, kid);
    const ok = await db(c.env, "SELECT 1 FROM plays p WHERE id = ?1 AND d < ?3 AND (kid_id = ?2 OR EXISTS (SELECT 1 FROM guests WHERE play_id = ?1 AND kid_id = ?2 AND st = 'ja'))", pid, k.id, danish().day).first();
    if (!ok) fail('Aftalen findes ikke længere', 404);
    await db(c.env, 'INSERT INTO ratings (play_id, kid_id, v) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET v = excluded.v', pid, k.id, c.b.v > 0 ? 1 : -1).run();
  },

  // --- Kalender og beskeder ---
  async 'cal.add'(c) {
    const { env, user, b } = c, url = text(b.url, 1000).replace(/^webcals?:/i, 'https:');
    let u;
    try { u = new URL(url); } catch { fail('Linket ser ikke rigtigt ud'); }
    if (u.protocol !== 'https:') fail('Linket skal begynde med https eller webcal');
    if (b.kid) await ownKid(c, b.kid);
    if ((await db(env, 'SELECT count(*) n FROM calendars WHERE family_id = ?', user.family_id).first('n')) >= 10) fail('Der kan højst være 10 kalendere');
    await fetchCalendar(u.href);
    await db(env, 'INSERT INTO calendars (id, family_id, kid_id, name, url) VALUES (?, ?, ?, ?, ?)', rand(8), user.family_id, b.kid || null, text(b.name, 40) || 'Kalender', u.href).run();
  },
  async 'cal.remove'({ env, user, b }) {
    await db(env, 'DELETE FROM calendars WHERE id = ? AND family_id = ?', text(b.id, 40), user.family_id).run();
  },
  async 'push.on'({ env, user, b }) {
    if (!okEndpoint(b.endpoint)) fail('Telefonen understøtter ikke beskeder');
    const last = await db(env, 'SELECT coalesce(max(id), 0) n FROM notes WHERE family_id = ?', user.family_id).first('n');
    await db(env, 'INSERT INTO subs (endpoint, user_id, last_note) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET user_id = excluded.user_id', b.endpoint, user.id, last).run();
  },
  async 'push.off'({ env, user, b }) {
    await db(env, 'DELETE FROM subs WHERE endpoint = ? AND user_id = ?', text(b.endpoint, 1000), user.id).run();
  },
};

/** Besked til gæster, når kommende lege forsvinder, fordi et barn eller en familie slettes. */
async function tellCancelled({ env, ctx, user }, kidIds) {
  const r = (await db(env, `SELECT DISTINCT gk.family_id f, h.name, p.d, p.s, p.e FROM plays p JOIN kids h ON h.id = p.kid_id JOIN guests g ON g.play_id = p.id JOIN kids gk ON gk.id = g.kid_id
    WHERE p.kid_id IN (SELECT value FROM json_each(?)) AND p.d >= ? AND p.status IN ('aftalt','spørger') AND g.st IN ('ja','afventer') AND gk.family_id <> ?`, JSON.stringify(kidIds), danish().day, user.family_id).all()).results;
  await notify(env, ctx, r.map(x => [x.f, 'Legeaftale aflyst', `Legen med ${x.name} ${when(x)}.`]));
}

export async function deleteAccount(c) {
  const { env, user } = c;
  const others = await db(env, 'SELECT count(*) n FROM users WHERE family_id = ? AND id <> ?', user.family_id, user.id).first('n');
  if (others) return env.DB.batch([db(env, 'DELETE FROM users WHERE id = ?', user.id), ...shutOut(env, user.family_id)]);
  const kids = (await db(env, 'SELECT id FROM kids WHERE family_id = ?', user.family_id).all()).results.map(k => k.id);
  await tellCancelled(c, kids);
  await db(env, 'DELETE FROM families WHERE id = ?', user.family_id).run();
}

/** Henter en ekstern kalender. Indholdet sendes kun videre til familien selv og gemmes aldrig. */
export async function fetchCalendar(url) {
  const MAX = 3e6, nope = () => fail('Kalenderen kunne ikke hentes. Tjek, at linket er iCal-adressen.', 422);
  let r;
  try { r = await fetch(url, { headers: { Accept: 'text/calendar' }, signal: AbortSignal.timeout(10000) }); } catch { nope(); }
  if (!r.ok || !r.body || +r.headers.get('content-length') > MAX) nope();
  const parts = [], dec = new TextDecoder();
  let n = 0;
  for await (const chunk of r.body) {
    if ((n += chunk.byteLength) > MAX) nope();
    parts.push(dec.decode(chunk, { stream: true }));
  }
  const t = parts.join('');
  return /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(t) ? t : nope();
}

export async function exportData(env, user) {
  const f = user.family_id, m = '(SELECT id FROM kids WHERE family_id = ?1)';
  const q = {
    familie: 'SELECT addr, note, remind_day, remind_min, created FROM families WHERE id = ?1',
    voksne: 'SELECT name, email, phone, consent_at, created FROM users WHERE family_id = ?1',
    børn: 'SELECT * FROM kids WHERE family_id = ?1',
    ledig_tid: `SELECT * FROM avail WHERE kid_id IN ${m}`,
    venskaber: `SELECT l.kid_id, k.name AS ven, l.status, l.circles, l.tag, l.wish, l.hidden FROM links l JOIN kids k ON k.id = l.friend_id WHERE l.kid_id IN ${m}`,
    egne_aftaler: `SELECT * FROM plays WHERE kid_id IN ${m}`,
    svar_på_aftaler: `SELECT * FROM guests WHERE kid_id IN ${m}`,
    vurderinger: `SELECT * FROM ratings WHERE kid_id IN ${m}`,
    kalendere: 'SELECT name, url FROM calendars WHERE family_id = ?1',
    beskeder: 'SELECT title, body, at FROM notes WHERE family_id = ?1',
  };
  const r = await env.DB.batch(Object.values(q).map(s => db(env, s, f)));
  return Object.fromEntries(Object.keys(q).map((k, i) => [k, r[i].results]));
}
