import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { Response } from 'miniflare';
import { befriend, day, family, key, ORIGIN, Parent, play, start } from './helpers.js';

let mf, db;
const pushed = [];
before(async () => {
  ({ mf, db } = await start(async req => {
    if (req.url.includes('push.apple.com')) { pushed.push(req.headers.get('authorization')); return new Response('', { status: 201 }); }
    if (req.url.includes('kalender.test/ok')) return new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR');
    return new Response('<html>');
  }));
});
after(() => mf.dispose());
const cron = async ms => (await mf.getWorker()).scheduled({ scheduledTime: new Date(ms), cron: '*/15 * * * *' });

test('konto: opret, log ind, log ud og gendan', async () => {
  const a = await family(mf, 'Anna', 'Asta');
  assert.equal(a.state.kids[a.kid].name, 'Asta');
  assert.match(a.signup.recovery, /^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);
  assert.equal((await new Parent(mf).raw('/api/state')).status, 401);

  const dup = await new Parent(mf).post('signup', { name: 'X', email: 'ANNA@eksempel.dk', key: key('x'), consent: true, kid: { name: 'Y', birth: '2020-01' } });
  assert.equal(dup.status, 409);
  const p = new Parent(mf);
  assert.equal((await p.post('login', { email: a.email, key: key('forkert') })).status, 401);
  await p.ok('login', { email: a.email, key: key('hemmelig-Anna') });

  assert.equal((await p.post('reset', { email: a.email, key: key('ny'), code: 'AAAA-BBBB-CCCC-DDDD' })).status, 401);
  const r = await new Parent(mf).ok('reset', { email: a.email, key: key('ny'), code: a.signup.recovery.toLowerCase().replaceAll('-', ' ') });
  assert.notEqual(r.recovery, a.signup.recovery);
  assert.equal((await a.raw('/api/state')).status, 401, 'gamle sessioner lukkes');
  await p.ok('login', { email: a.email, key: key('ny') });
  await p.ok('logout');
  assert.equal((await p.raw('/api/state')).status, 401);
  const row = await db.prepare('SELECT * FROM users WHERE email = ?').bind(a.email).first();
  assert.ok(!JSON.stringify(row).includes(key('ny')), 'nøglen gemmes ikke');
});

test('login bremses efter 10 forsøg', async () => {
  const p = new Parent(mf);
  let s;
  for (let i = 0; i < 11; i++) s = (await p.post('login', { email: 'gæt@eksempel.dk', key: key('' + i) })).status;
  assert.equal(s, 429);
});

