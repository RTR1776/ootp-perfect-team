/**
 * Writes src/data/card-record.json: every card's results in every series on file against its price in that series'
 * environment (src/lib/analytics/card-record.ts says how it is used). Run after an import, and after any change to the
 * ratings model, because the lines are gaps from the model's price.
 *
 *   node --env-file=.env.local --import tsx scripts/card-record.mts [--out FILE] [--check]
 *
 * Bats: wOBA runs, each run day against that day's field. Arms: runs allowed against the series, less what relief work is worth.
 * Each line is priced on the ratings the card had when it played: a Live card's move, and his old results held against today's
 * ratings read as a slump or a streak (until 2027-01-02 they made Live bats' prices worse than no record at all).
 * A bat's price is what he was used for: the share of left-handers each hand of bat faces, fitted on the same play.
 */
import { writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { CARD_TERMS, termNames } from "@/lib/analytics/card-terms";
import { referenceFits } from "@/lib/analytics/env-fit";
import { eraFor, parkFor } from "@/lib/analytics/tournament-env";
import { formRatings } from "@/lib/card-forms";

/** Share of a bat's PA against left-handers in tournaments, by how he bats: managers platoon (fitted 2026-12-31). */
const VS_LHP: Record<string, number> = { R: 0.5, L: 0.14, S: 0.32 };
/** Runs per 700 batters an arm saves by working in relief, over the same arm starting (fitted 2026-12-31: +4.0 ± .2). */
const RELIEF = 4;
/**
 * Old formats the catalogue no longer holds: a later correction to the event's rules was saved over previousFormat, which now
 * repeats the current format. From refresh-2026-09.json, the 2026-09 coverage doc and the 12-06 Sunday Open Slots build.
 */
const OLD_FORMATS: Record<string, { y: number; stadium: string; capped: boolean }> = {
  "nightmarecap-pre20261211": { y: 1971, stadium: "1970 Milwaukee County Stadium", capped: true },
  "openslotsweekly-pre20261213": { y: 1969, stadium: "1964 Shea Stadium", capped: false },
  "1950tonow-pre20260930": { y: 2010, stadium: "1979 Three Rivers Stadium", capped: false },
};
const MIN = 20, WOBA_SCALE = 1.25;
const rowsOf = (r: any): any[] => (Array.isArray(r) ? r : r.rows ?? []);
const outAt = process.argv.indexOf("--out"), OUT = outAt > 0 ? process.argv[outAt + 1] : "src/data/card-record.json";

const [toursR, metaR, playedR, cardsR] = await Promise.all([
  db.execute(sql`select series, env_year y, stadium, restrictions rx, restrictions->'previousFormat' prev, restrictions->>'formatSince' since from tournaments where series is not null`),
  db.execute(sql`select series, lhb_pa_share lhb from series_meta`),
  db.execute(sql`select distinct series from observed_card_stats order by 1`),
  db.execute(sql`select card_id, bats, throws, ratings, position, pitcher_role role, is_pitcher p from cards`),
]);
const tours = rowsOf(toursR), meta = new Map(rowsOf(metaR).map((m) => [m.series, m])), cards = new Map(rowsOf(cardsR).map((c) => [Number(c.card_id), c]));
const series: { name: string; y: number; stadium: string | null; lhb: number; capped: boolean }[] = [], left: string[] = [];
for (const { series: name } of rowsOf(playedR)) {
  // A row with no year plays the PT default. "<slug>-preYYYYMMDD" is the event's play before a format change; previousFormat has its rules.
  const pre = /^(.*)-pre(\d{4})(\d\d)(\d\d)$/.exec(name), slug = pre ? pre[1] : name, ts = tours.filter((t) => t.series === slug);
  if (new Set(ts.map((t) => `${t.y}|${t.stadium}`)).size !== 1) { left.push(name); continue; }
  const t = ts[0]; let y = t.y, stadium = t.stadium, cap = t.rx?.teamCap;
  if (pre) {
    const since = `${pre[2]}-${pre[3]}-${pre[4]}`, old = OLD_FORMATS[name], kept = t.prev?.restrictions?.formatSince;
    // Rules that began on the split date or later are the current format's, not the one this play was under.
    if (!old && (!t.prev || t.since !== since || (kept && kept >= since))) { left.push(name); continue; }
    y = old ? old.y : t.prev.envYear ?? null; stadium = old ? old.stadium : t.prev.stadium ?? null; cap = old ? (old.capped ? 1 : null) : t.prev.restrictions?.teamCap ?? null;
  }
  series.push({ name, y: Number(y ?? 2010), stadium: stadium ?? null, lhb: Number((meta.get(name) ?? meta.get(slug))?.lhb ?? 0.35), capped: cap != null });
}
const lines = new Map<number, [number, number, number][]>();
let done = 0, kept = 0;
const one = async (s: (typeof series)[number], si: number) => {
  const era = eraFor(s.y); if (!era) return;
  const g = rowsOf(await db.execute(sql`select card_id id, is_variant v, is_pitcher p, pa, woba, counters c, ratings r, by_day d from observed_card_stats where series = ${s.name}`))
    .flatMap((r) => { const card = cards.get(Number(r.id)); return card && !!card.p === !!r.p ? [{ ...r, id: Number(r.id), card, c: r.c ?? {} }] : []; });
  if (g.length < 12) return;
  const base = (r: any) => (r.card.ratings ?? {}) as Record<string, number>;
  const pool = g.map((r) => ({ cardId: r.v ? -r.id : r.id, isPitcher: !!r.p, bats: r.card.bats, throws: r.card.throws, role: r.card.role, ratings: r.v || r.r ? formRatings(base(r), r.r ?? {}, r.card.position) : base(r) }));
  const fit = referenceFits(pool as any, { era: era.row.rates, park: parkFor(s.stadium).row, eraYear: s.y, roleTrust: 0.25, leagueLhbShare: s.lhb, capped: s.capped } as any);
  const price = (r: any) => { const id = r.v ? -r.id : r.id, R = fit.runsR.get(id), L = fit.runsL.get(id); if (R == null || L == null) return null; const h = VS_LHP[r.card.bats] ?? 0.32; return r.p ? R : R * (1 - h) + L * h; };
  const put = (id: number, n: number, runs: number) => { if (n < MIN) return; const l = lines.get(id) ?? []; const at = l.find((x) => x[0] === si); if (at) { at[1] += n; at[2] += runs; } else l.push([si, n, runs]); lines.set(id, l); kept++; };
  // ---- arms, on runs allowed
  const arms = g.filter((r) => r.p && Number(r.c.BF) > 0).map((r) => ({ id: r.id, n: Number(r.c.BF), ra: Number(r.c.Ra ?? 0), m: price(r), rel: r.c.G_p > 0 ? 1 - Math.min(Number(r.c.GS_p ?? 0) / Number(r.c.G_p), 1) : 0 })).filter((a) => a.m != null);
  const N = arms.reduce((t, a) => t + a.n, 0), mean = (f: (a: (typeof arms)[number]) => number) => arms.reduce((t, a) => t + a.n * f(a), 0) / N;
  if (N > 0) { const ra = mean((a) => a.ra / a.n), m = mean((a) => a.m!), rel = mean((a) => a.rel); for (const a of arms) put(a.id, a.n, a.n * (ra - a.ra / a.n) - (a.n / 700) * (a.m! - m + RELIEF * (a.rel - rel))); }
  // ---- bats, on wOBA, each day against that day's field
  const bats = g.filter((r) => !r.p && Number(r.pa) > 0).map((r) => ({ id: r.id, n: Number(r.pa), w: Number(r.woba ?? 0), m: price(r), d: r.d as [number, number, number][] | null })).filter((b) => b.m != null);
  const field = new Map<number, [number, number]>(); let fw = 0, fm = 0, fn = 0;
  for (const b of bats) { fw += b.n * b.w; fm += b.n * b.m!; fn += b.n; for (const [d, n] of b.d ?? []) { const f = field.get(d) ?? [0, 0]; f[0] += n; f[1] += n * b.m!; field.set(d, f); } }
  for (const b of bats) {
    if (b.d?.length) { let n = 0, r = 0; for (const [d, k, dev] of b.d) { const f = field.get(d)!; n += k; r += dev - (k / 700) * (b.m! - f[1] / f[0]); } put(b.id, n, r); }
    else put(b.id, b.n, (b.n * (b.w - fw / fn)) / WOBA_SCALE - (b.n / 700) * (b.m! - fm / fn));
  }
  done++;
};
for (let i = 0; i < series.length; i += 6) await Promise.all(series.slice(i, i + 6).map((s, j) => one(s, i + j)));
const packed = [...lines].sort((a, b) => a[0] - b[0]).map(([id, l]) => `${id}:${l.sort((a, b) => a[0] - b[0]).map(([s, n, r]) => `${s},${Math.round(n)},${Math.round(r * 10)}`).join(";")}`).join("|");
const json = JSON.stringify({ fittedAt: new Date().toISOString().slice(0, 10), terms: termNames(CARD_TERMS), series: series.map((s) => [s.name, s.y]), cards: packed }) + "\n";
writeFileSync(OUT, json);
console.log(`${done} series, ${lines.size} cards, ${kept} lines, ${(json.length / 1e6).toFixed(2)} MB → ${OUT}`);
if (left.length) console.log(`no rules on file, left out: ${left.join(", ")}`);
process.exit(0);
