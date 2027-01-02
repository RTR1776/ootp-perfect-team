/* eslint-disable @typescript-eslint/no-explicit-any */
/** One row per card form per series: what it did, what the engine says it should have done, and everything on the card. Read only. */
import { createWriteStream } from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { referenceFits } from "@/lib/analytics/env-fit";
import { eraFor, parkFor } from "@/lib/analytics/tournament-env";
import { formRatings } from "@/lib/card-forms";
const rowsOf = (r: any): any[] => (Array.isArray(r) ? r : r.rows ?? []);
const out = createWriteStream(process.argv[2]);
const [toursR, metaR, playedR, cardsR] = await Promise.all([
  db.execute(sql`select series, name, env_year y, stadium, ratings_min mn, ratings_max mx, restrictions rx, restrictions->'previousFormat' prev, restrictions->>'formatSince' since from tournaments where series is not null`),
  db.execute(sql`select series, lhb_pa_share lhb from series_meta`),
  db.execute(sql`select distinct series from observed_card_stats order by 1`),
  db.execute(sql`select card_id, name, title, card_value v, year, card_type ct, card_sub_type st, bats, throws, ratings, position, pitcher_role role, is_pitcher p, bref_id from cards`),
]);
const tours = rowsOf(toursR), meta = new Map(rowsOf(metaR).map((m) => [m.series, m])), cards = new Map(rowsOf(cardsR).map((c) => [Number(c.card_id), c]));
const series: any[] = [], left: string[] = [];
for (const { series: name } of rowsOf(playedR)) {
  const pre = /^(.*)-pre(\d{4})(\d\d)(\d\d)$/.exec(name), slug = pre ? pre[1] : name, ts = tours.filter((t) => t.series === slug);
  if (new Set(ts.map((t) => `${t.y}|${t.stadium}`)).size !== 1) { left.push(name); continue; }
  const t = ts[0]; let y = t.y, stadium = t.stadium, cap = t.rx?.teamCap, slots = t.rx?.slots;
  if (pre) { if (!t.prev || t.since !== `${pre[2]}-${pre[3]}-${pre[4]}`) { left.push(name); continue; } y = t.prev.envYear ?? null; stadium = t.prev.stadium ?? null; cap = t.prev.teamCap ?? null; slots = t.prev.slots ?? null; }
  series.push({ name, slug, y: Number(y ?? 2010), stadium: stadium ?? null, lhb: Number((meta.get(name) ?? meta.get(slug))?.lhb ?? 0.35), capped: cap != null, slots: slots != null && Object.keys(slots).length > 0 });
}
let n = 0;
const one = async (s: any) => {
  const era = eraFor(s.y); if (!era) return;
  const g = rowsOf(await db.execute(sql`select card_id id, is_variant v, is_pitcher p, instances inst, pa, ip, woba, fip, counters c, ratings r, by_day d from observed_card_stats where series = ${s.name}`))
    .flatMap((r) => { const card = cards.get(Number(r.id)); return card && !!card.p === !!r.p ? [{ ...r, id: Number(r.id), card, c: r.c ?? {} }] : []; });
  if (g.length < 12) return;
  const base = (r: any) => (r.card.ratings ?? {}) as Record<string, number>;
  const mk = (played: boolean) => g.map((r) => ({ cardId: r.v ? -r.id : r.id, isPitcher: !!r.p, bats: r.card.bats, throws: r.card.throws, role: r.card.role, ratings: r.v || (played && r.r) ? formRatings(base(r), r.r ?? {}, r.card.position) : base(r) }));
  const park = parkFor(s.stadium).row, opt = { era: era.row.rates, park, eraYear: s.y, roleTrust: 0.25, leagueLhbShare: s.lhb, capped: s.capped } as any;
  const pool = mk(false), pool2 = mk(true);
  const fit = referenceFits(pool as any, opt), fp = referenceFits(pool2 as any, opt), old = referenceFits(pool as any, { ...opt, challengerV2: false, challengerV3: false, challengerV4: false }), raw = referenceFits(pool as any, { ...opt, calibrate: false, challengerV2: false, challengerV3: false, challengerV4: false });
  for (let i = 0; i < g.length; i++) {
    const r = g[i], id = pool[i].cardId, c = r.c, two = (f: any) => [f.runsR.get(id) ?? null, f.runsL.get(id) ?? null];
    if (fit.runsR.get(id) == null) continue;
    n++;
    out.write(JSON.stringify({ s: s.name, slug: s.slug, y: s.y, cap: s.capped, slots: s.slots, lhb: s.lhb, park, era: era.row.rates, id: r.id, var: !!r.v, p: !!r.p, name: r.card.name, val: r.card.v, yr: r.card.year, ct: r.card.ct, st: r.card.st, bats: r.card.bats, throws: r.card.throws, pos: r.card.position, role: r.card.role, bref: r.card.bref_id,
      pa: Number(r.pa), bf: Number(c.BF ?? 0), woba: r.woba, fip: r.fip, ra: Number(c.Ra ?? 0), gs: Number(c.GS_p ?? 0), gp: Number(c.G_p ?? 0), sb: c.SB, cs: c.CS, zr: c.ZR, so: c.K, bb: c.BB, hr: c.HR, b1: c.b1, b2: c.b2, b3: c.b3, ab: c.AB, sf: c.SF, hbp: c.HP, ka: c.Ka, bba: c.BBa, hra: c.HRa, hpa: c.HPa, rat: pool[i].ratings, m: two(fit), mp: two(fp), mo: two(old), mr: two(raw), d: r.d }) + "\n");
  }
};
for (let i = 0; i < series.length; i += 6) await Promise.all(series.slice(i, i + 6).map(one));
out.end(() => { console.log(`${series.length} series, ${n} lines; left out: ${left.join(", ")}`); process.exit(0); });
