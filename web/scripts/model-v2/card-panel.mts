// Card panel for the 12-31 engine review: every base card in every current series, real results beside the live model's price.
//   card-panel.mts OUT.jsonl      (NEXT_PUBLIC_OOTP_CHALLENGER_V5=0 for the old prices)
import { createWriteStream } from "node:fs"; import { sql } from "drizzle-orm"; import { db } from "@/db/client";
import { eraFor, parkFor } from "@/lib/analytics/tournament-env"; import { envFitMaps, referenceFits } from "@/lib/analytics/env-fit";
const rowsOf = (r: any): any[] => (Array.isArray(r) ? r : r.rows ?? []);
// A catalogue row with no year plays the PT default (2010, neutral). "<slug>-preYYYYMMDD" is the event's play before a format change: previousFormat has its rules.
const tours = rowsOf(await db.execute(sql`select series, env_year y, stadium, is_draft draft, restrictions->'previousFormat' prev, restrictions->>'formatSince' since from tournaments where series is not null`));
const meta = new Map(rowsOf(await db.execute(sql`select series, lhp_bf_share lhp, lhb_pa_share lhb from series_meta`)).map((m) => [m.series, m]));
const played = rowsOf(await db.execute(sql`select distinct series from observed_card_stats`)).map((r) => String(r.series));
const series: any[] = [];
for (const name of played) {
  const pre = /^(.*)-pre(\d{4})(\d\d)(\d\d)$/.exec(name), slug = pre ? pre[1] : name, ts = tours.filter((t) => t.series === slug);
  if (new Set(ts.map((t) => `${t.y}|${t.stadium}`)).size !== 1) continue;
  const t = ts[0], prev = t.prev; let y = t.y, st = t.stadium;
  if (pre) { if (!prev || t.since !== `${pre[2]}-${pre[3]}-${pre[4]}`) continue; y = prev.envYear ?? null; st = prev.stadium ?? null; }
  const m = meta.get(name) ?? meta.get(slug) ?? {}; series.push({ series: name, y: y ?? 2010, def: y == null, stadium: st, draft: !!t.draft, lhp: m.lhp, lhb: m.lhb, k: ts.length });
}
console.log(series.length, "of", played.length, "series usable");
const cards = new Map(rowsOf(await db.execute(sql`select card_id, name, bats, throws, ratings, position, pitcher_role role, card_value val from cards`)).map((c) => [Number(c.card_id), c]));
const w = createWriteStream(process.argv[2]); let n = 0, miss = 0;
w.write(JSON.stringify({ cards: [...cards].map(([id, c]) => [id, { n: c.name, b: c.bats, t: c.throws, p: c.position, r: c.role, v: c.val, x: c.ratings }]) }) + "\n");
for (const s of series) {
  const e0 = eraFor(Number(s.y)); if (!e0) { miss++; continue; } const era = e0.row;
  const g = rowsOf(await db.execute(sql`select card_id, is_pitcher, pa, ip, woba, fip, counters, by_day from observed_card_stats where series=${s.series} and not is_variant`)); if (g.length < 12) continue;
  const pr = parkFor(s.stadium).row;
  const pool = g.flatMap((r) => { const c = cards.get(Number(r.card_id)); return c && (c.position === "P") === r.is_pitcher ? [{ cardId: Number(r.card_id), isPitcher: r.is_pitcher, bats: c.bats, throws: c.throws, ratings: c.ratings ?? {}, role: c.role }] : []; });
  const f = referenceFits(pool as any, { era: era.rates, park: pr, eraYear: Number(s.y), roleTrust: 0.25, leagueLhbShare: s.lhb ?? 0.35 } as any);
  const f0 = envFitMaps(pool as any, { era: era.rates, park: pr, roleTrust: 0.25, leagueLhbShare: s.lhb ?? 0.35, calibrate: false, runsOnly: true } as any);
  const rows = g.filter((r) => f.runsR.has(Number(r.card_id)) && pool.some((p) => p.cardId === Number(r.card_id) && p.isPitcher === r.is_pitcher)).map((r) => { const id = Number(r.card_id), c = r.counters ?? {}; return [id, r.is_pitcher ? 1 : 0, r.is_pitcher ? c.BF : c.PA, r.ip, r.woba, r.fip, f.runsR.get(id), f.runsL.get(id), f0.runsR.get(id), f0.runsL.get(id), c, (r.by_day ?? []).map((e: any) => [e[0], e[1], e[2]])]; });
  w.write(JSON.stringify({ s: s.series, y: Number(s.y), park: s.stadium, pf: pr, lhp: s.lhp == null ? null : Number(s.lhp), lhb: s.lhb == null ? null : Number(s.lhb), k: Number(s.k), draft: s.draft, rows }) + "\n"); n += rows.length;
}
w.end(() => { console.log(n, "card-series;", miss, "series with no era"); process.exit(0); });
