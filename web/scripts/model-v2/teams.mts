/**
 * MODEL v2, step 1-2: one row per team-event, across run environments.
 *
 * Sources
 *   - tournament exports on disk: Tourney Data/Cap Exports/*.csv and the six
 *     PTCS 7 Championship brackets (Tourney Data/PTCS7 Championship/<b>_all.csv)
 *   - league seasons from the database (league_snapshots split 'all'), one
 *     row per team per league-week; 2026-10-01 is dropped (a mid-week copy of
 *     the 10-04 season). The week's era is fitted from its own play
 *     (league-era), except 10-04, which L.J. named (1952).
 *
 * Per team: games (sum of starts), runs for/against, the CURRENT model's
 * offence / defence / pitching in runs per game (env-fit in the event's own
 * environment; gloves × gloveScale), and roster traits weighted by playing
 * time. Jim-beater tournament teams are dropped.
 *
 *   node --import tsx scripts/model-v2/teams.mts   → $MV2_DIR/teams.json
 *
 * MV2_TOURDIR=Archive/Completed reads every archived export instead of the Cap
 * Exports (2026-10-25 defence test: 701 exports, the Cap Exports among them);
 * MV2_PITCH_LHB=field|flat sets the arms' vL/vR blend (default: by throwing hand in tournaments).
 * MV2_BEND=1 / MV2_BEND=0 prices bats on the curved / straight calibration (calibration.ts hit.bend) for this run, without editing the fitted file.
 * MV2_NO_LEAGUE=1 skips the league seasons; MV2_NO_TOUR=1 skips the tournaments;
 * MV2_LEAGUE_YEAR pins the league era; MV2_LEAGUE_OLD / MV2_LEAGUE_MULT: see LEAGUE_OLD. Each team row also carries `dpos`:
 * per position, PA per game ÷ 700 times the rating's gap to the unit's
 * PA-weighted field mean (lin), the part of that gap below −20 (lo) and above
 * +15 (hi), and production's glove runs (prod), all × gloveScale. `dsub` carries
 * the error, range and arm sub-ratings the same way (PA per game ÷ 700 times the gap
 * to the unit's field mean, infield or outfield by position, no gloveScale); `gs` is the unit's
 * gloveScale, to put them on dpos's footing (2026-11-03 OF range/arm test).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { isCompetitiveDumpFile } from "@/lib/analytics/dump-files";
import { parseDump } from "@/lib/analytics/dumps";
import { chicagoDay } from "@/lib/format";
import { archivedPricing, type ArchivePricing, type ArchiveRules } from "@/lib/analytics/archive-event-format";
import { inArray } from "drizzle-orm";
import { neon } from "@neondatabase/serverless";
import { db } from "@/db/client";
import { cards } from "@/db/schema";
import { envFitMaps } from "@/lib/analytics/env-fit";
import { CALIBRATION, RECORD_K } from "@/lib/analytics/calibration";
import { eraFor, parkFor, eraTable, leagueRow } from "@/lib/analytics/tournament-env";
import { fieldingRuns, framingRuns, gloveScale } from "@/lib/analytics/fielding";
import { parseLeagueExport, collectionVocab, type LeagueStint } from "@/lib/ingest/league";
import { formRatings } from "@/lib/card-forms";
import { scanForJimBeaters } from "@/lib/ingest/jim";
import { fitEraYear, leagueEnvYear } from "@/lib/analytics/league-era";
import { loadObservedBook, observedRunsFrom } from "@/lib/analytics/observed-blend";
import { cardRecords } from "@/lib/analytics/card-record";
const OBS_KS = [20000, 5000, 1500, 500, 150];

const OUT = process.env.MV2_DIR ?? "/tmp/mv2";
// Force the bend on/off only when the builder would allow it. Team caps
// always stay straight; unresolved format stays straight and out of the A/B.
if (process.env.MV2_BEND === "1" && CALIBRATION.hit.bend) CALIBRATION.hit.bend.applied = true;
if (process.env.MV2_BEND === "0" && CALIBRATION.hit.bend) CALIBRATION.hit.bend.applied = false;
mkdirSync(OUT, { recursive: true });
const sql = neon(process.env.DATABASE_URL!);
const ROOT = "..";
const CHAMP: Record<string, number> = { bronze: 9070002, silver: 9070003, gold: 9070004, diamond: 9070005, open: 9070006, cap: 9070008 };

/** A tournament export is parsed when its turn comes (`load`), so 700 archived exports never sit in memory together. */
type Unit = { kind: "tour" | "league"; id: string; year: number; stadium: string | null; stints?: LeagueStint[]; load?: () => LeagueStint[]; pricing?: ArchivePricing; runDay?: string | null };
const units: Unit[] = [];

