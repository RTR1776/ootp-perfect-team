/**
 * WHAT A CARD HAS DONE, in every event it has played, against what its ratings said it would do there.
 *
 * Measured 2026-12-31 on 151 series (43M batters faced, 42M plate appearances), Docs/Engine Overhaul 2026-12-31 (Claude).md:
 *
 *  - An arm's record counted on FIP until that day. FIP can't see hits, and a pitcher's FIP record says nothing about the runs
 *    he allows next: on 38 events with an earlier and a later format, pricing the later play off the earlier FIP record (K 900,
 *    as the app did) took r with runs allowed from .562 down to .508. His record of RUNS ALLOWED takes it up. So arms are read
 *    on runs allowed here.
 *  - Play in OTHER events was thrown away. It had been tested on a card's results against that field at one price for every
 *    environment; read against the price in the environment it was played in, it carries: later-format r .701 → .760 for bats
 *    (.714 on the event's own play alone) and .562 → .604 for arms.
 *
 * Each line is a card's runs in one series above (+) or below its price there, in runs (not per 700), so lines simply add up.
 * scripts/card-record.mts writes src/data/card-record.json. An event reads: its own play whole, other events at half, and half
 * of that again halved twice (a quarter) when one side of 1946 looks at the other, then shrinks by RECORD_K.
 */
import data from "@/data/card-record.json";
import { isTwoWayForm } from "@/lib/two-way";
import { RECORD_K } from "./calibration";

/** Play in another event, against play in this one. */
export const RECORD_OTHER = 0.5;
/** ...and across 1946: a dead-ball line says little about 2010, and the other way round. */
export const RECORD_ACROSS_1946 = 0.25;

export interface RecordFile { fittedAt: string; /** the card-terms.ts terms in the prices it was measured from */ terms?: string[]; /** series name, its environment's year */ series: [string, number][]; /** "id:s,n,g;s,n,g|id:…": s = series index, n = PA or BF, g = runs above price ×10 */ cards: string }
export interface RecordLine { series: number; n: number; runs: number }
export interface CardRecord { /** effective sample, after the weights */ n: number; /** runs per 700 above the card's price */ runs: number; /** this event's own PA or BF in it */ own: number; /** ...and its runs per 700 above price there (0 with none) */ ownRuns: number; /** the raw PA or BF behind it */ faced: number; series: number }

let parsed: Map<number, RecordLine[]> | null = null;
export function parseRecord(s: string): Map<number, RecordLine[]> {
  const out = new Map<number, RecordLine[]>();
  if (s) for (const c of s.split("|")) {
    const at = c.indexOf(":");
    out.set(Number(c.slice(0, at)), c.slice(at + 1).split(";").map((l) => { const [series, n, g] = l.split(",").map(Number); return { series, n, runs: g / 10 }; }));
  }
  return out;
}
/** An event's series and its earlier formats ("<slug>-preYYYYMMDD") are one event. */
export const slugOf = (series: string) => series.replace(/-pre\d{8}$/, "");

/**
 * Each card's record for an event. `year` is the event's run environment (2010 when it sets none); `exclude` leaves series out
 * (a test must not read the play it is scored on).
 */
export function cardRecords(ids: Iterable<number>, ev: { series?: string | null; year?: number | null; exclude?: readonly string[] }, file: RecordFile = data as unknown as RecordFile): Map<number, CardRecord> {
  const lines = file === (data as unknown as RecordFile) ? (parsed ??= parseRecord(file.cards)) : parseRecord(file.cards);
  const slug = ev.series ? slugOf(ev.series) : null, early = (ev.year ?? 2010) < 1946;
  const skip = new Set((ev.exclude ?? []).map(slugOf));
  const w = file.series.map(([name, y]) => { const s = slugOf(name); return skip.has(s) ? 0 : (s === slug ? 1 : RECORD_OTHER) * ((y < 1946) === early ? 1 : RECORD_ACROSS_1946); });
  const own = file.series.map(([name]) => slug != null && slugOf(name) === slug);
  const out = new Map<number, CardRecord>();
  for (const real of ids) {
    const l = lines.get(real);
    if (!l || out.has(real)) continue;
    let n = 0, g = 0, o = 0, og = 0, f = 0, k = 0;
    for (const x of l) { const q = w[x.series]; if (!q) continue; n += q * x.n; g += q * x.runs; f += x.n; k++; if (own[x.series]) { o += x.n; og += x.runs; } }
    if (n > 0) out.set(real, { n, runs: (700 * g) / n, own: o, ownRuns: o > 0 ? (700 * og) / o : 0, faced: f, series: k });
  }
  return out;
}

/** Runs per 700 a record moves a card's price. */
export const recordShift = (r: { n: number; runs: number } | undefined, isPitcher: boolean): number => (r ? (r.n / (r.n + (isPitcher ? RECORD_K.pit : RECORD_K.hit))) * r.runs : 0);

export interface EventRecord extends CardRecord { /** always 0: `runs` is the gap itself, so env-fit's observedShift reads n/(n+K) of it */ model: 0 }
/**
 * cardRecords in env-fit's `observed` shape, keyed by the pool ids asked for. A variant form (−id) reads its card's record: play
 * was set against each copy's own price. A two-way form has none: the lines are for the role the card is listed in.
 */
export function eventRecord(ids: Iterable<number>, ev: { series?: string | null; year?: number | null; exclude?: readonly string[] }): Map<number, EventRecord> {
  const want = [...ids].filter((id) => !isTwoWayForm(id)), recs = cardRecords(want.map(Math.abs), ev), out = new Map<number, EventRecord>();
  for (const id of want) { const r = recs.get(Math.abs(id)); if (r) out.set(id, { ...r, model: 0 }); }
  return out;
}
