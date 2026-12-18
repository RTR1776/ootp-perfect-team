/**
 * OBSERVED PLAY AS A FIRST-CLASS INPUT TO ROSTER SCORING.
 *
 * The rating model ranks cards at Spearman 0.54 (hitters) and 0.40 (arms)
 * against what they actually did in tournaments — measured, pnpm
 * model:validate. The archived exports hold 12M plate appearances and 12M
 * batters faced of what the cards DID, Jim-beater teams excluded. Until now
 * that reached a roster only through tourney-brief and a human remembering
 * to run it; the standing rule "when model and observed disagree at 2010,
 * believe the innings" was applied by hand. This does it in the scorer.
 *
 * Each card's observed line is turned into runs above its own series'
 * average — wOBA over the series' wOBA divided by the wOBA scale for
 * hitters, FIP under the series' FIP for arms. Normalising to the series
 * makes a 1935 line and a 2010 line poolable, which is the same move the
 * curve refit and model:validate make.
 *
 * THE TWO SCALES HAVE DIFFERENT ZEROS, and that has to be fixed before they
 * can be blended. The model's zero is a league-average card in the era's
 * rates; "above the series average" is zero at the level of THAT FIELD, and
 * a Gold-only field sits far below a Perfect-heavy one. Ed Bailey 97 is
 * +67 to the model and -3.6 against the Gold fields he plays in - both can
 * be true. So each series gets a level, M_s: the PA-weighted mean of the
 * MODEL's runs over every card that played it. A card's observed figure on
 * the model's scale is then M_s + its deviation from the series, pooled
 * over series by PA. The caller supplies the model's runs for the whole
 * universe so M_s can be built from the same numbers it is blending with.
 *
 * Then the model's runs and the observed runs are combined by precision:
 *
 *     blended = (n * observed + K * model) / (n + K)
 *
 * where n is the card's PA (or BF) on record and K is the sample at which
 * the two deserve equal weight.
 *
 * K IS MEASURED, AND IT IS NOT WHAT SAMPLING NOISE SAYS. A variance-ratio
 * argument (model residual ~17 runs; wOBA sampling SD ~280/sqrt(n) runs per
 * 700) puts the crossover near n = 300. That assumes a card's deviation
 * from its field is a fixed property plus noise. It is not: split a card's
 * series into two halves and the halves agree at only Spearman 0.52 for
 * hitters and 0.46 for arms (pnpm observed:validate, 1,119 / 930 cards) -
 * the model ALONE predicts a held-out half better (0.58 / 0.55). Opponent
 * quality, park, lineup context and the week all move the number. Blending
 * with the model, the held-out prediction peaks at K between 2,000 and
 * 3,000 - hitters 0.628, arms 0.592 - and falls off either side. So K = 2500:
 * a card with the pool's median 5,600 PA on record is ~70% observed; a card
 * with 250 PA is ~10%; a card with none is the model, untouched.
 *
 * RE-MEASURED 2026-09-17 with the model CALIBRATED (env-fit `calibrate`: the
 * curves' within-field spread scaled to what play returns, 0.51 for bats and
 * 0.48 for arms). On the calibrated scale the held-out peak moves out to
 * K = 5,000 and rises — hitters 0.641 (was 0.628 at 3,000), arms 0.613 (was
 * 0.592 at 2,000) — because a model with half the spread needs twice the
 * nominal weight to carry the same information. So K = 5000: the median
 * card with 5,600 PA on record is ~53% observed, 250 PA is ~5%.
 *
 * Which retires the rule "when model and observed disagree, believe the
 * innings" in its strong form. Believe them in proportion.
 *
 * What it does not do: it does not know the run environment of the target
 * event beyond the series normalisation, and it cannot see platoon splits
 * (the tournament export has none), so the same shift is applied to both
 * boards.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { wobaOf, fipOf } from "./league";

export interface ObservedRuns {
  /** Runs per 700 PA (or BF, as runs SAVED) above the card's series averages. */
  runs: number;
  /** Plate appearances or batters faced behind it. */
  n: number;
  series: number;
  /**
   * The base card's model runs on env-fit's both-hands read (0.7 R / 0.3 L),
   * when the caller passed `reference`. runs − model is how far play ran from
   * the ratings, and env-fit blends that deviation, so an owned variant keeps
   * its rating boost while a base card blends exactly as before. Null without
   * a reference: env-fit then blends the level, the pre-2026-09-26 behaviour.
   */
  model: number | null;
}

