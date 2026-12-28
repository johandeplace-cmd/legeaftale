import { addDays, danish, fmt } from './util.js';
import { nextInSeries } from './actions.js';
import { notify } from './push.js';

/** Kører hvert kvarter: påmindelser, og én gang i døgnet nye forslag til faste lege og oprydning. */
export async function tick(env, ctx, ms) {
  const now = danish(ms), q = (sql, ...a) => env.DB.prepare(sql).bind(...a);
  const due = [];
  if (now.hour >= 19 && now.hour < 21) due.push(['dag', addDays(now.day, 1), 0, 24]);
  due.push(['min', now.day, now.hour + 0.01, now.hour + 0.5]);

  for (const [kind, day, from, to] of due) {
    const col = kind === 'dag' ? 'remind_day' : 'remind_min';
    // Én påmindelse pr. familie og leg, også når to søskende er med.
    const { results } = await q(`SELECT DISTINCT p.id, p.s, p.place, k.family_id f, vk.name venue, vk.family_id vf,
        (SELECT group_concat(name, ' og ') FROM kids s WHERE s.family_id = k.family_id AND (s.id = p.kid_id OR s.id IN (SELECT kid_id FROM guests WHERE play_id = p.id AND st = 'ja'))) names
      FROM plays p
      JOIN kids k ON (k.id = p.kid_id AND EXISTS (SELECT 1 FROM guests WHERE play_id = p.id AND st = 'ja')) OR k.id IN (SELECT kid_id FROM guests WHERE play_id = p.id AND st = 'ja')
      JOIN families f ON f.id = k.family_id AND f.${col} = 1
      LEFT JOIN kids vk ON vk.id = p.venue_id
      WHERE p.status = 'aftalt' AND p.d = ?1 AND p.s >= ?2 AND p.s <= ?3
        AND NOT EXISTS (SELECT 1 FROM reminded r WHERE r.play_id = p.id AND r.family_id = k.family_id AND r.kind = ?4)`, day, from, to, kind).all();
    if (!results.length) continue;
    await env.DB.batch(results.map(r => q('INSERT OR IGNORE INTO reminded (play_id, family_id, kind) VALUES (?, ?, ?)', r.id, r.f, kind)));
    await notify(env, ctx, results.map(r => [r.f, `${r.names} skal lege ${kind === 'dag' ? 'i morgen' : 'i dag'} kl. ${fmt(r.s)}`,
      (r.venue ? (r.vf === r.f ? 'Hjemme hos os' : `Hjemme hos ${r.venue}`) : r.place) + '. Åbn aftalen for at se aflevering og afhentning.']));
  }

  if (now.hour >= 3 && now.hour < 3.25) {
    const { results } = await q('SELECT series FROM plays WHERE series IS NOT NULL GROUP BY series HAVING max(d) < ?', addDays(now.day, 7)).all();
    for (const r of results) await nextInSeries(env, r.series);
    await env.DB.batch([
      q('DELETE FROM avail WHERE d < ?', now.day),
      q('DELETE FROM plays WHERE d < ?', addDays(now.day, -365)),
      q("DELETE FROM plays WHERE status <> 'aftalt' AND series IS NULL AND d < ?", now.day),
      q('DELETE FROM notes WHERE at < ?', ms - 30 * 864e5),
      q('DELETE FROM sessions WHERE expires < ?', ms),
      q('DELETE FROM invites WHERE expires < ?', ms),
      q('DELETE FROM attempts WHERE at < ?', ms - 864e5),
    ]);
  }
}