test('fremmed oprindelse afvises', async () => {
  const a = await family(mf, 'Origin', 'O');
  const r = await a.raw('/api/remind.set', { method: 'POST', body: '{}', headers: { origin: 'https://ond.example', 'content-type': 'application/json' } });
  assert.equal(r.status, 403);
  assert.equal((await a.raw('/api/remind.set', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status, 403);
  assert.ok(ORIGIN);
});

test('venskab kræver begge familier, og intet deles før', async () => {
  const a = await family(mf, 'Bo', 'Birk'), b = await family(mf, 'Carl', 'Clara');
  await a.ok('fam.save', { name: 'Bo', phone: '11223344', addr: 'Hemmelig Vej 1', note: '' });
  await a.ok('avail.set', { kid: a.kid, days: { [day(2)]: [14, 17] } });
  const { code } = await a.ok('invite.create', { type: 'ven', kid: a.kid, circles: ['skole'], tag: '1.B' });
  assert.deepEqual((await (await b.raw('/api/invite/' + code)).json()).kid, 'Birk');
  await b.ok('invite.accept', { code, kid: b.kid, circles: ['lokal'] });
  assert.equal(b.state.friends[0].status, 'afventer');
  assert.ok(!JSON.stringify(b.state).match(/Hemmelig Vej|11223344/));
  assert.deepEqual(b.state.friends[0].avail, {});
  assert.equal((await b.post('friend.approve', { kid: b.kid, friend: a.kid })).status, 404, 'kan ikke godkende sig selv');
  await a.ok('friend.approve', { kid: a.kid, friend: b.kid });
  await b.load();
  assert.equal(b.state.friends[0].card.addr, 'Hemmelig Vej 1');
  assert.deepEqual(b.state.friends[0].avail[day(2)], [14, 17]);
  assert.equal(b.state.friends[0].circles[0], 'lokal', 'egne kredse');

  await a.ok('friend.update', { kid: a.kid, friend: b.kid, hidden: true });
  assert.deepEqual((await b.load()).friends[0].avail, {});
  assert.ok(!('r_hidden' in b.state.friends[0]));
  await a.ok('friend.update', { kid: a.kid, friend: b.kid, hidden: false });
  await a.ok('kid.share', { id: a.kid, circles: ['familie'] });
  assert.deepEqual((await b.load()).friends[0].avail, {}, 'kredsen deles ikke');

  await b.ok('friend.remove', { kid: b.kid, friend: a.kid });
  assert.equal((await a.load()).friends.length, 0);
});

test('andres børn og aftaler kan ikke røres', async () => {
  const a = await family(mf, 'Dan', 'Dina'), b = await family(mf, 'Eva', 'Emil'), c = await family(mf, 'Finn', 'Freja');
  await befriend(a, b);
  for (const [act, body] of [['avail.set', { kid: a.kid, days: { [day(1)]: [14, 16] } }], ['kid.save', { id: a.kid, name: 'Hak', birth: '2019-01' }],
    ['kid.delete', { id: a.kid }], ['invite.create', { type: 'ven', kid: a.kid, circles: ['skole'] }], ['friend.remove', { kid: a.kid, friend: b.kid }], ['play.create', play(a, [b.kid])]])
    assert.equal((await c.post(act, body)).status, 404, act);
  assert.equal((await c.post('play.create', play(c, [b.kid]))).status, 400, 'kan ikke invitere fremmede');
  await a.ok('play.create', play(a, [b.kid]));
  const id = a.state.plays[0].id.split(':')[0];
  assert.equal((await c.post('play.answer', { id: `${id}:${c.kid}`, v: 'ja' })).status, 404);
  assert.equal((await c.post('play.cancel', { id: `${id}:${a.kid}` })).status, 404);
  assert.equal((await b.post('play.cancel', { id: `${id}:${b.kid}` })).status, 404, 'gæst kan ikke aflyse');
  assert.equal((await c.load()).plays.length, 0);
});

test('inviter, svar og barnekort', async () => {
  const a = await family(mf, 'Gro', 'Gustav'), b = await family(mf, 'Hans', 'Hugo');
  await b.ok('kid.save', { id: b.kid, name: 'Hugo', birth: '2019-02', allergy: 'Nødder' });
  await befriend(a, b);
  assert.ok(!JSON.stringify(a.state).includes('Nødder'), 'allergi deles først ved en aftale');
  await a.ok('fam.save', { name: 'Gro', addr: 'Skovvej 3' });
  await a.ok('play.create', play(a, [b.kid]));
  await b.load();
  assert.equal(b.state.plays[0].me, 'afventer');
  assert.equal(b.state.plays[0].place, 'Hjemme hos Gustav');
  assert.equal(b.state.plays[0].addr, 'Skovvej 3');
  await b.ok('play.answer', { id: b.state.plays[0].id, v: 'ja' });
  await a.load();
  assert.equal(a.state.plays[0].guests[0].st, 'ja');
  assert.equal(a.state.friends[0].kort.allergy, 'Nødder');
  assert.match(a.state.notes.at(-1).title, /Hugo kommer/);
  const ics = await (await new Parent(mf).raw(b.state.feed)).text();
  assert.match(ics.replace(/\r\n /g, ''), /SUMMARY:Hugo leger med Gustav/);
  assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  await a.ok('play.cancel', { id: a.state.plays[0].id });
  assert.equal((await b.load()).plays.length, 0);
  assert.equal(b.state.notes.at(-1).title, 'Legeaftale aflyst');
});

test('første ja vinder, også når to svarer samtidig', async () => {
  const a = await family(mf, 'Ib', 'Ida'), b = await family(mf, 'Jo', 'Jens'), c = await family(mf, 'Kim', 'Karl');
  await befriend(a, b); await befriend(a, c);
  await a.ok('play.create', play(a, [b.kid, c.kid], { ask: true }));
  await b.load(); await c.load();
  assert.deepEqual(b.state.plays[0].guests, [], 'kan ikke se de andre spurgte');
  const r = await Promise.all([b, c].map(p => p.post('play.answer', { id: p.state.plays[0].id, v: 'ja' })));
  assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
  await a.load();
  assert.equal(a.state.plays[0].guests.length, 1);
  const loser = r[0].status === 409 ? b : c;
  assert.equal((await loser.load()).plays.length, 0);
  assert.equal(loser.state.notes.at(-1).title, 'En anden nåede det først');
});

test('åben leg: kun den rigtige kreds, og aldrig over max', async () => {
  const a = await family(mf, 'Lis', 'Lea'), b = await family(mf, 'Mia', 'Max'), c = await family(mf, 'Nils', 'Nora'), d = await family(mf, 'Ole', 'Olga'), e = await family(mf, 'Pia', 'Pelle');
  await befriend(a, b); await befriend(a, c); await befriend(a, d); await befriend(a, e, ['familie']);
  await a.ok('fam.save', { name: 'Lis', addr: 'Lisvej 9' });
  await a.ok('play.create', play(a, [b.kid], { open: true, max: 3, circles: ['skole'] }));
  await c.load(); await d.load(); await e.load();
  assert.equal(e.state.plays.length, 0, 'forkert kreds');
  assert.equal(c.state.plays[0].me, null);
  assert.equal(c.state.plays[0].addr, '', 'adresse først når man er med');
  const r = await Promise.all([c, d].map(p => p.post('play.answer', { id: p.state.plays[0].id, v: 'ja' })));
  assert.deepEqual(r.map(x => x.status).sort(), [200, 409]);
  const id = c.state.plays[0].id.split(':')[0];
  assert.equal((await e.post('play.answer', { id: `${id}:${e.kid}`, v: 'ja' })).status, 404);
});

test('fast leg foreslås igen og kan stoppes', async () => {
  const a = await family(mf, 'Rie', 'Rosa'), b = await family(mf, 'Sten', 'Storm');
  await befriend(a, b);
  await a.ok('play.create', play(a, [b.kid], { repeat: true }));
  const next = () => a.state.plays.find(p => p.st === 'forslag');
  assert.equal(next().d, day(9));
  assert.equal((await b.load()).plays.length, 1, 'forslaget ses kun af værten');
  await a.ok('play.confirm', { id: next().id });
  assert.equal((await b.load()).plays.length, 2);
  await a.ok('series.stop', { id: a.state.plays[0].id });
  assert.ok(a.state.plays.every(p => !p.series));
});

test('påmindelser sendes én gang, og push virker', async () => {
  const a = await family(mf, 'Tim', 'Tilde'), b = await family(mf, 'Ulla', 'Uffe');
  await befriend(a, b);
  assert.equal((await b.post('push.on', { endpoint: 'https://intern.example/x' })).status, 400);
  await b.ok('push.on', { endpoint: 'https://web.push.apple.com/abc' });
  await a.ok('play.create', play(a, [b.kid]));
  await b.load(); await b.ok('play.answer', { id: b.state.plays[0].id, v: 'ja' });
  assert.match(pushed[0], /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
  const pull = () => b.ok('push-pull', { endpoint: 'https://web.push.apple.com/abc' });
  assert.match((await pull()).notes[0].title, /Tilde vil gerne lege med Uffe/);
  assert.equal((await pull()).notes.length, 0);

  // kl. 13.30 dansk tid på dagen
  const off = new Date(day(2) + 'T12:00:00Z').toLocaleString('en-GB', { timeZone: 'Europe/Copenhagen', hour: '2-digit' }) - 12;
  const t = Date.parse(day(2) + 'T13:30:00Z') - off * 36e5;
  await cron(t); await cron(t + 9e5);
  await cron(Date.parse(day(1) + 'T19:00:00Z') - off * 36e5);
  const got = (await pull()).notes.map(n => n.title);
  assert.deepEqual(got, ['Uffe skal lege i dag kl. 14:00', 'Uffe skal lege i morgen kl. 14:00']);
});

test('den anden forælder kan komme med i familien', async () => {
  const a = await family(mf, 'Vera', 'Villy');
  const { code } = await a.ok('invite.create', { type: 'voksen' });
  const p = new Parent(mf);
  await p.ok('signup', { name: 'Walter', email: 'walter@eksempel.dk', key: key('w'), consent: true, join: code });
  assert.equal(p.kid, a.kid);
  assert.equal((await new Parent(mf).post('signup', { name: 'Z', email: 'z@eksempel.dk', key: key('z'), consent: true, join: code })).status, 410, 'linket virker kun én gang');
  await p.ok('account.delete');
  assert.equal((await a.load()).fam.parents.length, 1);
});

test('kalender, eksport og sletning', async () => {
  const a = await family(mf, 'Xenia', 'Xander'), b = await family(mf, 'Yrsa', 'Yngve');
  await befriend(a, b);
  assert.equal((await a.post('cal.add', { url: 'http://kalender.test/ok' })).status, 400);
  assert.equal((await a.post('cal.add', { url: 'https://kalender.test/html' })).status, 422);
  await a.ok('cal.add', { url: 'webcal://kalender.test/ok', name: 'Privat' });
  const cid = a.state.calendars[0].id;
  assert.equal((await a.raw('/api/calendar/' + cid)).status, 200);
  assert.equal((await b.raw('/api/calendar/' + cid)).status, 404);
  const x = await (await a.raw('/api/export')).json();
  assert.equal(x.børn[0].name, 'Xander');
  assert.ok(!JSON.stringify(x).includes('hash'));
  await a.ok('play.create', play(a, [b.kid]));
  await a.ok('account.delete');
  await b.load();
  assert.equal(b.state.friends.length, 0);
  assert.equal(b.state.plays.length, 0);
  assert.equal(b.state.notes.at(-1).title, 'Legeaftale aflyst');
  assert.equal(await db.prepare("SELECT count(*) n FROM kids WHERE name = 'Xander'").first('n'), 0);
});

test('en fjernet ven mister adressen, også i gamle lege og i kalenderen', async () => {
  const a = await family(mf, 'Åse', 'Åge'), b = await family(mf, 'Bent', 'Bodil'), c = await family(mf, 'Cleo', 'Carlo');
  await befriend(a, b); await befriend(a, c); await befriend(b, c);
  await a.ok('fam.save', { name: 'Åse', addr: 'Gammelvej 1' });
  await a.ok('play.create', play(a, [b.kid]));
  await b.load(); await b.ok('play.answer', { id: b.state.plays[0].id, v: 'ja' });
  assert.equal(b.state.plays[0].addr, 'Gammelvej 1');
  const past = b.state.plays[0].id.split(':')[0];
  await c.ok('play.create', play(c, [a.kid, b.kid], { venue: a.kid, d: day(3) }));
  await b.load(); await b.ok('play.answer', { id: b.state.plays.find(p => p.d === day(3)).id, v: 'ja' });
  const feed = async p => (await mf.dispatchFetch(ORIGIN + p.state.feed)).text();
  assert.match(await feed(b), /Gammelvej 1/);

  await db.prepare('UPDATE plays SET d = ? WHERE id = ?').bind(day(-3), past).run();
  await b.ok('play.create', play(b, [a.kid], { venue: a.kid, d: day(4) }));
  await a.ok('friend.remove', { kid: a.kid, friend: b.kid });
  await a.ok('fam.save', { name: 'Åse', addr: 'Nyvej 2' });
  await b.load();
  assert.equal(b.state.past.length, 1, 'legen står stadig i historikken');
  assert.equal(b.state.plays.length, 2);
  assert.equal(b.state.plays.find(p => p.d === day(4)).place, 'Sted aftales', 'legen er ikke længere hos den fjernede ven');
  assert.doesNotMatch(JSON.stringify(b.state), /Gammelvej|Nyvej/);
  assert.doesNotMatch(await feed(b), /Gammelvej|Nyvej/);
  await a.load();
  assert.equal(a.state.past[0].addr, 'Nyvej 2');
  assert.match(await feed(a), /Nyvej 2/);
});

test('en gæst, der ikke er ven med værtsfamilien, ser ikke adressen', async () => {
  const host = await family(mf, 'Holdvært', 'Dan'), v = await family(mf, 'Stedvært', 'Emil'), g = await family(mf, 'Holdgæst', 'Freja');
  await befriend(host, v); await befriend(host, g);
  await v.ok('fam.save', { name: 'Evy', addr: 'Skjultvej 5' });
  await host.ok('play.create', play(host, [v.kid, g.kid], { venue: v.kid }));
  await g.load(); await g.ok('play.answer', { id: g.state.plays[0].id, v: 'ja' });
  const hidden = async () => {
    await g.load();
    assert.equal(g.state.plays.length, 1);
    assert.doesNotMatch(JSON.stringify(g.state), /Skjultvej/);
    assert.doesNotMatch(await (await mf.dispatchFetch(ORIGIN + g.state.feed)).text(), /Skjultvej/);
  };
  await hidden();
  await v.load(); const id = v.state.plays[0].id;
  await v.ok('play.answer', { id, v: 'nej' }); await hidden();
  await v.ok('play.answer', { id, v: 'ja' }); await hidden();
  await host.load();
  assert.equal(host.state.plays[0].addr, 'Skjultvej 5', 'vennen ser den stadig');
});

test('en voksen kan lukkes ude, og kalenderlinket kan skiftes', async () => {
  const a = await family(mf, 'Gerda', 'Gustav'), fremmed = await family(mf, 'Hugo', 'Hilda');
  const join = async name => {
    const { code } = await a.ok('invite.create', { type: 'voksen' }), p = new Parent(mf);
    await p.ok('signup', { name, email: name.toLowerCase() + '@eksempel.dk', key: key(name), consent: true, join: code });
    return p;
  };
  const alive = async f => (await (await mf.dispatchFetch(ORIGIN + f)).text()).includes('X-WR-CALNAME') && (await db.prepare('SELECT 1 FROM families WHERE feed = ?').bind(f.slice(5, -4)).first()) !== null;
  const ex = await join('Ivan'), old = ex.state.feed;
  await a.load();
  assert.deepEqual(a.state.adults.map(x => x.name), ['Ivan']);
  const id = a.state.adults[0].id, { code } = await ex.ok('invite.create', { type: 'voksen' });
  assert.equal((await fremmed.post('adult.remove', { id })).status, 404);
  assert.equal((await a.post('adult.remove', { id: a.state.me.id })).status, 400);
  await a.ok('adult.remove', { id });
  assert.equal((await ex.raw('/api/state')).status, 401);
  assert.equal((await ex.post('login', { email: 'ivan@eksempel.dk', key: key('Ivan') })).status, 401);
  assert.equal((await new Parent(mf).raw('/api/invite/' + code)).status, 410, 'den udelukkedes voksen-link er dødt');
  assert.notEqual(a.state.feed, old);
  assert.equal(await alive(old), false);
  assert.equal(await alive(a.state.feed), true);

  const two = await join('Jens'), f2 = two.state.feed;
  await two.ok('account.delete');
  await a.load();
  assert.notEqual(a.state.feed, f2, 'linket skiftes også, når en voksen sletter sig selv');
  const f3 = a.state.feed;
  await a.ok('feed.rotate');
  assert.notEqual(a.state.feed, f3);
});