export { OBS_K_DEFAULT } from "./calibration";
import { OBS_HALF_LIFE_DAYS, OBS_K_DEFAULT } from "./calibration";
/** Runs per unit of wOBA in a modern environment; roster-fill uses the same. */
const WOBA_SCALE = 1.25;

import { V5, fieldHistory, type History } from "./challenger-v5";

type Row = Record<string, unknown>;
const asRows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : ((r as { rows?: Row[] }).rows ?? []));
const num = (v: unknown): number => (v == null ? 0 : Number(v));
const str = (v: unknown): string => String(v ?? "");

const stintLike = (counters: Record<string, number>, ip: number, pa: number) => ({
  stats: counters, ip, pa, use: pa + ip * 4.3, isPitcher: false, isFreeAgent: false, org: "",
  cid: null, name: "", pos: "", clan: null, val: null, tier: null, isVariant: false,
  cardYear: null, ratings: {}, war: 0,
});

/**
 * Observed runs above series average for every card in `cardIds`, pooled
 * across the series each one played. One query for the card lines, one for
 * the series baselines.
 */
export async function loadObservedRuns(
  cardIds: readonly number[],
  modelRuns: (cardId: number) => number | null | undefined,
  /** The base card's model on env-fit's basis, 0.7 R + 0.3 L (see `ObservedRuns.model`). */
  reference?: (cardId: number) => number | null | undefined,
  /** Series left out entirely: an event's own exports from before its format changed. */
  excludeSeries: readonly string[] = [],
  /** The event, for the field-strength floor (fieldFloor). Left out, every field counts. */
  event?: ObservedEvent,
): Promise<Map<number, ObservedRuns>> {
  if (!cardIds.length) return new Map();
  return observedRunsFrom(await loadObservedBook(cardIds, excludeSeries, OBS_HALF_LIFE_DAYS, event?.ownSeriesOnly ? event.series : null), modelRuns, reference, event);
}

/**
 * The tournament lines loadObservedRuns reads, loaded once so they can be
 * read in many run environments (Card Fit scores every current event): the
 * card lines, each series' baseline, and every card that played those series
 * (the level M_s is built from them). `cardIds` limits the card lines; left
 * out, every card's lines are loaded.
 */
export interface ObservedBook {
  history?: Map<string,History[]>;
  halfLife?: number;
  lines: Row[];
  base: Map<string, { woba: number; fip: number }>;
  played: Row[];
  /** Each series' field strength: the PA/BF-weighted card value of every card that played it. */
  strength: Map<string, number>;
}

/**
 * Play only counts against a field at most this many card-value points weaker
 * than the event's (L.J., 2026-10-01: "you can't model a bronze card against a
 * bronze field and how that card performs against gold variant level
 * pitchers"). Gold Rush's field is 86; this drops every Bronze and Silver
 * series and keeps Gold and up. Ratings carry a card where no such play exists.
 */
export const FIELD_MARGIN = 8;

/**
 * The event a card's play is read for. `ownSeriesOnly` (2026-11-04): only the
 * event's own series counts - play there carries at calibration
 * OBS_K_OWN_SERIES, play elsewhere was tested and does not.
 */
export interface ObservedEvent { series?: string | null; ratingsMax?: number | null; ownSeriesOnly?: boolean }

/**
 * AGE (2026-11-05). An own-series read weighs each run day's play by
 * 0.5^(age / OBS_HALF_LIFE_DAYS), each day read against that day's field
 * (observed_card_stats.by_day): a card that was +0.3 FIP on the field a
 * month ago and level with it now reads mostly as now, and its sample shrinks
 * with age, so the ratings carry more of it. Rows imported before by_day fall
 * back to the whole-series line. Other reads (Cards, Played) stay whole.
 */