// ---- tournaments
type Tour = ArchiveRules & { id: number; series: string | null; slot: number | null };
const tours = process.env.MV2_NO_TOUR ? [] : await sql.query(
  `select id, series, slot, env_year, stadium, restrictions from tournaments`
) as Tour[];
const bySeries = new Map<string, Tour[]>();
for (const t of tours) if (t.series) {
  const rows = bySeries.get(t.series) ?? [];
  rows.push(t);
  bySeries.set(t.series, rows);
}
const dumpDirs = [`${ROOT}/Tourney Data`, `${ROOT}/Archive/dumps`];
// Exact community run dates only (slot*10000 + run, as in import-observed).
// A file mtime, interpolated date or slug's apparent format is not evidence.
const runDays = new Map<number, string | null>();
if (!process.env.MV2_NO_TOUR) for (const dir of dumpDirs) {
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter(isCompetitiveDumpFile)) {
    for (const e of parseDump(readFileSync(`${dir}/${file}`, "utf8"))?.events ?? []) {
      const id = Number(e.id);
      const start = e.start > 0 ? chicagoDay(new Date(e.start * 1000)) : null;
      if (!start) continue;
      runDays.set(id, !runDays.has(id) || runDays.get(id) === start ? start : null);
    }
  }
}
const runDayOf = (id: number) => runDays.get(id) ?? null;
const capDir = `${ROOT}/${process.env.MV2_TOURDIR ?? "Tourney Data/Cap Exports"}`;
for (const f of process.env.MV2_NO_TOUR ? [] : readdirSync(capDir).sort()) {
  const m = /^(.+)_(\d+)\.csv$/i.exec(f);
  if (!m) continue;
  const [, slug, run] = m;
  const choices = bySeries.get(slug) ?? [];
  // Multiple catalogue records for one slug aren't interchangeable. Don't
  // choose an arbitrary current format or park from the query's row order.
  if (choices.length !== 1) { console.log(`skip ${f}: ${choices.length} catalogue matches for ${slug}; format unknown`); continue; }
  const t = choices[0], runIndex = Number(run);
  const runDay = t.slot != null && runIndex < 10000 ? runDayOf(t.slot * 10000 + runIndex) : null;
  const pricing = archivedPricing(t, runDay);
  const load = () => parseLeagueExport(readFileSync(`${capDir}/${f}`, "utf8"), f).stints;
  units.push({ kind: "tour", id: f.replace(/\.csv$/i, ""), year: pricing.year ?? 2010, stadium: pricing.stadium, pricing, runDay, load });
}
for (const [b, tid] of process.env.MV2_NO_TOUR ? [] : Object.entries(CHAMP)) {
  const t = tours.find((x) => x.id === tid);
  if (!t) { console.log(`skip PTCS7 ${b}: missing catalogue tournament ${tid}`); continue; }
  const f = `ptcs7champ${b}_1.csv`;
  const runDay = runDayOf(tid), pricing = archivedPricing(t, runDay);
  const { stints } = parseLeagueExport(readFileSync(`${ROOT}/Tourney Data/PTCS7 Championship/${b}_all.csv`, "utf8"), f);
  units.push({ kind: "tour", id: `ptcs7champ${b}`, year: pricing.year ?? 2010, stadium: pricing.stadium, pricing, runDay, stints });
}

