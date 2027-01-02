import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';

export const ORIGIN = 'https://legeaftale.test';

export async function start(outbound) {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: readdirSync('src').map(f => ({ type: 'ESModule', path: 'src/' + f, contents: readFileSync('src/' + f, 'utf8') }))
      .sort((a, b) => (b.path === 'src/index.js') - (a.path === 'src/index.js')),
    compatibilityDate: '2026-12-01',
    d1Databases: ['DB'],
    bindings: { CONTACT: '' },
    outboundService: outbound || (() => new Response('', { status: 404 })),
  }));
  const db = await mf.getD1Database('DB');
  for (const f of readdirSync('migrations').sort()) {
    const sql = readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '');
    for (const s of sql.split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
  }
  return { mf, db };
}

export const key = pw => createHash('sha256').update(pw).digest('hex');
let n = 0;

/** En forælder med egen session. call() returnerer svaret og opdaterer .state. */
export class Parent {
  constructor(mf) { this.mf = mf; this.ip = '10.0.0.' + ++n; }
  async raw(path, opt = {}) {
    const r = await this.mf.dispatchFetch(ORIGIN + path, { ...opt, headers: { 'cf-connecting-ip': this.ip, ...(this.cookie ? { cookie: this.cookie } : {}), ...opt.headers } });
    const c = r.headers.get('set-cookie');
    if (c) this.cookie = c.split(';')[0];
    return r;
  }
  async post(action, b = {}) {
    const r = await this.raw('/api/' + action, { method: 'POST', body: JSON.stringify(b), headers: { origin: ORIGIN, 'content-type': 'application/json' } });
    const j = await r.json();
    if (j.state) this.state = j.state;
    return { status: r.status, ...j };
  }
  async ok(action, b) {
    const r = await this.post(action, b);
    if (r.status !== 200) throw new Error(`${action}: ${r.status} ${r.error}`);
    return r;
  }
  async load() { return (this.state = await (await this.raw('/api/state')).json()); }
  get kid() { return Object.keys(this.state.kids)[0]; }
}

export async function family(mf, name, kid, birth = '2019-05') {
  const p = new Parent(mf);
  p.email = `${name.toLowerCase()}@eksempel.dk`;
  p.signup = await p.ok('signup', { name, email: p.email, key: key('hemmelig-' + name), consent: true, kid: { name: kid, birth } });
  return p;
}
export async function befriend(a, b, circles = ['skole'], back = ['skole']) {
  const { code } = await a.ok('invite.create', { type: 'ven', kid: a.kid, circles, tag: '1.B' });
  await b.ok('invite.accept', { code, kid: b.kid, circles: back });
  await a.ok('friend.approve', { kid: a.kid, friend: b.kid });
  await b.load();
}
export const day = i => {
  const t = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Copenhagen' }).format(Date.now());
  return new Date(Date.parse(t + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10);
};
export const play = (p, guests, x = {}) => ({ kid: p.kid, d: day(2), s: 14, e: 16, venue: 'os', guests, drop: { who: 'hver', t: 14 }, pick: { who: 'vært', t: 16 }, ...x });