const dayNow = (): number => {
  const [y, m, d] = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" }).split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};
const decayed = (col: 1 | 2, today: number, halfLife: number) =>
  sql.raw(`(select sum((e->>${col})::float * power(0.5, greatest(0, ${today} - (e->>0)::float) / ${halfLife})) from jsonb_array_elements(by_day) e)`);

/**
 * The weakest field whose play may count for an event: its own series' strength
 * when its exports are on file, else its value ceiling less 3 (a field plays a
 * little under its cap: Gold Rush 89 -> 86, Bronze 69 -> 66), less FIELD_MARGIN.
 * Null (no floor) for an event with neither.
 */
export function fieldFloor(book: ObservedBook, ev: { series?: string | null; ratingsMax?: number | null }): number | null {
  const own = ev.series ? book.strength.get(ev.series) : undefined;
  const level = own ?? (ev.ratingsMax != null ? ev.ratingsMax - 3 : null);
  return level == null ? null : level - FIELD_MARGIN;
}

export async function loadObservedBook(cardIds?: readonly number[], excludeSeries: readonly string[] = [], halfLife = OBS_HALF_LIFE_DAYS, single?: string | null): Promise<ObservedBook> {
  const today = dayNow();
  const dw = decayed(1, today, halfLife), ddev = decayed(2, today, halfLife);
  const empty: ObservedBook = { lines: [], base: new Map(), played: [], strength: new Map() };
  if (cardIds && !cardIds.length) return empty;
  const only = cardIds ? sql` and card_id in (${sql.join(cardIds.map((id) => sql`${id}`), sql`, `)})` : sql``;
  const skip = excludeSeries.length ? sql` and series not in (${sql.join(excludeSeries.map((s) => sql`${s}`), sql`, `)})` : sql``;
  const daily = V5 ? sql`, by_day` : sql``;
  // Keep multi-series Neon HTTP responses bounded when daily histories are included.
  const readSeries = async (query: (filter: ReturnType<typeof sql>) => Promise<unknown>) => {
    if (single) return asRows(await query(sql` and series = ${single}`));
    const all = asRows(await db.execute(sql`select distinct series from observed_card_stats order by series`));
    const chunks: Row[][] = [];
    for (let i = 0; i < all.length; i += 12) chunks.push(all.slice(i,i+12));
    const rows: Row[] = [];
    for (let i = 0; i < chunks.length; i += 3) {
      const parts = await Promise.all(chunks.slice(i,i+3).map(chunk =>
        query(sql` and series in (${sql.join(chunk.map(r => sql`${str(r.series)}`), sql`, `)})`).then(asRows)));
      for (const part of parts) rows.push(...part);
    }
    return rows;
  };
  const lines = await readSeries(filter => db.execute(sql`
    select card_id, series, is_pitcher, pa, ip, woba, fip, (counters->>'BF')::float bf, ${dw} dw, ${ddev} ddev${cardIds ? sql`` : daily}
    from observed_card_stats where true${filter}${only}${skip}`));
  if (!lines.length) return empty;
  const seriesIn = sql.join([...new Set(lines.map((l) => str(l.series)))].map((s) => sql`${s}`), sql`, `);
  // Series baselines from the same table, so they carry the same exclusions:
  // one row per (series, side, counter) summed over every card that played it.
  const sums = asRows(await db.execute(sql`
    select series, is_pitcher, e.key k, sum((e.value)::float) v
    from observed_card_stats, jsonb_each_text(counters) e
    where series in (${seriesIn}) group by 1, 2, 3`));
  const vol = asRows(await db.execute(sql`
    select series, is_pitcher, sum(pa)::float pa, sum(ip)::float ip
    from observed_card_stats where series in (${seriesIn}) group by 1, 2`));
  const collapse = new Map<string, { h: Record<string, number>; p: Record<string, number>; ip: number; pa: number }>();
  const at = (series: string) => {
    const c = collapse.get(series) ?? { h: {}, p: {}, ip: 0, pa: 0 };
    collapse.set(series, c);
    return c;
  };
  for (const r of sums) (r.is_pitcher ? at(str(r.series)).p : at(str(r.series)).h)[str(r.k)] = num(r.v);
  for (const r of vol) { const c = at(str(r.series)); if (r.is_pitcher) c.ip += num(r.ip); else c.pa += num(r.pa); }
  const base = new Map<string, { woba: number; fip: number }>();
  for (const [series, c] of collapse) {
    base.set(series, {
      woba: wobaOf([stintLike(c.h, 0, c.pa) as never]),
      fip: fipOf([stintLike(c.p, c.ip, 0) as never]),
    });
  }
  // Every card that played those series, for each field's level. With no
  // card filter the lines are that already.
  const played = cardIds ? await readSeries(filter => db.execute(sql`
    select series, card_id, is_pitcher, pa, (counters->>'BF')::float bf, ${dw} dw${daily}
    from observed_card_stats where series in (${seriesIn})${filter}`)) : lines;
  const str_ = asRows(await db.execute(sql`
    select o.series, sum(case when o.is_pitcher then coalesce((o.counters->>'BF')::float, 0) else coalesce(o.pa, 0) end * c.card_value)
         / nullif(sum(case when o.is_pitcher then coalesce((o.counters->>'BF')::float, 0) else coalesce(o.pa, 0) end), 0) s
    from observed_card_stats o join cards c on c.card_id = o.card_id
    where o.series in (${seriesIn}) and c.card_value is not null group by 1`));
  const strength = new Map<string, number>();
  for (const r of str_) if (r.s != null && Number.isFinite(num(r.s))) strength.set(str(r.series), num(r.s));
  const history = new Map<string,History[]>();
  if(V5)for(const r of played){
    if(!Array.isArray(r.by_day))continue;
    const key=str(r.series);
    if(!history.has(key)) history.set(key,[]);
    history.get(key)!.push({id:num(r.card_id),pitcher:!!r.is_pitcher,days:r.by_day});
  }
  return { history, halfLife, lines, base, played, strength };
}

/** loadObservedRuns on a loaded book, in the run environment `modelRuns` scores. */
export function observedRunsFrom(
  book: ObservedBook,
  modelRuns: (cardId: number) => number | null | undefined,
  reference?: (cardId: number) => number | null | undefined,
  /** The event: play against fields weaker than fieldFloor() is left out of each card's line. */
  event?: ObservedEvent,
): Map<number, ObservedRuns> {
  const out = new Map<number, ObservedRuns>();
  const floor = event ? fieldFloor(book, event) : null;
  if (!book.lines.length) return out;
  if (event?.ownSeriesOnly && !event.series) return out;
  const c = compiled(book, !!event?.ownSeriesOnly);
  const own = event?.ownSeriesOnly ? c.series.indexOf(event.series!) : -1;
  if (event?.ownSeriesOnly && own < 0) return out;
  // The level of each field on the model's scale: PA-weighted (BF for arms)
  // mean of the model's runs over every card that played the series.
  const n = c.series.length;
  const num_ = new Float64Array(2 * n), den = new Float64Array(2 * n);
  const { card: pc, side: ps, w: pw } = c.played;
  for (let i = 0; i < pc.length; i++) {
    const m = modelRuns(pc[i]);
    if (m == null || !Number.isFinite(m)) continue;
    num_[ps[i]] += m * pw[i]; den[ps[i]] += pw[i];
  }
  // Pool each card: sum of (level + deviation) * weight, over sum of weight.
  const acc = new Map<number, { num: number; den: number; series: Set<number> }>();
  const { card, side, dev, w } = c.lines;
  for (let i = 0; i < card.length; i++) {
    const k = side[i], s = k >> 1;
    if (own >= 0 && s !== own) continue;
    if (floor != null) { const st = c.strength[s]; if (!Number.isNaN(st) && st < floor) continue; }
    if (!(den[k] > 0)) continue;
    const M = num_[k] / den[k];
    const a = acc.get(card[i]) ?? { num: 0, den: 0, series: new Set<number>() };
    a.num += dev[i] + (M / 700) * w[i];   // deviation + the field's level, both in runs over the line
    a.den += w[i];
    a.series.add(s);
    acc.set(card[i], a);
  }
  const history=event?.ownSeriesOnly && event.series ? book.history?.get(event.series) : null;
  const adjusted=history?.length ? fieldHistory(history,modelRuns,dayNow(),book.halfLife) : undefined;
  for (const [id, a] of acc) {
    if (a.den <= 0) continue;
    const m = reference?.(id);
    const x=adjusted?.get(id);
    out.set(id, { runs: x?.runs ?? (a.num / a.den) * 700, n: x?.n ?? a.den, series: a.series.size, model: m != null && Number.isFinite(m) ? m : null });
  }
  return out;
}

/**
 * Each series' level on the model's scale (M_s above): the PA-weighted (BF for
 * arms) mean of `modelRuns` over every card that played it, whole-series, not
 * aged. Keyed by seriesSide(). A card's model runs less its series' level is
 * what the model expects it to post against that field, the deviation the
 * blend sets its play against; /cards shows the two side by side per series.
 */
export function seriesLevels(book: ObservedBook, modelRuns: (cardId: number) => number | null | undefined): Map<string, number> {
  const out = new Map<string, number>();
  if (!book.played.length) return out;
  const c = compiled(book, false);
  const n = c.series.length;
  const num_ = new Float64Array(2 * n), den = new Float64Array(2 * n);
  const { card, side, w } = c.played;
  for (let i = 0; i < card.length; i++) {
    const m = modelRuns(card[i]);
    if (m == null || !Number.isFinite(m)) continue;
    num_[side[i]] += m * w[i]; den[side[i]] += w[i];
  }
  for (let k = 0; k < 2 * n; k++) if (den[k] > 0) out.set(seriesSide(c.series[k >> 1], (k & 1) === 1), num_[k] / den[k]);
  return out;
}
export const seriesSide = (series: string, isPitcher: boolean) => `${series}|${isPitcher ? "P" : "B"}`;

/**
 * A book's lines with everything that doesn't depend on the run environment
 * worked out once: Card Fit reads the same book in ~90 environments a load.
 * Lines that can never count (no series baseline, no PA or BF, no wOBA or FIP)
 * are dropped here, exactly as the reader would skip them. A slot `side` is
 * series index × 2 + 1 for arms.
 */
interface CompiledBook {
  series: string[];
  strength: Float64Array;
  played: { card: Int32Array; side: Int32Array; w: Float64Array };
  lines: { card: Int32Array; side: Int32Array; dev: Float64Array; w: Float64Array };
}
const compiledBooks = new WeakMap<ObservedBook, CompiledBook>();
const compiledAged = new WeakMap<ObservedBook, CompiledBook>();
/** `aged`: each line from its by_day, weighed by age (see AGE); lines without by_day read whole. */
function compiled(book: ObservedBook, aged = false): CompiledBook {
  const cache = aged ? compiledAged : compiledBooks;
  const hit = cache.get(book);
  if (hit) return hit;
  const index = new Map<string, number>();
  const idx = (series: string) => { let i = index.get(series); if (i == null) { i = index.size; index.set(series, i); } return i; };
  const pCard: number[] = [], pSide: number[] = [], pW: number[] = [];
  for (const r of book.played) {
    const w = aged && r.dw != null ? num(r.dw) : r.is_pitcher ? num(r.bf) : num(r.pa);
    if (!(w > 0)) continue;
    pCard.push(num(r.card_id)); pSide.push(idx(str(r.series)) * 2 + (r.is_pitcher ? 1 : 0)); pW.push(w);
  }
  const lCard: number[] = [], lSide: number[] = [], lDev: number[] = [], lW: number[] = [];
  for (const l of book.lines) {
    const series = str(l.series), b = book.base.get(series);
    if (!b) continue;
    let dev: number, w: number;
    if (aged && l.dw != null && l.ddev != null) {
      // Already runs above each day's own field, summed over the line with the age weights.
      w = num(l.dw); dev = num(l.ddev);
      if (!(w > 0)) continue;
    } else if (l.is_pitcher) {
      const bf = num(l.bf);
      if (!(bf > 0) || l.fip == null || !(b.fip > 0)) continue;
      // FIP is runs per 9 IP; over the card's own IP; saved = negative allowed.
      dev = -((num(l.fip) - b.fip) / 9) * num(l.ip); w = bf;
    } else {
      const pa = num(l.pa);
      if (!(pa > 0) || l.woba == null || !(b.woba > 0)) continue;
      dev = ((num(l.woba) - b.woba) / WOBA_SCALE) * pa; w = pa;
    }
    lCard.push(num(l.card_id)); lSide.push(idx(series) * 2 + (l.is_pitcher ? 1 : 0)); lDev.push(dev); lW.push(w);
  }
  const series = [...index.keys()];
  const out: CompiledBook = {
    series,
    strength: Float64Array.from(series, (s) => book.strength.get(s) ?? NaN),
    played: { card: Int32Array.from(pCard), side: Int32Array.from(pSide), w: Float64Array.from(pW) },
    lines: { card: Int32Array.from(lCard), side: Int32Array.from(lSide), dev: Float64Array.from(lDev), w: Float64Array.from(lW) },
  };
  cache.set(book, out);
  return out;
}

/** env-fit's both-hands read of a scored universe: the `reference` for loadObservedRuns. */
export function bothHands(fits: { runsR: Map<number, number>; runsL: Map<number, number> }) {
  return (id: number): number | null => {
    const r = fits.runsR.get(id), l = fits.runsL.get(id);
    return r == null || l == null ? null : 0.7 * r + 0.3 * l;
  };
}

/** Precision-weighted blend of a model figure with an observed one. */
export function blendRuns(model: number, obs: ObservedRuns | undefined, k = OBS_K_DEFAULT): number {
  if (!obs || !(obs.n > 0)) return model;
  return (obs.n * obs.runs + k * model) / (obs.n + k);
}