/*
 * League units score as the app does (league-era leagueEnvYear, tournament-env leagueRow:
 * 2010 unless a theme week, with the league's event multipliers). MV2_LEAGUE_OLD=1 is
 * the scoring before 2026-11-03 (fitted era, no multipliers); MV2_LEAGUE_MULT="BB=1.104,…"
 * scales the plain era rates by hand instead.
 */
const LEAGUE_OLD = !!process.env.MV2_LEAGUE_OLD;
const LEAGUE_MULT: Record<string, number> | null = process.env.MV2_LEAGUE_MULT ? Object.fromEntries(process.env.MV2_LEAGUE_MULT.split(",").map((x) => { const [k, v] = x.split("="); return [k, Number(v)]; })) : null;

// ---- league seasons
const snaps = process.env.MV2_NO_LEAGUE ? [] : (await sql.query(`select id, league, captured_on::date::text on_ from league_snapshots where split = 'all' and captured_on::date <> '2026-10-01' order by captured_on, league`)) as any[];
const eraOf = new Map<string, number>();
for (const s of snaps) {
  if (eraOf.has(s.on_)) continue;
  if (process.env.MV2_LEAGUE_YEAR) { eraOf.set(s.on_, Number(process.env.MV2_LEAGUE_YEAR)); continue; }
  if (LEAGUE_OLD) {
    if (s.on_ === "2026-10-04") { eraOf.set(s.on_, 1952); continue; }
    const fit = await fitEraYear(s.on_);
    eraOf.set(s.on_, fit ? Number(fit.year) || 2010 : 2010);
  } else eraOf.set(s.on_, (await leagueEnvYear(s.on_)).year);
}
for (const s of snaps) {
  const rows = (await sql.query(`select cid, name, pos, org, is_pitcher, is_free_agent, is_variant, val, pa, ip, ratings, stats from league_stints where snapshot_id = $1`, [s.id])) as any[];
  let stints = rows.filter((r) => !r.is_free_agent).map((r) => ({ cid: r.cid, name: r.name, pos: r.pos, org: r.org, isPitcher: r.is_pitcher, isVariant: r.is_variant, pa: r.pa, ip: r.ip, ratings: r.ratings, stats: r.stats })) as unknown as LeagueStint[];
  // Snapshots imported before the parser kept R / Ra / GS: re-read the week's file from disk.
  if (!stints.some((x) => x.isPitcher && x.stats.GS_p != null)) {
    const folder = s.on_ === "2026-06-28" ? "2026-07-06" : s.on_;
    let files: string[] = [];
    try { files = readdirSync(`${ROOT}/League Data/${folder}`); } catch { /* no folder */ }
    const f = files.find((x) => x.toLowerCase().includes(String(s.league).toLowerCase()) && /_all\.csv/i.test(x));
    if (!f) { console.log(`skip ${s.league}@${s.on_}: no R/GS in the DB and no file on disk`); continue; }
    stints = parseLeagueExport(readFileSync(`${ROOT}/League Data/${folder}/${f}`, "utf8"), f).stints.filter((x) => !x.isFreeAgent);
  }
  units.push({ kind: "league", id: `${s.league}@${s.on_}`, year: eraOf.get(s.on_)!, stadium: null, stints });
}
console.log(`units: ${units.filter((u) => u.kind === "tour").length} tournament exports, ${units.filter((u) => u.kind === "league").length} league seasons; league eras ${JSON.stringify(Object.fromEntries(eraOf))}`);


// ---- card table
type CardRow = typeof cards.$inferSelect;
const card = new Map<number, CardRow>();
const tried = new Set<number>();
async function ensureCards(st: LeagueStint[]) {
  const ids = [...new Set(st.map((s) => s.cid).filter((x): x is number => x != null && !tried.has(x)))];
  ids.forEach((x) => tried.add(x));
  for (let i = 0; i < ids.length; i += 2000) for (const c of await db.select().from(cards).where(inArray(cards.cardId, ids.slice(i, i + 2000)))) card.set(c.cardId, c);
}

const out: any[] = [];
/** MV2_OBS_ERA=N: the track record counts only series run within N years of the unit's environment (seriesYear). */
const OBS_ERA = process.env.MV2_OBS_ERA != null ? Number(process.env.MV2_OBS_ERA) : null;
/** MV2_YEAR_MAX / MV2_YEAR_MIN: score only the units whose run environment falls in this range. */
const YEAR_MAX = process.env.MV2_YEAR_MAX ? Number(process.env.MV2_YEAR_MAX) : Infinity, YEAR_MIN = process.env.MV2_YEAR_MIN ? Number(process.env.MV2_YEAR_MIN) : -Infinity;
const obsSeries = OBS_ERA != null ? ((await sql.query(`select distinct series from observed_card_stats`)) as any[]).map((r) => String(r.series)) : [];
/** A series' run-environment year: the catalogue's, else an archived export's; a "-preYYYYMMDD" series takes its successor's. Null when unknown. */
const unitYear = new Map<string, number>();
for (const u of units) if (u.kind === "tour") unitYear.set(u.id.replace(/_\d+$/, ""), u.year);
const seriesYear = (s: string): number | null => { const b = s.replace(/-pre\d{8}$/, ""); return (bySeries.get(b)?.length === 1 ? bySeries.get(b)?.[0].env_year : null) ?? unitYear.get(b) ?? null; };
if (OBS_ERA != null) console.log(`track record: series within ${OBS_ERA} years; years known for ${obsSeries.filter((s) => seriesYear(s) != null).length} of ${obsSeries.length} series`);
for (const u of units) {
  if (u.year > YEAR_MAX || u.year < YEAR_MIN) continue;
  let era = eraFor(u.year) ?? { row: eraTable["0"] };
  if (u.kind === "league" && LEAGUE_MULT) era = { ...era, row: { ...era.row, rates: Object.fromEntries(Object.entries(era.row.rates).map(([k, v]) => [k, (v as number) * (LEAGUE_MULT[k] ?? 1)])) as unknown as typeof era.row.rates } };
  else if (u.kind === "league" && !LEAGUE_OLD) era = { ...era, row: leagueRow(era.row) };
  const park = u.stadium ? parkFor(u.stadium).row : null;
  const uStints = u.stints ?? u.load!();
  await ensureCards(uStints);
  let stints = uStints.filter((s) => s.cid != null && card.has(s.cid));
  if (u.kind === "tour") {
    const jim = scanForJimBeaters(uStints);
    const bad = new Set(jim.flagged.map((x) => x.org));
    stints = stints.filter((s) => !bad.has(s.org));
  }
  /*
   * Variant copies as their own form (2026-10-17 audit: a quarter of tournament
   * play is variants, 4-5 points over the base card): id −cid, rated
   * formRatings(base, the copy's exported ratings). Before this every copy was
   * scored at the base card's ratings.
   */
  const fid = (s: LeagueStint) => (s.isVariant ? -s.cid! : s.cid!);
  const formRatingsOf = new Map<number, Record<string, number>>();
  for (const s of stints) {
    const id = fid(s);
    if (formRatingsOf.has(id)) continue;
    const c = card.get(s.cid!)!;
    const base = c.ratings as Record<string, number>;
    formRatingsOf.set(id, s.isVariant ? formRatings(base, collectionVocab(s.ratings ?? {}), c.position) : base);
  }
  const ids = [...formRatingsOf.keys()];
  // the field's handedness, from playing time
  let bfL = 0, bf = 0, paL = 0, pa = 0;
  for (const s of stints) {
    const c = card.get(s.cid!)!;
    if (s.isPitcher) { const b = s.stats.BF ?? 0; bf += b; if (c.throws === "L") bfL += b; }
    else { const p = s.stats.PA ?? 0; pa += p; paL += p * (c.bats === "L" ? 1 : c.bats === "S" ? 0.5 : 0); }
  }
  const lhp = bf ? bfL / bf : 0.3, lhb = pa ? paL / pa : 0.35;
  const pool = ids.map((id) => { const c = card.get(Math.abs(id))!; return { cardId: id, isPitcher: !!c.isPitcher, bats: c.bats, throws: c.throws, ratings: formRatingsOf.get(id)!, role: c.pitcherRole }; });
  // Arms' vL/vR blend. Tournaments are priced as production prices them: by throwing hand (env-fit pitchLhbShareFor).
  // League seasons keep the field's own share, the frame their weights were fitted in. MV2_PITCH_LHB=field puts every
  // unit on the field's share (this harness before 2026-11-13); =flat on 0.45 (production before that date).
  const pitchLhb = process.env.MV2_PITCH_LHB === "flat" ? { pitchLhbShare: 0.45 } : process.env.MV2_PITCH_LHB === "field" || u.kind !== "tour" ? { pitchLhbShare: lhb } : {};
  // MV2_RECORD=1: price each card with its record in OTHER events too (card-record.ts). The unit's own event is left out, so no play is scored on itself. =bats / =arms takes one side.
  const RECORD = process.env.MV2_RECORD;
  const selfSeries = u.id.startsWith("ptcs7champ") ? Object.keys(CHAMP).map((b) => `ptcs7champ${b}`) : [u.id.replace(/_\d+$/, "")];
  const recs = RECORD && u.kind === "tour" ? cardRecords(ids.map(Math.abs), { year: u.year, exclude: selfSeries }) : null;
  const observed = recs ? new Map(ids.flatMap((id) => { const r = recs.get(Math.abs(id)), p = !!card.get(Math.abs(id))!.isPitcher; return r && (RECORD === "bats" ? !p : RECORD === "arms" ? p : true) ? [[id, { runs: r.runs, n: r.n, model: 0 }] as const] : []; })) : undefined;
  const fits = envFitMaps(pool, { observed, observedK: { ...RECORD_K }, era: era.row.rates, park, eraYear: u.year, roleTrust: 0.25, leagueLhbShare: lhb, ...pitchLhb, tournamentTerms: u.kind === "tour", capped: u.pricing?.capped });
  const gs = gloveScale(era.row.rates);
  // Track record from OTHER event types only (this unit's own series excluded), tournaments only.
  let obs: Map<number, { runs: number; n: number }> | null = null;
  if (u.kind === "tour" && process.env.MV2_OBS) {
    const series = u.id.startsWith("ptcs7champ") ? u.id : u.id.replace(/_\d+$/, "");
    const exclude = u.id.startsWith("ptcs7champ") ? Object.keys(CHAMP).map((b) => `ptcs7champ${b}`) : [series];
    // MV2_OBS_ERA=N (L.J. 11-04): only play from series whose run environment is within N years of this unit's.
    if (OBS_ERA != null) for (const s of obsSeries) { const y = seriesYear(s); if (y == null || Math.abs(y - u.year) > OBS_ERA) exclude.push(s); }
    const both = (id: number) => { const r = fits.runsR.get(id), l = fits.runsL.get(id); return r == null || l == null ? null : (1 - lhp) * r + lhp * l; };
    obs = observedRunsFrom(await loadObservedBook(ids.filter((id) => id > 0), exclude), both);
  }
  const blend = (id: number, model: number, K: number) => { const o = obs?.get(id); return o && o.n > 0 ? (o.n * o.runs + K * model) / (o.n + K) : model; };
  // the field's glove at each position: PA-weighted rating at the listed position
  const fieldPos = new Map<string, number>();
  { const acc = new Map<string, [number, number]>();
    for (const s of stints) { if (s.isPitcher) continue; const rt = formRatingsOf.get(fid(s))![`Pos Rating ${s.pos}`]; const p = s.stats.PA ?? 0; if (!rt || !p) continue; const a = acc.get(s.pos) ?? [0, 0]; a[0] += p * rt; a[1] += p; acc.set(s.pos, a); }
    for (const [k, [a, b]] of acc) fieldPos.set(k, a / b); }
  // The fielding sub-ratings behind the position rating (2026-10-27 error test): error and range, infield or outfield by position.
  const SUB: Record<string, [string, string, string]> = { "1B": ["Infield Error", "Infield Range", "Infield Arm"], "2B": ["Infield Error", "Infield Range", "Infield Arm"], "3B": ["Infield Error", "Infield Range", "Infield Arm"], SS: ["Infield Error", "Infield Range", "Infield Arm"], LF: ["OF Error", "OF Range", "OF Arm"], CF: ["OF Error", "OF Range", "OF Arm"], RF: ["OF Error", "OF Range", "OF Arm"] };
  const fieldSub = new Map<string, [number, number, number]>();
  { const acc = new Map<string, [number, number, number, number]>();
    for (const s of stints) { if (s.isPitcher || !SUB[s.pos]) continue; const r = formRatingsOf.get(fid(s))!; const e = r[SUB[s.pos][0]], g = r[SUB[s.pos][1]], m = r[SUB[s.pos][2]], p = s.stats.PA ?? 0; if (!(e > 0) || !(g > 0) || !(m > 0) || !p) continue; const a = acc.get(s.pos) ?? [0, 0, 0, 0]; a[0] += p * e; a[1] += p * g; a[2] += p * m; a[3] += p; acc.set(s.pos, a); }
    for (const [k, [e, g, m, n]] of acc) fieldSub.set(k, [e / n, g / n, m / n]); }
  const teams = new Map<string, any>();
  const T = (org: string) => { let t = teams.get(org); if (!t) { t = { unit: u.id, kind: u.kind, year: u.year, org, ...(u.pricing ? { constraintFormat: u.pricing.format, constraintSource: u.pricing.source, runDay: u.runDay } : {}), G: 0, W: 0, L: 0, R: 0, RA: 0, off: 0, def: 0, pit: 0, pitSP: 0, pitRP: 0, nSP: 0, nRP: 0, zr: 0, wraa: 0, pa: 0, bf: 0, bfSP: 0, lhbPA: 0, lhpBF: 0, tr: {} as Record<string, number> }; teams.set(org, t); } return t; };
  const addTr = (t: any, k: string, v: number | undefined, w: number) => { if (v == null || !Number.isFinite(v)) return; t.tr[k] = (t.tr[k] ?? 0) + v * w; t.tr[k + "#w"] = (t.tr[k + "#w"] ?? 0) + w; };
  for (const s of stints) {
    const c = card.get(s.cid!)!; const r = formRatingsOf.get(fid(s))!; const t = T(s.org);
    const R = fits.runsR.get(fid(s)), L = fits.runsL.get(fid(s));
    if (s.isPitcher) {
      const b = s.stats.BF ?? 0; t.G += s.stats.GS_p ?? 0; t.W += s.stats.W ?? 0; t.L += s.stats.L ?? 0; t.RA += s.stats.Ra ?? 0; t.bf += b;
      const starter = (s.stats.G_p ?? 0) > 0 ? (s.stats.GS_p ?? 0) >= 1 && (s.stats.GS_p ?? 0) >= 0.5 * (s.stats.G_p ?? 0) : s.pos === "SP";
      if (b > 0) { if (starter) t.nSP++; else t.nRP++; }
      if (R != null) { t.pit += (b * R) / 700; if (starter) t.pitSP += (b * R) / 700; else t.pitRP += (b * R) / 700; if (obs) for (const K of OBS_KS) t[`pit${K}`] = (t[`pit${K}`] ?? 0) + (b * blend(fid(s), R, K)) / 700; }
      if ((s.stats.GS_p ?? 0) > 0) t.bfSP += b;
      if (c.throws === "L") t.lhpBF += b;
      for (const k of ["Stuff", "Control", "pHR", "pBABIP", "Stamina"]) addTr(t, `arm ${k}`, r[k], b);
    } else {
      const p = s.stats.PA ?? 0; t.R += s.stats.R ?? 0; t.pa += p; t.zr += s.stats.ZR ?? 0; t.wraa += s.stats.wRAA ?? 0;
      if (R != null && L != null) { const m = (1 - lhp) * R + lhp * L; t.off += (p * m) / 700; if (obs) for (const K of OBS_KS) t[`off${K}`] = (t[`off${K}`] ?? 0) + (p * blend(fid(s), m, K)) / 700; }
      const rating = r[`Pos Rating ${s.pos}`];
      if (rating) t.def += (p * fieldingRuns(s.pos, rating) * gs) / 700;
      if (rating && fieldPos.has(s.pos)) {
        const rel = rating - fieldPos.get(s.pos)!, d = (t.dpos ??= {})[s.pos] ??= { lin: 0, lo: 0, hi: 0, prod: 0 };
        d.lin += (p * rel * gs) / 700; d.lo += (p * Math.min(rel + 20, 0) * gs) / 700; d.hi += (p * Math.max(rel - 15, 0) * gs) / 700; d.prod += (p * fieldingRuns(s.pos, rating) * gs) / 700;
      }
      const sub = SUB[s.pos], fs = fieldSub.get(s.pos);
      if (sub && fs && r[sub[0]] > 0 && r[sub[1]] > 0 && r[sub[2]] > 0) {
        const d = (t.dsub ??= {})[s.pos] ??= { err: 0, rng: 0, arm: 0 };
        d.err += (p * (r[sub[0]] - fs[0])) / 700; d.rng += (p * (r[sub[1]] - fs[1])) / 700; d.arm += (p * (r[sub[2]] - fs[2])) / 700;
      }
      // Catcher framing, kept apart from the glove so its own weight can be fitted (2026-10-18).
      if (s.pos === "C") t.frm = (t.frm ?? 0) + (p * framingRuns(r.CatcherFrame, u.year)) / 700;
      t.lhbPA += p * (c.bats === "L" ? 1 : c.bats === "S" ? 0.5 : 0);
      for (const k of ["Speed", "Stealing", "Baserunning", "Avoid Ks", "Power", "Eye", "BABIP", "Gap"]) addTr(t, `bat ${k}`, r[k], p);
    }
  }
  for (const t of teams.values()) {
    if (t.G < 5 || t.pa <= 0 || t.bf <= 0) continue;
    const tr: Record<string, number> = {};
    for (const k of Object.keys(t.tr)) if (!k.endsWith("#w")) tr[k] = t.tr[k] / t.tr[k + "#w"];
    tr["starter BF share"] = t.bfSP / t.bf; tr["LHB share"] = t.lhbPA / t.pa; tr["LHP share"] = t.lhpBF / t.bf;
    const ob: Record<string, number> = {};
    if (obs) for (const K of OBS_KS) { ob[`off${K}`] = (t[`off${K}`] ?? 0) / t.G; ob[`pit${K}`] = (t[`pit${K}`] ?? 0) / t.G; }
    // The rule labels wins-ab.py sorts events by: dropped here from 12-13 to 12-31, so it excluded every export.
    out.push({ unit: t.unit, kind: t.kind, year: t.year, org: t.org, ...(t.constraintFormat ? { constraintFormat: t.constraintFormat, constraintSource: t.constraintSource, runDay: t.runDay } : {}), G: t.G, W: t.W, L: t.L, R: t.R, RA: t.RA, off: t.off / t.G, def: t.def / t.G, frm: (t.frm ?? 0) / t.G, pit: t.pit / t.G, pitSP: t.pitSP / t.G, pitRP: t.pitRP / t.G, nSP: t.nSP, nRP: t.nRP, zr: t.zr / t.G, wraa: t.wraa / t.G, tr, ob, dpos: Object.fromEntries(Object.entries(t.dpos ?? {}).map(([k, v]: [string, any]) => [k, { lin: v.lin / t.G, lo: v.lo / t.G, hi: v.hi / t.G, prod: v.prod / t.G }])), dsub: Object.fromEntries(Object.entries(t.dsub ?? {}).map(([k, v]: [string, any]) => [k, { err: v.err / t.G, rng: v.rng / t.G, arm: v.arm / t.G }])), gs });
  }
  console.log(`${u.id.padEnd(34)} ${u.year} ${u.stadium ?? "neutral"}  teams ${[...teams.values()].filter((t) => t.G >= 5).length}`);
}
writeFileSync(`${OUT}/teams.json`, JSON.stringify(out));
writeFileSync(`${OUT}/archive-format-v1`, "Archive rules and cap-aware pricing included\n");
console.log(`wrote ${out.length} team rows → ${OUT}/teams.json`);
process.exit(0);
