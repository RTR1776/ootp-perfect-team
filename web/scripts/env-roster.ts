/**
 * Build a roster for an event that is not in the catalogue, scored by the
 * /runenv model rather than the fixed league composite.
 *
 * Uses the SAME fill (lib/roster-fill), rules and validator as /build and
 * champ:rosters — only the fit maps change (lib/analytics/env-fit), so the cap
 * search, slot tiers, ownership and legality all behave identically.
 *
 *   pnpm env:roster --year 1979 --park "Louisville Slugger Field" --park-year 2026 \
 *     --dh --min 90 --max 100 --cap 2444 --size 26 --name "Cwhit Cap Challenge 5"
 *
 * --compare also prints what the old league-composite fit would have picked.
 */
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { cards, cardSnapshots, collectionCards, uploads } from "@/db/schema";
import { formRatings } from "@/lib/card-forms";
import { FACE_KEYS } from "@/lib/league-hitters";
import { ARM_FACE_KEYS } from "@/lib/league-staff";
import {
  HIT_POS, boardShape, fillOnce, fillRoster, fitMaps, isComplete, nextBenchKey, offShapeKeys, poolShape, rosterShape, shapeKeys, type FillCard, type FillShape,
} from "@/lib/roster-fill";
import { rosterSize, validateRoster, type RosterRules, type RosterSlot } from "@/lib/roster-rules";
import { cardEligibility } from "@/lib/roster-rules";
import { LJ_FLOOR, describePosFloor, parsePosFloor, posFloorAt, type PosFloor } from "@/lib/pos-floor";
import { fieldingRuns, framingRuns, gloveScale } from "@/lib/analytics/fielding";
import { rosterObjective, LHP_SHARE_DEFAULT, RP_WEIGHT_DEFAULT, BENCH_WEIGHT_DEFAULT, CATCHER_REST_SHARE, staffStaminaRuns } from "@/lib/roster-objective";
import { seriesMeta } from "@/db/schema";
import { V4 } from "@/lib/analytics/challenger-v4";
import { envFitMaps, batsLeftOn, referenceFits } from "@/lib/analytics/env-fit";
import { eventRecord } from "@/lib/analytics/card-record";
import { RECORD_K, type ObsK } from "@/lib/analytics/calibration";
import { eraTable, parkRow } from "@/lib/analytics/runenv-view";
import { eraFor, PT_DEFAULT_ENV_YEAR } from "@/lib/analytics/tournament-env";
import { hitterRates, marginalRatings, pitcherRates, rangeFlags } from "@/lib/analytics/card-value";
import { BACKUP_PENALTY, CAP_BACKUP_FLOOR, backupPositions, BENCH_TIDY, optimizeRoster } from "@/lib/roster-optimize";
import { capLedger, isLeak } from "@/lib/cap-ledger";
import { solveRoster, type ExactResult } from "@/lib/roster-exact";
import { highs } from "@/lib/highs-load";
import { runSearch, toPlainFits, type SearchBest } from "@/lib/roster-search";
import { rateLine, solveEnv, blendPark, applyPark } from "@/lib/analytics/run-env";
import { matchEligible, readEligible } from "@/lib/ingest/eligible-pool";
import { impliedBaseCopies } from "@/lib/ingest/collection";
import { readFileSync } from "node:fs";
import { bestOrder, orderEnv, paLine, pitcherLine, shrink } from "@/lib/batting-order";
import { teamWeights, calibrationSlope, rationedEvent } from "@/lib/analytics/calibration";
import fieldConstruction from "../src/data/field-construction.json";
import { auditRoster, orderStaff, starterStaminaFloor, STAMINA_SLACK } from "../src/lib/roster-audit";
import { DEF_SUB_RUNS, depthChart, type DepthCard } from "../src/lib/depth-chart";
import { staffPerTeam, topShape, type SeriesBuild } from "@/lib/field-construction";
import { setRuleGuard } from "@/lib/set-evidence";
import { cardTypeNames } from "@/lib/card-sets";
import { loadSetEvidence } from "@/lib/set-evidence-server";
import { isBlocked } from "@/lib/blocked-cards";
import { otherCopyId, rationsVariants, spendVariants, withOtherCopies } from "@/lib/card-copies";
import { bothRoles, cardIdOf, formIdForSlot, isTwoWayForm, otherFormId, playersOn, twoWayForm, unitOf } from "@/lib/two-way";
import { boardRow } from "@/lib/load-file";
import { fitsPosition, slotCapacityIssues, slotOverflow, tierCode, TIER_ORDER } from "@/lib/roster-rules";

const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(`--${k}`);
const val = (k: string, d?: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const num = (k: string, d: number | null = null) => { const v = val(k); return v == null ? d : Number(v); };

const YEAR = num("year");
/** The era correction (calibration.ts ERA_SLOPES) is on unless --no-era-correct; PT default reads as 2010. */
const ERA_YEAR: number | null = argv.includes("--no-era-correct") ? null : (YEAR ?? 2010);
const PARK = val("park") ?? null;
const PARK_YEAR = num("park-year");
const DH = flag("dh");
const MIN = num("min");
const MAX = num("max");
const CAP = num("cap");
/** The roster size. A fixed pool (--pool-ids) without --bats/--sp/--rp resets it to its own shape (poolShape). */
let SIZE = num("size", 26)!;
const NAME = val("name", "ad-hoc event")!;
const VARIANT_CAP = num("variant-cap");
const YEAR_MIN = num("card-year-min");
const YEAR_MAX = num("card-year-max");
const COMPARE = flag("compare");
/** Path to an "eligible cards" export — replaces the DB collection snapshot. */
const POOL_CSV = val("pool") ?? null;
/**
 * Cards the roster must carry, by name. A missing one costs the objective
 * enough to dominate everything else, so hill-climbing pulls it in and then
 * repairs around it — which is also how you find out what it costs, since the
 * score difference against the free run IS the price of the conviction.
 */
const ASSUME_VARIANT = (val("assume-variant") ?? "").split(",").map((x) => Number(x.trim())).filter((n) => n > 0);
/** --assume-owned id[,id]: base cards he has bought but not yet uploaded, scored as owned. Never for a save. */
const ASSUME_OWNED = (val("assume-owned") ?? "").split(",").map((x) => Number(x.trim())).filter((n) => n > 0);
/**
 * --pool-ids id[,id]: score and arrange exactly these cards, owned or not (a
 * drafted roster: L.J.'s PTCS 7 Championship PD drafts, 2026-10-10). Replaces
 * the collection; each card plays as its base copy.
 */
const POOL_IDS = (val("pool-ids") ?? "").split(",").map((x) => Number(x.trim())).filter((n) => n > 0);
const MUST = (val("must") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
/** --show "Name,Name": print the model's runs for these owned cards in this event, whether or not they make the roster. */
const SHOW = (val("show") ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
/** Cards to exclude outright — for testing whether a headline card earns its points. */
const BAN = (val("ban") ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
/**
 * --sold id[,id]: cards he has sold since the collection upload (L.J. 10-26, Banks): out of
 * the pool by id, base and variant copies alike, until an upload without them lands.
 */
const SOLD = new Set((val("sold") ?? "").split(",").map((x) => Number(x.trim())).filter((n) => n > 0));
/**
 * --no-le: the event's rules line says "No LE" (Friday Nightmare Cap from
 * 2026-10-02). Limited Edition cards (card_sub_type "LE") stay out of the pool.
 *
 * --card-types 2,6,7: restrict the pool to OOTP's own card_type codes, for an
 * event that limits which KINDS of card may be used rather than their value.
 * With --series, a field that plays three sets or fewer (or one card year)
 * stops the run until --card-types / --card-year-min/max or --any-set is given.
 *
 * Saturday Diamond Variety is the case this exists for: "Only Negro League
 * Star+Future Legend+Snapshot may be used". Do not try to read the kind out of
 * the title — a Snapshot card is titled after its SET, so the field is full of
 * cards reading "Baseball Reference", "World Baseball Classic" and "Super
 * Utility" that are all card_type 7. Verified against the 121-team run 26
 * export: all 247 cards that played were type 2, 6 or 7 and nothing else.
 *
 *   2 Negro League Star · 6 Future Legend · 7 Snapshot
 */
const CARD_TYPES = new Set((val("card-types") ?? "").split(",").map((x) => Number(x.trim())).filter((n) => Number.isFinite(n) && n > 0));
/**
 * --optimize: climb from the λ fills. A fixed pool (--pool-ids) always does, since without it the build is the
 * greedy fill and the exact arrangement never runs (Pranksgiving Pop-up, 2026-11-25: 63.2 printed, 75.6 found
 * with the climb); --no-optimize keeps the fill.
 */
const OPTIMIZE = flag("optimize") || (POOL_IDS.length > 0 && !flag("no-optimize"));
/** --compare-search: also run /build's Optimise and Search longer (lib/roster-search) on the same inputs and print their scores. */
const COMPARE_SEARCH = flag("compare-search") || flag("compare-only");
/** --compare-only: /build's searches only, without the CLI's own λ climbs (its score was measured already). */
const COMPARE_ONLY = flag("compare-only");
/** Catchers the optimiser must carry. L.J. always carries two, and /build defaults to it; --min-catchers 0 turns it off. */
const MIN_CATCHERS = num("min-catchers", 2)!;
/**
 * Shortstops the optimiser must carry (L.J. 2026-10-04: a backup SS). Off by default since 10-17: the
 * backups check now asks for a true backup at every position, SS included, and a utility card can be
 * it (L.J.: "I know we have two SS ... I don't want to be that restrictive"). --min-ss 2 turns it on.
 */
const MIN_SS = num("min-ss", 0)!;
/** Long men (pen arms with stamina ≥ 45) the optimiser must carry (L.J. 2026-10-04); --min-long 0 turns it off. */
const MIN_LONG = num("min-long", 2)!;
/** A backup at every fielding position (L.J. 2026-10-04); --no-backups turns it off. */
/**
 * Backups are scored (roster-optimize BACKUP_PENALTY) only when cards can come and go. The rule picks
 * which cards make a roster; a fixed pool (--pool-ids, a drafted 26) has its roster already, so the
 * penalty could only move starters: PTMS 3 PD 1 (2026-11-18) started a 48 at short, a -43.5 bat, to
 * free the 83 there as a backup second baseman, 30.5 weighted runs below the best board. The roster
 * check still lists the positions nobody backs up.
 */
const BACKUPS = !flag("no-backups") && POOL_IDS.length === 0;
/**
 * --seed <load file>: hill-climb from this roster too (a saved roster's load
 * file: "R:C Name #id" / "SP1 Name #id" / "BN1 Name #id" lines). When new cards
 * arrive the best roster is usually the saved one plus a swap or two, so one
 * climb from it finds what a dozen λ starts from scratch do, in a fraction of
 * the time (L.J. 10-08: "how can we more quickly update rosters when cards
 * come out"). Cards no longer in the pool are dropped and the board refilled
 * around the rest. Pair it with a small --starts as a cross-check.
 */
const SEED = val("seed") ?? null;
/** --score <load file>: print this roster's objective, slot by slot, and stop. */
const SCORE = val("score") ?? null;
/** The λ a seeded start reports (it was not filled at any λ). */
const SEED_LAMBDA = -1;
/** The same for the exact search's board. */
const EXACT_LAMBDA = -2;
/** --search exact (default), climb (the search used until 2026-12-31) or both. */
const SEARCH = (val("search") ?? "exact") as "exact" | "climb" | "both";
/**
 * --candidate-limit N: prune each slot to its N best candidates by runs
 * before hill-climbing (what /build does with 30, so the search finishes in
 * seconds in the browser). Unset = the full pool, as before.
 */
const CANDIDATE_LIMIT = num("candidate-limit");
/**
 * --field: score against the environment the FIELD will actually produce, not
 * the era's baseline. Tournaments do not normalize, so what plays is the era
 * rates pushed through the average eligible bat and the average eligible arm.
 * In a value-capped event those two do not cancel — cap the value at 100 and
 * you exclude the best bats while keeping excellent arms, so the field
 * suppresses the era and contact gains on power.
 */
const FIELD = flag("field");
const MIN_DEF = num("min-def", 0.6)!;
/**
 * --min-pos: hard floor on a position rating. Defaults to L.J.'s rule (pos-
 * floor.ts): 70 everywhere, 50 in left, none at first or DH. A bare number is
 * that floor everywhere but first; "70,1B:0,LF:50" sets it per position.
 */
const MIN_POS: PosFloor = parsePosFloor(val("min-pos")) ?? LJ_FLOOR;
/**
 * --role-trust: how much of the relief role bonus to believe. 1 is the fitted
 * constant; the archived exports say most of it is inherited-runner accounting
 * (see env-fit's roleTrust). Drop it and SP cards can win bullpen slots.
 * The default is 0.25, what the app and every Claude pick use (it was 1 until
 * 2026-11-12, so a bare env:roster priced relievers ~3.4 runs/700 high).
 */
const ROLE_TRUST = num("role-trust", 0.25)!;
/** --no-leverage: weigh the pen's slots by batters faced only, not by leverage too (roster-objective penTilt). For before/after checks. */
const PEN_LEVERAGE = !flag("no-leverage");
/** --pen-stamina: keep the staff-stamina term on pen arms (the pricing before 11-01; roster-objective staminaTerm). For before/after checks. */
const PEN_STAMINA = !flag("pen-stamina");
/**
 * --obs-k N: how many PA (or BF) of the event's own play count as much as the model, both sides (default: calibration RECORD_K, measured 12-31). Was:
 * the model. 5000 is where held-out prediction peaks on the calibrated scale
 * (observed-blend.ts, pnpm observed:validate). 0 turns observed play off.
 */
// 2026-12-31: default is the card's record in every event it has played (card-record.ts) at RECORD_K;
// --obs-k N uses N for both sides, 0 turns the record off.
const OBS_K: ObsK = val("obs-k") != null ? num("obs-k", 0)! : RECORD_K;
const OBS_ON = typeof OBS_K !== "number" || OBS_K > 0;
const OBS_K_LABEL = typeof OBS_K === "number" ? String(OBS_K) : `${OBS_K.hit} PA bats / ${OBS_K.pit} BF arms; its play here whole, elsewhere at half; arms on runs allowed`;
/**
 * --obs-exclude "bronzeweekly": series left out of every card's observed play.
 * For an event whose format just changed: its own exports on file describe the
 * old format, so they should not count even as play elsewhere.
 */
const OBS_EXCLUDE = (val("obs-exclude") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
/**
 * --slots "G13,I13" — a slots event's per-tier maximums, as tier codes
 * P/D/G/S/B/I. A lower-tier card may fill a higher-tier slot, which is what
 * tierFitsSlots and slotCapacityIssues already implement, so this only has to
 * hand the shape over.
 *
 * Read off the field, not guessed: in Monday Wonky Historical Slots every team
 * that filled its roster carried exactly 13 cards at VAL 60+ and the rest Iron
 * (37 of 41), so the event is 13 high slots and 13 Iron slots.
 */
const SLOTS: Record<string, number> | null = (() => {
  const v = val("slots");
  if (!v) return null;
  const out: Record<string, number> = {};
  for (const part of v.split(/[,\s]+/).filter(Boolean)) {
    const m = /^([PDGSBI])(\d+)$/i.exec(part.trim());
    if (!m) throw new Error(`--slots: could not read "${part}" (want e.g. G13,I13)`);
    out[m[1].toUpperCase()] = Number(m[2]);
  }
  return out;
})();
/**
 * Playing-time weights for the objective. Defaults are the generic ones; both
 * are event-dependent and L.J. was right to push on them.
 *
 * --lhp-share: the share of plate appearances taken against left-handed
 *   pitching. 0.30 is the ordinary figure, but in a park that pays left-handed
 *   bats a run a game every roster in the field stacks lefties, and the
 *   counter to that is left-handed pitching — so the share faced climbs.
 * --rp-weight: a reliever's innings as a fraction of a starter's. MEASURED,
 *   not assumed: across 12,019 archived team-events with 10+ games, a starter
 *   faces 106.6 batters to a relief arm's 25.1 (0.24); in Gold Floor Cap
 *   specifically 89.2 to 27.7 (0.31). The old default of 0.5 bought roughly
 *   twice the bullpen the innings justify, which in a capped format is points
 *   taken off the lineup. 0.31 is the modern-era figure; pass 0.24 for a
 *   deadball or 1960s environment where starters go deeper still.
 */
const LHP_SHARE_FLAG = num("lhp-share");
/** --lhb-share: share of the field's PA taken by left-handed bats, for an event with no exports (default: the series' own, else 0.35). */
const LHB_SHARE_FLAG = num("lhb-share");
/** --pitch-lhb: share of a pitcher's batters who hit left, for blending his vL/vR lines (default 0.45). */
const PITCH_LHB = num("pitch-lhb");
/**
 * --rp-weight / --sp-weight: a reliever's / starter's batters faced as a
 * multiple of a lineup slot's PA (roster-objective). With --series they
 * default to what that series measured (src/data/field-construction.json,
 * written by import:observed), else 0.31 / 1.0.
 */
/** --no-glove-scale: price gloves at the archive average whatever the era's balls in play. */
const NO_GLOVE_SCALE = flag("no-glove-scale");
let GLOVE = 1;
/** Catcher framing's team weight (calibration.ts teamWeights `frm`); 1 with --no-team-weights. */
let FRAMING = 1;
const RP_WEIGHT_FLAG = num("rp-weight");
const SP_WEIGHT_FLAG = num("sp-weight");
let RP_WEIGHT = RP_WEIGHT_FLAG ?? RP_WEIGHT_DEFAULT;
let SP_WEIGHT = SP_WEIGHT_FLAG ?? 1;
const BENCH_WEIGHT = num("bench-weight", BENCH_WEIGHT_DEFAULT)!;
/** --c-rest N: the C slot's share that goes to the backup catcher on rest days (roster-objective CATCHER_REST_SHARE, 0.30 measured 12-05); 0 turns it off. */
const C_REST = num("c-rest", CATCHER_REST_SHARE)!;
/** The field's starters / relievers per team (set from --series exports); null leaves each arm at the measured weight. */
let FIELD_SP: number | null = null;
let FIELD_RP: number | null = null;
/**
 * --series slug: read the field off its exports (series_meta) — the staff
 * shape teams actually run, the share of innings thrown left-handed (the
 * vs-LHP lineup's weight) and the share of PA taken by left-handed bats (an
 * arm's park blend). --lhp-share, --bats/--sp/--rp still override.
 */
const SERIES = val("series") ?? null;

const f1 = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}`;

async function main() {
  // 2010 is databotai's label for PT's default engine, so it reads the default
  // row, as /build and the catalogue do (eraFor). eraTable["2010"] is MLB's 2010
  // (K 18.5% against the default's 22.6%): Late Bronze, Curiosities and Live
  // Bronze were built on it before 2026-09-29.
  const era = (YEAR != null ? eraFor(YEAR)?.row : undefined) ?? eraTable["0"];
  if (!era) throw new Error(`no era row for ${YEAR}`);
  const pr = parkRow(PARK, PARK_YEAR);
  if (PARK && !pr) console.log(`!! no park factors on file for ${PARK_YEAR} ${PARK} — running neutral`);

  const rules: RosterRules = {
    name: NAME, dh: DH, ratingsMin: MIN, ratingsMax: MAX,
    cardYearMin: YEAR_MIN, cardYearMax: YEAR_MAX, isDraft: false,
    restrictions: { teamCap: CAP, cards: SIZE, variantCap: VARIANT_CAP, variantsAllowed: VARIANT_CAP !== 0, slots: SLOTS, noLimitedEdition: flag("no-le") },
  };

  /* -------------------------------- the environment ------------------------ */
  const bp35 = pr ? blendPark(pr, 0.35) : null;
  const solved = solveEnv(era.rates, era.rg, bp35);
  const line = rateLine(bp35 ? applyPark(era.rates, bp35) : era.rates, solved.RG);
  console.log(`\n=== ${NAME} ===`);
  console.log(`${YEAR == null ? "PT default" : YEAR === PT_DEFAULT_ENV_YEAR ? "PT default (2010)" : YEAR} RE${pr ? ` @ ${PARK_YEAR} ${PARK}` : " (neutral park)"} · DH ${DH ? "on" : "off"} · value ${MIN ?? "—"}–${MAX ?? "—"} · cap ${CAP ?? "none"} · ${SIZE} players`);
  console.log(`R/G ${solved.RG.toFixed(2)}  AVG ${line.avg.toFixed(3)}  OBP ${line.obp.toFixed(3)}  SLG ${line.slg.toFixed(3)}  K% ${(line.kPct * 100).toFixed(1)}  HR/PA ${(line.hrPa * 100).toFixed(2)}%  preset ${solved.preset}`);
  console.log(`sac bunt (1st & 2nd, 0 out) ${solved.bunt_12_0 >= 0 ? "+" : ""}${solved.bunt_12_0.toFixed(3)} runs · steal break-even ${(solved.sbbe0 * 100).toFixed(1)}% (0 out) / ${(solved.sbbe1 * 100).toFixed(1)}% (1 out)`);
  if (pr) {
    const rgL = solveEnv(era.rates, era.rg, blendPark(pr, 1)).RG;
    const rgR = solveEnv(era.rates, era.rg, blendPark(pr, 0)).RG;
    console.log(`park: all-LHB lineup ${rgL.toFixed(2)} R/G vs all-RHB ${rgR.toFixed(2)} — ${Math.abs(rgL - rgR).toFixed(2)} R/G swing toward ${rgL > rgR ? "LEFT" : "RIGHT"}-handed bats`);
  }

  /* ----------------------------------- the pool ---------------------------- */
  // A series whose field plays only a few sets (or one card year) almost
  // always has a set rule the flags must repeat; stop rather than build from
  // every set. An eligible-cards export (--pool) already carries the game's filter.
  if (SERIES && !POOL_CSV) {
    const stop = setRuleGuard(SERIES, await loadSetEvidence(SERIES), {
      cardTypes: CARD_TYPES.size > 0, cardYears: YEAR_MIN != null || YEAR_MAX != null, cardYearMax: YEAR_MAX, anySet: flag("any-set"),
    });
    if (stop) { console.error(`\n!! ${stop}`); process.exit(1); }
  }
  const [latest] = await db.select({ id: uploads.id, at: uploads.uploadedAt }).from(uploads)
    .where(eq(uploads.kind, "collection")).orderBy(desc(uploads.uploadedAt), desc(uploads.id)).limit(1);
  if (!latest) throw new Error("no collection upload");
  const [shop] = await db.select({ id: uploads.id }).from(uploads)
    .where(eq(uploads.kind, "shop_list")).orderBy(desc(uploads.uploadedAt), desc(uploads.id)).limit(1);
  const owned = await db.select({ cardId: collectionCards.cardId, isVariant: collectionCards.isVariant, ratings: collectionCards.ratings })
    .from(collectionCards).where(eq(collectionCards.uploadId, latest.id));
  const universe = await db.select().from(cards);
  const byId = new Map(universe.map((c) => [c.cardId, c]));
  // A variant listed without its base implies the base (ingest/collection), for
  // an upload filed before the importer added those rows itself.
  const baseSet = new Set([
    ...owned.filter((o) => !o.isVariant).map((o) => o.cardId!),
    ...impliedBaseCopies(owned, (id) => /clubhouse/i.test(byId.get(id)?.title ?? "")),
  ]);
  const variants = new Map(owned.filter((o) => o.isVariant).map((o) => [o.cardId!, o.ratings]));
  /*
   * --assume-variant id[,id]: a variant he is about to buy, scored before he owns it. Its
   * ratings are his base copy's export scaled by the variant boost measured on his own
   * variants (Cliff Lee, Al Leiter, 2026-09-30: +8% on STU, CON, HRA and PBABIP, both
   * splits; hitters' BA, GAP, POW, EYE and K likewise). Never for a save: the copy isn't owned.
   */
  for (const id of ASSUME_VARIANT) {
    // A variant he'd buy outright, with no base of his to scale: the shop card's own splits, in the export's words.
    const shopCard = byId.get(id), r0 = (shopCard?.ratings ?? {}) as Record<string, number>;
    const base = (owned.find((o) => o.cardId === id && !o.isVariant)?.ratings as Record<string, number> | undefined)
      ?? (shopCard ? Object.fromEntries((shopCard.isPitcher ? ARM_FACE_KEYS : FACE_KEYS).filter(([face, k]) => / v[LR]$/.test(face) && r0[k] != null).map(([face, k]) => [face, r0[k]])) : undefined);
    if (!base) { console.log(`!! --assume-variant ${id}: no such card`); continue; }
    const scaled: Record<string, number> = { ...base };
    for (const [k, v] of Object.entries(base)) if (typeof v === "number" && /^(STU|CON|HRA|PBABIP|BA|GAP|POW|EYE|K) v[LR]$/.test(k)) scaled[k] = Math.round(v * 1.08);
    variants.set(id, scaled);
    console.log(`assumed variant ${id}: base export x1.08 on the split ratings`);
  }
  for (const id of ASSUME_OWNED) {
    if (!byId.has(id)) { console.log(`!! --assume-owned ${id}: no such card`); continue; }
    baseSet.add(id);
    console.log(`assumed owned ${id} ${byId.get(id)!.name} ${byId.get(id)!.cardValue}: bought, not yet in the collection upload`);
  }
  if (POOL_IDS.length) {
    baseSet.clear(); variants.clear();
    for (const id of POOL_IDS) if (byId.has(id)) baseSet.add(id); else console.log(`!! --pool-ids ${id}: no such card`);
    console.log(`pool: exactly ${baseSet.size} listed cards (--pool-ids), base copies`);
  }
  const ownedIds = POOL_IDS.length ? [...baseSet] : [...new Set([...owned.map((o) => o.cardId!), ...[...ASSUME_OWNED, ...ASSUME_VARIANT].filter((id) => byId.has(id))])];
  const prices = shop
    ? new Map((await db.select({ cardId: cardSnapshots.cardId, ask: cardSnapshots.sellOrderLow })
        .from(cardSnapshots).where(eq(cardSnapshots.uploadId, shop.id))).map((p) => [p.cardId, p.ask]))
    : new Map<number, number | null>();

  type P = FillCard & { pos: string; tier: string; bats: string | null; throws: string | null };
  const pool: P[] = [];

  if (POOL_CSV) {
    // The game already applied the event's filters to this export, so the file
    // IS the legal pool — no value window or ownership check to re-derive.
    const rows = readEligible(readFileSync(POOL_CSV, "utf8"));
    const { matched, unmatched } = matchEligible(rows, universe.map((c) => ({
      cardId: c.cardId, name: c.name, cardValue: c.cardValue, year: c.year,
      position: c.position, pitcherRole: c.pitcherRole, isPitcher: c.isPitcher,
      bats: c.bats, cardType: c.cardType, ratings: (c.ratings ?? {}) as Record<string, number>,
    })));
    // A base and its variant share a card id; keep the better (variant) form.
    const best = new Map<number, typeof matched[number]>();
    for (const m of matched) {
      const prev = best.get(m.cardId);
      if (!prev || (m.variant && !prev.variant)) best.set(m.cardId, m);
    }
    for (const m of best.values()) {
      pool.push({
        cardId: m.cardId, name: m.name, val: m.val, year: m.year, isPitcher: m.isPitcher,
        role: m.role, cardType: m.cardType, ratings: m.ratings,
        baseOwned: true, variantOwned: m.variant, variant: m.variant, player: byId.get(m.cardId)?.brefId ?? null,
        pos: byId.get(m.cardId)?.position ?? "", tier: byId.get(m.cardId)?.tier ?? "", bats: m.bats, throws: byId.get(m.cardId)?.throws ?? null,
      });
    }
    console.log(`pool from export: ${rows.length} rows -> ${pool.length} distinct cards${unmatched.length ? `; UNMATCHED (${unmatched.length}): ${unmatched.map((u) => `${u.name} ${u.value}`).join(", ")}` : "; all matched"}`);
  } else
  for (const cid of ownedIds) {
    const c = byId.get(cid);
    if (!c) continue;
    const base = (c.ratings ?? {}) as Record<string, number>;
    const vr = variants.get(cid) ?? null;
    const useVariant = VARIANT_CAP !== 0 && vr != null;
    const ratings = useVariant ? formRatings(base, vr, c.position) : base;
    const card: P = {
      cardId: cid, name: c.name, val: c.cardValue, year: c.year, isPitcher: c.isPitcher,
      role: c.pitcherRole, cardType: c.cardType, le: c.cardSubType === "LE", ratings,
      baseOwned: baseSet.has(cid), variantOwned: vr != null, player: c.brefId,
      variant: useVariant || !baseSet.has(cid), pos: c.position ?? "", tier: c.tier ?? "", bats: c.bats, throws: c.throws,
    };
    if (card.variant && !card.variantOwned) continue;
    if (CARD_TYPES.size && !CARD_TYPES.has(Number(c.cardType))) continue;
    if (cardEligibility(card, rules).errors.length) continue;
    pool.push(card);
  }
  // The cards L.J. never wants (lib/blocked-cards.ts), unless --must names one. A fixed or drafted pool plays as dealt.
  if (!POOL_IDS.length && !POOL_CSV) {
    const asked = new Set(MUST.map((n) => n.toLowerCase()));
    const gone = pool.filter((c) => isBlocked(c.cardId) && !asked.has(c.name.toLowerCase()) && !asked.has(`#${Math.abs(c.cardId)}`));
    for (const c of gone) pool.splice(pool.indexOf(c), 1);
    if (gone.length) console.log(`blocked from every build: ${gone.map((c) => `${c.name} ${c.val}`).join(", ")}`);
  }
  if (BAN.length) {
    const before = pool.length;
    for (let i = pool.length - 1; i >= 0; i--) if (BAN.includes(pool[i].name.toLowerCase())) pool.splice(i, 1);
    console.log(`banned ${before - pool.length}: ${BAN.join(", ")}`);
  }
  if (SOLD.size) {
    const gone = pool.filter((c) => SOLD.has(Math.abs(c.cardId)));
    for (let i = pool.length - 1; i >= 0; i--) if (SOLD.has(Math.abs(pool[i].cardId))) pool.splice(i, 1);
    console.log(`sold (--sold, not in the pool even if the collection upload still lists it): ${gone.map((c) => `${c.name} ${c.val} #${Math.abs(c.cardId)}`).join(", ") || "none of these were in this event's pool"}`);
  }
  if (CARD_TYPES.size) console.log(`card sets: ${cardTypeNames([...CARD_TYPES])} only`);
  // A fixed pool's own bats and arms, before the two-way forms join (poolShape below).
  const poolBats = pool.filter((c) => !c.isPitcher).length, poolArms = pool.filter((c) => c.isPitcher).length;
  // Two-way cards (lib/two-way): each also enters in the role it isn't listed in.
  {
    const forms = pool.map((c) => { const f = twoWayForm(c); return f ? { ...f, pos: f.isPitcher ? "P" : "DH" } : null; }).filter((f): f is P => f != null);
    pool.push(...forms);
    if (forms.length) console.log(`two-way: ${forms.length} card${forms.length === 1 ? "" : "s"} also in the other role — ${forms.map((f) => `${f.name} as ${f.isPitcher ? "arm" : "bat"}`).join(", ")}`);
  }
  const bats = pool.filter((c) => !c.isPitcher), poolSize = pool.length;
  console.log(`\npool: ${pool.length} eligible owned cards — ${bats.length} bats (${bats.filter((c) => c.bats === "L").length}L / ${bats.filter((c) => c.bats === "S").length}S / ${bats.filter((c) => c.bats === "R").length}R), ${pool.length - bats.length} arms`);

  // Under a variant cap each card he owns both ways is a choice of copy (lib/card-copies): the base copies join with
  // negative ids, and the search spends the cap on the variants worth most. With only the variants here, a full cap
  // shut out good base copies of cards he owns (Daily Silver Slots, 2027-01-02).
  {
    const baseCopy = (c: P): P | null => (isTwoWayForm(c.cardId) ? null : { ...c, variant: false, ratings: (byId.get(c.cardId)?.ratings ?? {}) as Record<string, number> });
    const { pool: both, added } = POOL_CSV || POOL_IDS.length ? { pool, added: [] as P[] } : withOtherCopies(pool.filter((c) => !isTwoWayForm(c.cardId)), rules, baseCopy);
    if (added.length) {
      const arms = pool.filter((c) => isTwoWayForm(c.cardId)), playerOf = new Map(both.map((c) => [c.cardId, c.player]));
      const forms = added.map((c) => { const f = twoWayForm(c); return f ? { ...f, pos: f.isPitcher ? "P" : "DH" } : null; }).filter((f): f is P => f != null);
      pool.splice(0, pool.length, ...both, ...arms.map((f) => ({ ...f, player: playerOf.get(cardIdOf(f.cardId)) ?? f.player })), ...forms);
      console.log(`copies: ${added.length} of them owned as base and variant, either one playable (at most ${VARIANT_CAP} variants)`);
    }
  }

  /* --------------------------------- the shape ----------------------------- */
  const lineupPos = DH ? [...HIT_POS, "DH"] : [...HIT_POS];
  /**
   * --bats/--sp/--rp: the staff shape the FIELD actually runs, counted off an
   * archived export of the event rather than inferred from the era table. The
   * era table is a good prior and wrong at the edges: Monday Wonky is a 1945
   * environment, which says 4 starters, but the field runs 5 SP and 4 relief
   * because half the roster is Iron and an Iron arm throws real innings while
   * an Iron bench bat never comes off the bench.
   */
  const [meta] = SERIES ? await db.select().from(seriesMeta).where(eq(seriesMeta.series, SERIES)) : [];
  const built = SERIES ? (fieldConstruction as { series: Record<string, SeriesBuild> }).series[SERIES] : undefined;
  if (built?.spWeight != null && SP_WEIGHT_FLAG == null) SP_WEIGHT = built.spWeight;
  if (built?.rpWeight != null && RP_WEIGHT_FLAG == null) RP_WEIGHT = built.rpWeight;
  if (built) console.log(`staff weights from ${SERIES}'s exports: SP ${SP_WEIGHT}, RP ${RP_WEIGHT} (a lineup slot = 1)`);
  /* The field's staff size the weights were measured at: the rotation's and the
     pen's innings are fixed, so they are split over the arms this roster carries. */
  const fieldStaff = built ? staffPerTeam(built) : null;
  FIELD_SP = SP_WEIGHT_FLAG == null && built?.spWeight != null ? fieldStaff?.sp ?? null : null;
  FIELD_RP = RP_WEIGHT_FLAG == null && built?.rpWeight != null ? fieldStaff?.rp ?? null : null;
  if (SERIES && !meta) console.log(`!! no exports on record for series ${SERIES} — shape and handedness fall back to the era table`);
  const shapeGiven = num("bats") != null || num("sp") != null || num("rp") != null;
  const shapeMeta = shapeGiven
    ? { avgBats: num("bats"), avgSp: num("sp"), avgRp: num("rp") }
    : topShape(built) ?? (meta ? { avgBats: meta.avgBats, avgSp: meta.avgSp, avgRp: meta.avgRp } : null);
  const LHP_SHARE = LHP_SHARE_FLAG ?? meta?.lhpBfShare ?? LHP_SHARE_DEFAULT;
  const LHB_SHARE = LHB_SHARE_FLAG ?? meta?.lhbPaShare ?? 0.35;
  if (LHB_SHARE_FLAG != null || LHP_SHARE_FLAG != null) console.log(`field hands set by flag: ${Math.round(LHP_SHARE * 100)}% of batters faced thrown left-handed · ${Math.round(LHB_SHARE * 100)}% of PA by left-handed bats`);
  if (meta) console.log(`field (${SERIES}, ${meta.files} exports): ${Math.round(LHP_SHARE * 100)}% of batters faced thrown left-handed · ${Math.round(LHB_SHARE * 100)}% of PA by left-handed bats · ${meta.avgBats} bats / ${meta.avgSp} SP / ${meta.avgRp} RP per team`);
  let shp = rosterShape(YEAR, lineupPos.length, rosterSize(rules) ?? SIZE, shapeMeta as any, YEAR_MIN, shapeGiven);
  if (POOL_IDS.length && !shapeGiven) {
    // A fixed pool's shape is its own: every bat it holds, the event's staff as far as its arms go.
    const ps = poolShape(shp, poolBats, poolArms, lineupPos.length);
    if (ps.bats !== shp.bats || ps.sp !== shp.sp || ps.rp !== shp.rp) {
      const left = poolArms - ps.sp - ps.rp;
      console.log(`pool shape: ${ps.bats} bats / ${ps.sp} SP / ${ps.rp} RP, ${ps.bats + ps.sp + ps.rp} players (the event's ${shp.bats} / ${shp.sp} / ${shp.rp} is not this pool's)${left > 0 ? ` · ${left} arm${left === 1 ? "" : "s"} past the staff caps stay off the board` : ""}`);
      shp = { ...shp, ...ps };
      SIZE = ps.bats + ps.sp + ps.rp;
      rules.restrictions = { ...rules.restrictions, cards: SIZE };
    }
  }
  let shape: FillShape = {
    lineupPos, bats: shp.bats,
    spKeys: Array.from({ length: shp.sp }, (_, i) => `SP${i + 1}`),
    rpKeys: ["CL", ...Array.from({ length: shp.rp - 1 }, (_, i) => `RP${i + 1}`)],
    benchKeys: Array.from({ length: shp.bats - lineupPos.length }, (_, i) => `BN${i + 1}`),
  };
  console.log(`shape: ${shp.bats} bats / ${shp.sp} SP / ${shp.rp} RP (${shp.band}) · out-of-position guard ${Math.round(MIN_DEF * 100)}% of best · glove floor ${describePosFloor(MIN_POS)} · defence priced in runs (fielding.json)`);

  let scoringRates = era.rates;
  if (FIELD) {
    const HK = ["Avoid Ks", "Eye", "Power", "Gap", "BABIP"], PK = ["Stuff", "Control", "pHR", "pBABIP"];
    const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
    const avgOf = (set: typeof pool, keys: string[]) => Object.fromEntries(keys.map((k) =>
      [k, mean(set.map((c) => c.ratings[k]).filter((v) => typeof v === "number" && v > 0))]));
    const aB = avgOf(pool.filter((c) => !c.isPitcher), HK);
    const aP = avgOf(pool.filter((c) => c.isPitcher), PK);
    const bR = hitterRates(aB, era.rates, "all"), pRt = pitcherRates(aP, era.rates, "all");
    if (bR && pRt) {
      const q = (a: number, b: number) => (b === 0 ? 1 : a / b);
      scoringRates = {
        K: era.rates.K * q(bR.K, era.rates.K) * q(pRt.K, era.rates.K),
        BB: era.rates.BB * q(bR.BB, era.rates.BB) * q(pRt.BB, era.rates.BB),
        HBP: era.rates.HBP,
        HR: era.rates.HR * q(bR.HR, era.rates.HR) * q(pRt.HR, era.rates.HR),
        B2: era.rates.B2 * q(bR.B2, era.rates.B2),
        B3: era.rates.B3 * q(bR.B3, era.rates.B3),
        BABIP: era.rates.BABIP * q(bR.BABIP, era.rates.BABIP) * q(pRt.BABIP, era.rates.BABIP),
      };
      const fl = rateLine(bp35 ? applyPark(scoringRates, bp35) : scoringRates, 0);
      const fenv = solveEnv(scoringRates, era.rg, bp35);
      console.log(`FIELD (unnormalized): K% ${(fl.kPct*100).toFixed(1)}  BB% ${(fl.bbPct*100).toFixed(1)}  HR/PA ${(fl.hrPa*100).toFixed(2)}%  OPS ${fl.ops.toFixed(3)}  bunt ${fenv.bunt_12_0>=0?"+":""}${fenv.bunt_12_0.toFixed(3)}  steal BE ${(fenv.sbbe0*100).toFixed(1)}%  preset ${fenv.preset}`);
      console.log(`  avg eligible bat: ${HK.map(k=>`${k} ${aB[k].toFixed(0)}`).join(" ")}`);
      console.log(`  avg eligible arm: ${PK.map(k=>`${k} ${aP[k].toFixed(0)}`).join(" ")}`);
    }
  }
  /** The card's record: what it did in this event and every other, against its price there (card-record.ts). */
  let observed: ReturnType<typeof eventRecord> | undefined;
  if (OBS_ON) {
    observed = eventRecord(pool.filter((c) => c.cardId > 0).map((c) => c.cardId), { series: SERIES, year: ERA_YEAR, exclude: OBS_EXCLUDE });
    const n = [...observed.values()].map((x) => x.faced).sort((x, y) => x - y);
    console.log(`record: ${n.length} of ${poolSize} pool cards have play on file (median ${n.length ? n[n.length >> 1] : 0} PA/BF, ${[...observed.values()].filter((x) => x.own > 0).length} of them in this event); K = ${OBS_K_LABEL}${OBS_EXCLUDE.length ? `; left out: ${OBS_EXCLUDE.join(", ")}` : ""}`);
    // One record a card, whichever copy plays (observedShift: a variant keeps its boost over the base).
    for (const c of pool) { const rec = c.cardId < 0 ? observed.get(otherCopyId(c.cardId)) : undefined; if (rec) observed.set(c.cardId, rec); }
  }
  const fits = envFitMaps(pool, { era: scoringRates, park: pr, minPosRating: MIN_POS, roleTrust: ROLE_TRUST, observed, observedK: OBS_K, leagueLhbShare: LHB_SHARE, eraYear: ERA_YEAR, tournamentTerms: true, capped: CAP != null, ...(PITCH_LHB != null ? { pitchLhbShare: PITCH_LHB } : {}) });
  /*
   * The field's average card (L.J. 10-31: "is it avg card in env as in cards others play?").
   * The runs columns are against the era's league-average line; this is the usage-weighted
   * average of the cards actually played in this series (observed_card_stats), scored the same
   * way, so each row can also say how far it is over what he will face. Display only.
   */
  let fieldAvg: { batR: number; batL: number; arm: number; n: number } | null = null;
  if (SERIES) {
    const res: any = await db.execute(sql`
      select o.card_id, o.is_variant, o.is_pitcher, o.pa, o.ip, o.ratings vr, c.ratings, c.bats, c.throws, c.pitcher_role, c.position
      from observed_card_stats o join cards c on c.card_id = o.card_id
      where o.series = ${SERIES} and (o.pa > 0 or o.ip > 0)`);
    const rows: any[] = Array.isArray(res) ? res : res.rows ?? [];
    if (rows.length) {
      const fp = rows.filter((r: any) => r.ratings).map((r: any) => ({
        cardId: r.is_variant ? -Number(r.card_id) : Number(r.card_id), isPitcher: !!r.is_pitcher, bats: r.bats, throws: r.throws,
        role: r.is_pitcher ? r.pitcher_role : r.position,
        ratings: r.is_variant ? formRatings(r.ratings, r.vr, r.position) : r.ratings,
      }));
      const ff = envFitMaps(fp as any, { era: scoringRates, park: pr, roleTrust: ROLE_TRUST, leagueLhbShare: LHB_SHARE, eraYear: ERA_YEAR, tournamentTerms: true, capped: CAP != null, ...(PITCH_LHB != null ? { pitchLhbShare: PITCH_LHB } : {}) });
      let bw = 0, br = 0, bl = 0, aw = 0, av = 0;
      for (const r of rows) {
        const id = r.is_variant ? -Number(r.card_id) : Number(r.card_id);
        if (r.is_pitcher) { const w = Number(r.ip) * 4.3, v = ff.runsR.get(id); if (v != null && w > 0) { aw += w; av += w * v; } }
        else { const w = Number(r.pa), vr = ff.runsR.get(id), vl = ff.runsL.get(id); if (vr != null && vl != null && w > 0) { bw += w; br += w * vr; bl += w * vl; } }
      }
      if (bw > 0 && aw > 0) {
        fieldAvg = { batR: br / bw, batL: bl / bw, arm: av / aw, n: rows.length };
        console.log(`field's average card here (${rows.length} cards played in ${SERIES}, weighted by PA/BF): bat ${fieldAvg.batR >= 0 ? "+" : ""}${fieldAvg.batR.toFixed(1)} vs RHP / ${fieldAvg.batL >= 0 ? "+" : ""}${fieldAvg.batL.toFixed(1)} vs LHP, arm ${fieldAvg.arm >= 0 ? "+" : ""}${fieldAvg.arm.toFixed(1)} — "fld" on each row is runs over that`);
      }
    }
  }
  GLOVE = NO_GLOVE_SCALE ? 1 : gloveScale(scoringRates);
  console.log(`gloves ×${GLOVE.toFixed(2)}: balls in play in this environment against the fit's archive (fielding.ts gloveScale)${NO_GLOVE_SCALE ? " — off (--no-glove-scale)" : ""}`);
  // Team weights (calibration.ts TEAM_WEIGHTS): a glove run and a pitching run against a bat run, by era.
  if (!argv.includes("--no-team-weights")) {
    const tw = teamWeights(YEAR ?? 2010, { rationed: rationedEvent({ teamCap: CAP, slots: SLOTS }) });
    GLOVE *= tw.def; SP_WEIGHT *= tw.sp; RP_WEIGHT *= tw.rp; FRAMING = tw.frm;
    console.log(`team weights (${YEAR ?? 2010} band): gloves ×${tw.def}, framing ×${tw.frm}, starters ×${tw.sp}, pen ×${tw.rp} against a bat run → glove ×${GLOVE.toFixed(2)}, SP ${SP_WEIGHT.toFixed(2)}, RP ${RP_WEIGHT.toFixed(2)} (--no-team-weights to turn off)`);
  }
  if (FIELD_SP != null || FIELD_RP != null) {
    const sp = shape.spKeys.length, rp = shape.rpKeys.length;
    console.log(`staff innings split over the arms carried: the field runs ${FIELD_SP?.toFixed(1) ?? "?"} SP / ${FIELD_RP?.toFixed(1) ?? "?"} RP → per SP ×${FIELD_SP ? (FIELD_SP / sp).toFixed(2) : "1"} (${sp} carried), per RP ×${FIELD_RP ? (FIELD_RP / rp).toFixed(2) : "1"} (${rp} carried)`);
  }
  if (SHOW.length) {
    console.log("--- shown ---   (runs/700 PA or BF in this event; pitchers: one number)");
    for (const c of pool.filter((x) => SHOW.some((n) => x.name.toLowerCase().includes(n))).sort((a, b) => (fits.runsR.get(b.cardId) ?? 0) - (fits.runsR.get(a.cardId) ?? 0))) {
      const r = fits.runsR.get(c.cardId), l = fits.runsL.get(c.cardId);
      const ob = observed?.get(c.cardId);
      const obTxt = ob ? `   own-series play: ${Math.round(ob.n)} ${c.isPitcher ? "BF" : "PA"}, observed ${ob.runs.toFixed(1)}` : "";
      console.log(`  ${c.name.padEnd(22)} ${String(c.val).padStart(3)} ${c.isPitcher ? "P" : "B"} ${c.bats ?? "-"}  ${c.isPitcher ? (r ?? 0).toFixed(1) : `vR ${(r ?? 0).toFixed(1)}  vL ${(l ?? 0).toFixed(1)}`}${obTxt}`);
    }
  }
  console.log(`\n+10 rating, runs/700 PA — LHB: ${marginalRatings(fits.envLeft, "hit").map((v) => `${v.rating} ${f1(v.runs)}`).join("  ")}`);
  console.log(`                          RHB: ${marginalRatings(fits.envRight, "hit").map((v) => `${v.rating} ${f1(v.runs)}`).join("  ")}`);
  console.log(`                         arms: ${marginalRatings(fits.envPitch, "pit").map((v) => `${v.rating} ${f1(v.runs)}`).join("  ")}`);

  /* ---------------------------------- the fill ----------------------------- */
  /**
   * `fillRoster` searches λ for the SMALLEST penalty that still completes the
   * roster — it stops at legal, not at best. With --optimize we sweep λ, keep
   * every complete legal roster, and score each on expected runs: hitters at
   * 70% vs RHP / 30% vs LHP, starters full, relievers half (fewer innings).
   * Bench bats are counted at a tenth — they are insurance, not production.
   */
  const mustIds = new Set(
    // "#84648" pins a card id, for a name that matches more than one owned card (a Live base and an FLF variant).
    MUST.map((n) => pool.find((c) => (/^#\d+$/.test(n) ? c.cardId === Number(n.slice(1)) : c.name.toLowerCase() === n.toLowerCase()))?.cardId)
      .filter((x): x is number => x != null),
  );
  if (MUST.length) console.log(`must carry: ${MUST.join(", ")} -> ${mustIds.size} matched`);

  /**
   * Defence in runs, per 700 PA, from the card's rating at the slot's position
   * (fielding.ts: measured on the archive, ≈0.155 runs per point at 2B, 0.138
   * at SS, 0.133 at 3B, 0.125 at 1B, 0.086 RF, 0.079 LF, 0.057 CF, 0.032 C).
   * Until 2026-09-16 the optimiser priced gloves at zero and gated them only
   * by the floor, so a +9 bat beat a +38 glove at second every time.
   */
  const objectiveOpts = {
    challengerV4: V4, format: val("format"),
    eraYear: ERA_YEAR, shape, runsR: fits.runsR, runsL: fits.runsL, lhpShare: LHP_SHARE, rpWeight: RP_WEIGHT, benchWeight: BENCH_WEIGHT, spWeight: SP_WEIGHT, fieldSp: FIELD_SP, fieldRp: FIELD_RP, gloveScale: GLOVE, framingWeight: FRAMING, mustIds, staminaTerm: PEN_STAMINA, penLeverage: PEN_LEVERAGE,
    catcherRest: C_REST, posFloor: MIN_POS,
  };
  const eventObj = rosterObjective(pool, objectiveOpts);
  let { objective, rank, defAt, slotValue } = eventObj;
  /**
   * The objective for a board's own shape (roster-fill boardShape). A seeded dual pick holds a bench key the
   * event's shape lacks (BN7: the spot his second role frees); on its own shape that slot is priced and
   * climbed like any bench slot, and printed, so the card in it reaches the load file.
   */
  const baseShape = shape, baseObj = eventObj;
  const objFor = (sh: FillShape): typeof baseObj => (sh === baseShape ? baseObj : rosterObjective(pool, { ...objectiveOpts, shape: sh }));
  /** A reliever's runs as the pen slots price them (without the staff-stamina term unless --pen-stamina): orders the pen. */
  const poolByIdAll = new Map(pool.map((c) => [c.cardId, c]));
  const penValueOf = (id: number) => (fits.runsR.get(id) ?? -Infinity) - (PEN_STAMINA ? staffStaminaRuns(poolByIdAll.get(id)) : 0);
  void defAt;

  /** The copy a seed line names: "(VAR)" is the variant, no mark the base, where the pool holds both (lib/card-copies). */
  const copyOnLine = (id: number, line: string, held: ReadonlyMap<number, P>): number => (held.get(id)?.variant && !/\(VAR\)/.test(line) && held.has(otherCopyId(id)) ? otherCopyId(id) : id);

  /**
   * The --seed roster exactly as he saved it: its own slots on its own staff shape. A roster saved with a
   * seven-man pen and rebuilt on six used to be refilled first (seedStart) and that refill's score read as
   * his: Saturday Negro Leagues Slots showed 264.5 where the saved roster scores 331.0, so its rebuild
   * claimed +89 for +22 (12-31). Null when a card has left the pool or a slot can't be read.
   */
  function savedBoard(path: string): { slots: Record<string, number>; shape: FillShape } | null {
    const byIdSaved = new Map(pool.map((c) => [c.cardId, c]));
    const slots: Record<string, number> = {};
    for (const l of readFileSync(path, "utf8").split("\n")) {
      const m = /^(\S+)\s.*#(\d+)\s*$/.exec(l.trim());
      if (!m || m[1]!.startsWith("#")) continue;
      const id = copyOnLine(formIdForSlot(Number(m[2]), m[1]!, (x) => byIdSaved.get(x)), l, byIdSaved);
      if (!byIdSaved.has(id)) return null;
      slots[m[1]!] = id;
    }
    const keys = (re: RegExp) => Object.keys(slots).filter((k) => re.test(k)).sort((a, b) => (a === "CL" ? -1 : b === "CL" ? 1 : Number(/\d+/.exec(a)?.[0]) - Number(/\d+/.exec(b)?.[0])));
    const benchKeys = keys(/^BN\d+$/);
    const own: FillShape = { ...shape, spKeys: keys(/^SP\d+$/), rpKeys: keys(/^(RP\d+|CL)$/), benchKeys, bats: shape.lineupPos.length + benchKeys.length };
    return isComplete(slots, own) && Object.keys(slots).length === shapeKeys(own).length ? { slots, shape: own } : null;
  }

  /**
   * The --seed roster as a hill-climb start: its own slots when every card is
   * still in the pool and every slot of this shape is filled, else a fill that
   * must carry the seed's surviving cards (the climb then sorts out where they
   * go). Null, with the reason printed, when neither gives a complete board.
   */
  function seedStart(path: string): Record<string, number> | null {
    const lines = readFileSync(path, "utf8").split("\n").map((l) => /^(\S+)\s.*#(\d+)\s*$/.exec(l.trim())).filter((m): m is RegExpExecArray => m != null && !m[1]!.startsWith("#"));
    const byIdSeed = new Map(pool.map((c) => [c.cardId, c]));
    // A saved slot holds the card id; a two-way card's arm (or bat) slot means its other form.
    for (const m of lines) m[2] = String(copyOnLine(formIdForSlot(Number(m[2]), m[1]!, (id) => byIdSeed.get(id)), m[0], byIdSeed));
    const kept = lines.filter((m) => byIdSeed.has(Number(m[2])));
    const gone = lines.length - kept.length;
    // A Live card's ratings move: a seed slot the card can no longer play
    // (Tatis Jr. lost 3B in the 10-14 update) would start the climb from an
    // illegal board it cannot leave. Refill around it instead, keeping the card.
    // The same for a slot under the position floor (--min-pos) when some card in
    // the pool clears it (10-26: seeded climbs kept SS 81 / 2B 79 / CF 64 under
    // L.J.'s 85 / 85 / 90, since the climb only checks the floor on cards moving
    // in). Where no card clears it (no SS 85 among Live Iron cards), the seed's
    // best available stays.
    const floorMet = new Map<string, boolean>();
    const clears = (pos: string) => {
      if (!floorMet.has(pos)) floorMet.set(pos, pool.some((c) => !c.isPitcher && (c.ratings[`Pos Rating ${pos}`] ?? 0) >= Math.max(1, posFloorAt(MIN_POS, pos))));
      return floorMet.get(pos)!;
    };
    const underFloor = kept.filter((m) => {
      const pos = m[1]!.includes(":") ? m[1]!.split(":")[1] : m[1]!;
      if (!HIT_POS.includes(pos as (typeof HIT_POS)[number])) return false;
      const r = byIdSeed.get(Number(m[2]))?.ratings[`Pos Rating ${pos}`] ?? 0;
      return r > 0 && r < posFloorAt(MIN_POS, pos) && clears(pos);
    }).length;
    const misplaced = kept.filter((m) => {
      const pos = m[1]!.includes(":") ? m[1]!.split(":")[1] : m[1]!;
      return HIT_POS.includes(pos as (typeof HIT_POS)[number]) && (byIdSeed.get(Number(m[2]))?.ratings[`Pos Rating ${pos}`] ?? 0) <= 0;
    }).length + underFloor;
    const direct = Object.fromEntries(kept.map((m) => [m[1]!, Number(m[2])]));
    // Keys the event's shape lacks. A saved dual pick has one bench key more per two-way card in both roles
    // (his second role frees a roster spot; the dual phase added BN7): the board climbs on its own shape
    // (boardShape). Any other (a fifth starter on a four-man shape, a pen of eight) is a different shape: refill.
    const own = new Set(shapeKeys(shape));
    const extra = Object.keys(direct).filter((k) => !own.has(k));
    const dualBench = extra.length > 0 && extra.every((k) => /^BN\d+$/.test(k)) && extra.length === bothRoles(direct).length;
    const offShape = dualBench ? 0 : extra.length;
    if (!gone && !misplaced && !offShape && isComplete(direct, shape)) {
      console.log(`seed: ${path.split("/").pop()} as is (${playersOn(direct)} players${dualBench ? `; ${extra.join(", ")} for the spot ${bothRoles(direct).map((u) => byIdSeed.get(u)?.name ?? u).join(", ")} frees in both roles` : ""})`);
      return direct;
    }
    if (offShape) console.log(`seed: ${offShape} slot${offShape === 1 ? "" : "s"} this event's shape lacks (${extra.join(", ")}); refilling`);
    if (misplaced) console.log(`seed: ${misplaced} slot${misplaced === 1 ? "" : "s"} held by a card that can no longer play there or sits under the position floor (${underFloor} under the floor); refilling`);
    const must = new Set(kept.map((m) => Number(m[2])));
    for (const lam of [0, 0.5, 1, 2, 4, 8]) {
      const r = fillOnce(pool, rules, shape, fits, lam, must);
      if (isComplete(r, shape)) {
        console.log(`seed: ${path.split("/").pop()} refilled at λ ${lam} (${gone} card${gone === 1 ? "" : "s"} no longer in the pool; shape ${isComplete(direct, shape) ? "matches" : "differs"})`);
        return r;
      }
    }
    if (!gone && !offShape && isComplete(direct, shape)) {
      console.log(`seed: ${path.split("/").pop()} could not be refilled around its under-floor slots; kept as is`);
      return direct;
    }
    console.log(`!! seed: ${path.split("/").pop()} could not be completed for this shape; λ starts only`);
    return null;
  }

  /** The cap ledger (lib/cap-ledger, L.J. 10-31): what each card's cap buys over a floor card. Prints nothing outside a cap event. */
  const printCapLedger = (slots: Record<string, number>) => {
    const lg = capLedger({ slots, pool, rules, objective, posFloor: MIN_POS, minCatchers: MIN_CATCHERS });
    if (lg) {
      const f1 = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}`;
      const short = (k: string[]) => [...new Set(k.map((x) => x.replace(/^[RL]:/, "")))].join("/");
      const paid = lg.rows.filter((r) => r.above > 0);
      console.log(`\n--- cap ledger --- (floor value ${lg.floorValue}; runs = what he adds over the best unrostered floor card in his slots)`);
      console.log(`  ${"slot".padEnd(9)} ${"card".padEnd(24)} ${"val".padStart(3)} ${"+cap".padStart(4)} ${"runs".padStart(6)} ${"/pt".padStart(5)}  floor sub / why`);
      for (const r of paid) {
        const flag = isLeak(r, lg.avgPerPoint) ? "  ◂ LEAK" : "";
        console.log(`  ${short(r.slots).padEnd(9)} ${r.name.slice(0, 24).padEnd(24)} ${String(r.val).padStart(3)} ${String(r.above).padStart(4)} ${(r.runs == null ? "-" : f1(r.runs)).padStart(6)} ${(r.perPoint == null ? "-" : r.perPoint.toFixed(2)).padStart(5)}  ${r.sub ?? "no floor card fits"}${r.why.length ? ` · ${r.why.join(", ")}` : ""}${flag}`);
      }
      const atFloor = lg.rows.length - paid.length;
      const pts = paid.reduce((n, r) => n + r.above, 0);
      console.log(`  ${pts} cap points above the floor on ${paid.length} cards (${atFloor} at the floor) · ${lg.avgPerPoint == null ? "-" : lg.avgPerPoint.toFixed(2)} runs per point on average`);
      const leaks = paid.filter((r) => isLeak(r, lg.avgPerPoint));
      if (leaks.length) console.log(`  leaks (under half the average, no rule behind them): ${leaks.map((r) => `${r.name} ${r.above} pts`).join(", ")}`);
    }  };

  /*
   * --score <load file>: score this roster on the objective, slot by slot, and stop — no fill,
   * no climb. The check that the optimiser is searching well (L.J. 10-27, Dregs: "make sure this
   * optimizer is actually working"): a hand-built roster that scores above its best means the
   * search is stuck; one that scores below it means the objective prefers its pick.
   */
  if (SCORE) {
    const given = seedStart(SCORE);
    if (!given) process.exit(1);
    // Scored on its own shape: a dual pick's BN7 counts as a bench slot.
    shape = boardShape(shape, given);
    ({ objective, rank, defAt, slotValue } = objFor(shape));
    // The staff as it would be set (orderStaff, as every build prints it): CL the best reliever, SP1 the best starter.
    const s = V4 ? given : orderStaff(given, (id) => fits.runsR.get(id) ?? -Infinity, penValueOf);
    if (Object.keys(s).some((k) => s[k] !== given[k])) console.log("staff ordered best first (SP1, CL) before scoring");
    if (!PEN_LEVERAGE) console.log("pen weighed by batters faced only (--no-leverage)");
    if (!PEN_STAMINA) console.log("pen arms keep the staff-stamina term (--pen-stamina)");
    const nameOf = (id: number) => pool.find((c) => c.cardId === id)?.name ?? String(id);
    const valOf = (id: number) => pool.find((c) => c.cardId === id)?.val ?? 0;
    for (const [k, id] of Object.entries(s)) console.log(`  ${k.padEnd(6)} ${nameOf(id).padEnd(26)} ${String(valOf(id)).padStart(3)}  ${slotValue(k, id).toFixed(2)}`);
    const value = [...new Set(Object.values(s))].reduce((a, id) => a + valOf(id), 0);
    console.log(`score: ${objective(s).toFixed(1)} weighted runs · value ${value} of ${CAP ?? "-"}`);
    printCapLedger(s);
    process.exit(0);
  }

  let { slots, lambda } = fillRoster(pool, rules, shape, fits);
  const greedyScore = objective(slots);
  if (OPTIMIZE) {
    /** Distinct complete rosters across the λ range, as hill-climb starts. */
    const starts = new Map<string, { slots: Record<string, number>; lambda: number }>();
    // --starts N: how finely to sample λ (default 64 steps over 0..8). Fewer
    // starts is the lever when a run has to fit a time budget.
    const N_STARTS = num("starts", 64)!;
    const addLambdaStarts = () => { for (let i = 0; i <= N_STARTS; i++) {
      const lam = N_STARTS > 0 ? (i / N_STARTS) * 8 : 0;
      const r = fillOnce(pool, rules, shape, fits, lam);
      if (!isComplete(r, shape)) continue;
      starts.set([...new Set(Object.values(r))].sort((a, b) => a - b).join(","), { slots: r, lambda: lam });
    } };
    if (SEARCH !== "exact") addLambdaStarts();
    if (SEED) {
      const seed = seedStart(SEED);
      if (seed) {
        starts.set("seed", { slots: seed, lambda: SEED_LAMBDA });
      }
    }

    /*
     * The greedy fill climbs as a start like the rest, and the best board is chosen on the climb's
     * own score: the objective less BACKUP_PENALTY for each missing backup and long man. Until
     * 2026-11-18 `best` began as the greedy fill's raw objective, with no penalty, against climbs
     * scored with it; when no board can cover every backup (PTMS 3 PD 1, L.J.'s drafted 26: nobody
     * backs up 2B) every climb carried at least 25 and the greedy fill won untouched, "0 moves",
     * 4.5 runs below the best arrangement and missing two more backups than it.
     */
    starts.set("greedy", { slots, lambda });
    // -Infinity until a climb lands: every climbed board is scored the same way, the greedy fill's among them.
    let best = { slots, score: -Infinity, from: lambda, moves: 0, shape, obj: baseObj };
    let greedyClimbScore: number | null = null;
    let seedScore: number | null = null;
    const climbOpts = {
      objective, slotValue, minDefShare: MIN_DEF, posFloor: MIN_POS, pairMoves: { aTop: 10, bCheapest: 12, rank }, maxPasses: 80,
      shifts: fits.shifts, candidateLimit: CANDIDATE_LIMIT ?? undefined, minCatchers: MIN_CATCHERS, minShortstops: MIN_SS, minLongMen: MIN_LONG, backups: BACKUPS,
      // A fixed pool (--pool-ids: a drafted 26) leaves only the arrangement open: solve it exactly.
      exactBoards: POOL_IDS.length > 0,
    };
    /** The climb's options on a board's own objective (objFor). */
    const climbOptsFor = (ob: typeof baseObj) => ({ ...climbOpts, objective: ob.objective, slotValue: ob.slotValue, pairMoves: { ...climbOpts.pairMoves, rank: ob.rank } });
    const fromLabel = (l: number) => (l === SEED_LAMBDA ? "seed" : l === EXACT_LAMBDA ? "exact" : `λ ${l.toFixed(2)}`);
    const climbed: (typeof best)[] = [];
    // The exact search (roster-exact.ts): the best board there is, and the bound that says so. --search climb is
    // the old search from many starts; --search both runs the two. No answer (no legal board as written) falls back to the climb.
    let exact: ExactResult | null = null;
    const exactOpts = {
      minDefShare: MIN_DEF, posFloor: MIN_POS, minCatchers: MIN_CATCHERS, minShortstops: MIN_SS, minLongMen: MIN_LONG, backups: BACKUPS, keep: mustIds,
      starterStamina: starterStaminaFloor(YEAR) - STAMINA_SLACK, gap: num("exact-gap", 0.2)!, timeLimit: num("exact-seconds", 120)!, log: (s: string) => console.log(s),
    };
    if (SEARCH !== "climb" && !COMPARE_ONLY && !POOL_IDS.length) {
      exact = solveRoster(await highs(), pool, rules, shape, baseObj, exactOpts);
      if (exact) {
        console.log(`exact: ${exact.score.toFixed(1)} runs, ${exact.proven ? "the best roster there is for these prices and rules" : "the best found, not proven to be the best there is"} (${exact.solves} solves, ${(exact.ms / 1000).toFixed(0)} s)`);
        best = { slots: exact.slots, score: exact.score, from: EXACT_LAMBDA, moves: 0, shape, obj: baseObj };
      } else { console.log("exact: no answer; climbing instead"); if (SEARCH === "exact") addLambdaStarts(); }
    } else if (SEARCH === "exact") addLambdaStarts();
    for (const [key, st] of COMPARE_ONLY || (exact && SEARCH === "exact") ? [] : starts) {
      // Each board climbs on its own shape: a seeded dual pick keeps its BN7 as a bench slot the climb can fill
      // and the printout shows (on the event's shape he sat there unpriced and unprinted, 11-14).
      const sh = boardShape(shape, st.slots), ob = objFor(sh);
      const r = optimizeRoster(st.slots, pool, rules, sh, climbOptsFor(ob));
      if (key === "greedy") greedyClimbScore = r.startLegal ? r.startScore : -Infinity;
      if (st.lambda === SEED_LAMBDA) seedScore = r.score;
      // A seed with a two-way card in both roles and no bench key for the spot he frees (a dual pick saved
      // before the dual phase added one) climbs on a board that counts him once: one player short of SIZE,
      // which the validator refuses (Early Years Cap, 11-02). The dual phase below handles him.
      const units = playersOn(r.slots);
      if (units !== SIZE) { console.log(`${fromLabel(st.lambda)}: board holds ${units} players, not ${SIZE}: skipped`); continue; }
      climbed.push({ slots: r.slots, score: r.score, from: st.lambda, moves: r.moves, shape: sh, obj: ob });
      if (r.score > best.score) best = { slots: r.slots, score: r.score, from: st.lambda, moves: r.moves, shape: sh, obj: ob };
    }
    // Nothing climbed (--compare-only): the greedy fill stands, at its climb score when there is one.
    if (!Number.isFinite(best.score)) best = { ...best, score: greedyClimbScore ?? greedyScore };
    /*
     * The staff polish (roster-optimize staffTier, 2026-11-07): the best few distinct boards climb on with the
     * staff re-solved around a new arm (who starts, who relieves, who closes) and the cross-role moves that opens.
     * Saturday Bronze Cap: every start stopped at or below 110.8 with Satchel Paige closing; Livan Hernandez in
     * for him, starting, with Tin Can Kincannon to the pen and Todd Jones closing, is 114.3. Only the best few
     * boards: polishing every start found the same best board for 36% more CPU. --staff-polish N (default 3, 0 off).
     */
    const POLISH_N = num("staff-polish", 3)!;
    const seenBoards = new Set<string>();
    const toPolish = [...climbed].sort((a, b) => b.score - a.score).filter((b) => {
      const k = [...new Set(Object.values(b.slots))].sort((x, y) => x - y).join(",");
      return seenBoards.has(k) ? false : (seenBoards.add(k), true);
    }).slice(0, POLISH_N);
    const polished: string[] = [];
    for (const b of toPolish) {
      // The same moves as the climb that stopped here (a pruned pool re-prunes around the board: not then).
      // The cap tier rides with it (roster-optimize capTier, 2026-11-12): under a cap, one upgrade paid for by two cheaper cards.
      const r = optimizeRoster(b.slots, pool, rules, b.shape, { ...climbOptsFor(b.obj), staffTier: true, capTier: true, atOptimum: CANDIDATE_LIMIT == null });
      if (playersOn(r.slots) !== SIZE) continue;
      polished.push(`${fromLabel(b.from)} ${b.score.toFixed(1)}${r.score > b.score + 1e-9 ? ` -> ${r.score.toFixed(1)} (${r.moves} move${r.moves === 1 ? "" : "s"})` : " (no change)"}`);
      if (r.score > best.score + 1e-9) best = { slots: r.slots, score: r.score, from: b.from, moves: b.moves + r.moves, shape: b.shape, obj: b.obj };
    }
    // The last bench seats are ties: settle them on who would do most as a starter (roster-optimize benchTidy).
    if (!flag("no-bench-tidy") && POOL_IDS.length === 0 && !COMPARE_ONLY) {
      const r = optimizeRoster(best.slots, pool, rules, best.shape, { ...climbOptsFor(best.obj), maxPasses: 0, benchTidy: BENCH_TIDY });
      if (r.legal && r.moves && playersOn(r.slots) === SIZE) {
        const was = new Set(Object.values(best.slots)), now = new Set(Object.values(r.slots)), nm = (id: number) => pool.find((c) => c.cardId === id)?.name ?? `#${id}`;
        console.log(`bench tidy: ${[...now].filter((i) => !was.has(i)).map(nm).join(", ")} for ${[...was].filter((i) => !now.has(i)).map(nm).join(", ")}, ${best.score.toFixed(1)} -> ${r.score.toFixed(1)} runs`);
        best = { ...best, slots: r.slots, score: r.score, moves: best.moves + r.moves };
      }
    }
    // Variants the cap still has room for go to the men already on the board.
    if (rationsVariants(rules) && !COMPARE_ONLY) {
      const s2 = spendVariants(best.slots, pool, rules, best.obj.objective);
      if (s2 !== best.slots) best = { ...best, slots: s2, score: best.score + best.obj.objective(s2) - best.obj.objective(best.slots) };
    }
    if (polished.length) console.log(`staff polish, best ${polished.length} boards: ${polished.join("; ")}`);
    let deepBoard: Record<string, number> | null = null;
    if (COMPARE_SEARCH) {
      /* /build's own search (roster-search: Optimise = quick, Search longer = deep) on these same
         inputs, from the greedy fill as "your board", scored on the same objective. */
      for (const mode of ["quick", "deep"] as const) {
        const t0 = Date.now();
        let done: SearchBest | null = null;
        runSearch({ challengerV4: V4, format: val("format"), shifts: [...(fits.shifts ?? [])], mode, board: slots, pool, rules, shape, fits: toPlainFits(fits), runsR: [...fits.runsR], runsL: [...fits.runsL],
          lhpShare: LHP_SHARE, spWeight: SP_WEIGHT, rpWeight: RP_WEIGHT, fieldSp: FIELD_SP, fieldRp: FIELD_RP, gloveScale: GLOVE, framingWeight: FRAMING, staminaTerm: PEN_STAMINA, penLeverage: PEN_LEVERAGE, locks: [], minCatchers: MIN_CATCHERS, minShortstops: MIN_SS, minLongMen: MIN_LONG, backups: BACKUPS },
          (m) => { if (m.type === "done") done = m.best; }, () => Date.now());
        const b = done as SearchBest | null;
        if (mode === "deep" && b) deepBoard = b.slots;
        console.log(`compare-search: /build ${mode === "quick" ? "Optimise" : "Search longer"} ${b ? objective(b.slots).toFixed(1) : "none"} runs (from ${b?.from ?? "-"}) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
    }
    if (!exact || SEARCH !== "exact") console.log(`\noptimiser: ${starts.size} ${starts.has("seed") ? "starts (λ + seed)" : "λ starts"} hill-climbed; best ${best.score.toFixed(1)} runs vs ${(greedyClimbScore ?? greedyScore).toFixed(1)} greedy (+${(best.score - (greedyClimbScore ?? greedyScore)).toFixed(1)}; both less ${BACKUP_PENALTY} a missing backup or long man), ${best.moves} moves from ${best.from === SEED_LAMBDA ? "the seed" : `λ ${best.from.toFixed(2)}`}${seedScore != null && best.from !== SEED_LAMBDA ? ` (the seed's climb: ${seedScore.toFixed(1)})` : ""}`);
    slots = best.slots; lambda = best.from;
    // The board's own shape and objective from here on: the dual phase, the stamina repair and the printout.
    shape = best.shape; ({ objective, rank, defAt, slotValue } = best.obj);
    /*
     * The dual phase (L.J. 2026-10-31: Ed Rile, "crushing bat at 1B and full on SP"; 35 of the
     * 36 PTCS 7 Championship Open teams carrying him used him both ways). A two-way card in both
     * roles is one roster spot (two-way unitOf), which frees a spot the shape has no slot for.
     * Add one bench slot, seed a board with each of the best two-way cards in both roles (his arm
     * in the rotation's weakest slot, his bat on the roster), climb, and keep the best board when
     * it beats the one above. --no-dual skips it; --dual-try N sets how many cards (default 4).
     */
    if (!flag("no-dual") && !COMPARE_ONLY) {
      const ids = new Set(pool.map((c) => c.cardId));
      const byIdD = new Map(pool.map((c) => [c.cardId, c]));
      const bats = pool.filter((c) => !c.isPitcher && ids.has(otherFormId(c.cardId)) && byIdD.get(otherFormId(c.cardId))?.isPitcher
        && (c.variant ? c.variantOwned : c.baseOwned) && !cardEligibility(c, rules).errors.length);
      if (bats.length && shape.spKeys.length) {
        // The freed spot's key comes after every bench key the board holds. `shape` is the board's own
        // (boardShape), so a board that already carries a two-way card in both roles (a seeded dual pick's
        // BN7) gets BN8. Counting from the event's six bench keys gave BN7 again: the try overwrote the card
        // there and came back a player short (11-14, Saturday Negro Leagues Slots: "holds 25 players" three times).
        const nk = nextBenchKey(shape, slots);
        const dshape: FillShape = { ...shape, bats: shape.bats + 1, benchKeys: [...shape.benchKeys, nk] };
        const dobj = rosterObjective(pool, { ...objectiveOpts, shape: dshape });
        const worth = (bat: number) => SP_WEIGHT * (fits.runsR.get(otherFormId(bat)) ?? -99) + Math.max(0, fits.runsR.get(bat) ?? 0);
        const tryN = num("dual-try", 4)!;
        const cands = [...bats].sort((a, b) => worth(b.cardId) - worth(a.cardId)).slice(0, tryN);
        const unitVal = (sl: Record<string, number>) => {
          const seen = new Map<number, number>();
          for (const id of Object.values(sl)) seen.set(unitOf(id), byIdD.get(id)?.val ?? 0);
          return seen;
        };
        const fitsRules = (sl: Record<string, number>) => {
          const u = unitVal(sl);
          if (CAP != null && [...u.values()].reduce((a, b) => a + b, 0) > CAP) return false;
          if (SLOTS) {
            const tiers: Record<string, number> = {};
            for (const v of u.values()) { const t = tierCode(v); tiers[t] = (tiers[t] ?? 0) + 1; }
            if (slotCapacityIssues(tiers, SLOTS).length) return false;
          }
          return true;
        };
        let dbest: { slots: Record<string, number>; score: number; who: string } | null = null;
        const dtake = new Map<number, { slots: Record<string, number>; score: number; who: string }>();
        if (exact) for (const c of cands) {
          const r = solveRoster(await highs(), pool, rules, dshape, dobj, { ...exactOpts, dual: c.cardId, beat: Math.max(best.score, dbest?.score ?? -Infinity) });
          console.log(`dual: ${c.name} in both roles${r ? `, ${r.score.toFixed(1)} runs${r.proven ? "" : " (not proven)"}` : ": nothing that beats the board above"}`);
          if (!r || playersOn(r.slots) !== SIZE) continue;
          const got = { slots: r.slots, score: r.score, who: c.name };
          if (!dbest || r.score > dbest.score) dbest = got;
          dtake.set(c.cardId, got);
        }
        for (const c of exact ? [] : cands) {
          const bat = c.cardId, arm = otherFormId(bat);
          const seed: Record<string, number> = { ...slots };
          const on = new Set(Object.values(seed));
          // In both roles on the board above already (a seeded dual pick): that board is this try, climbed.
          if (on.has(arm) && on.has(bat)) { console.log(`dual: ${c.name} is in both roles on the board above already`); continue; }
          if (!on.has(arm)) {
            // The weakest rotation slot whose card leaves the board with it: another two-way card's arm keeps
            // his roster spot through his bat, so taking it would leave the board a player over.
            const open = shape.spKeys.filter((x) => seed[x] != null && !on.has(otherFormId(seed[x]!)));
            if (!open.length) continue;
            const k = open.reduce((w, x) => (dobj.slotValue(x, seed[x]!) < dobj.slotValue(w, seed[w]!) ? x : w));
            seed[k] = arm;
          }
          if (!on.has(bat)) seed[nk] = bat;
          else {
            // His bat is already on the roster: the freed spot takes the best unrostered bat that fits the rules.
            const units = new Set(Object.values(seed).map(cardIdOf));
            const fill = pool.filter((h) => !h.isPitcher && !units.has(cardIdOf(h.cardId)) && (h.variant ? h.variantOwned : h.baseOwned) && !cardEligibility(h, rules).errors.length)
              .sort((a, b) => dobj.slotValue(nk, b.cardId) - dobj.slotValue(nk, a.cardId) || (a.val ?? 0) - (b.val ?? 0));
            const h = fill.find((x) => fitsRules({ ...seed, [nk]: x.cardId }));
            if (!h) continue;
            seed[nk] = h.cardId;
          }
          // Over a tier's slots (L.J. 2026-11-14: Ed Rile's 102 where A-Rod holds Silver & Friends' one Perfect
          // slot came back "no legal board", so the two-way card was never priced there): free the tier first.
          // One seed per card holding it, that card swapped for the best unrostered card below the tier that
          // fits the slots, in the same slots; each is climbed, and the best board competes as before. Done
          // before the bench trade-down below, which in a slots event fills the lower tiers with cheap bats.
          const seeds: Array<{ seed: Record<string, number>; freed: string | null }> = [{ seed, freed: null }];
          if (SLOTS && !fitsRules(seed)) {
            const units = unitVal(seed);
            const tiers: Record<string, number> = {};
            for (const v of units.values()) { const t = tierCode(v); tiers[t] = (tiers[t] ?? 0) + 1; }
            const over = slotOverflow(tiers, SLOTS);
            if (process.env.DUAL_DEBUG) console.log(`dual: ${c.name} seed overflows ${over ? `${over.tier} (${over.cards} for ${over.room})` : "nothing"}`);
            if (over) {
              const rank = (v: number) => TIER_ORDER.indexOf(tierCode(v));
              // A card already in both roles on the board above (a seeded dual pick) is not a holder to swap out:
              // one sub's id would land in his lineup slots and his rotation slot alike (11-22 review: a hitter's
              // id in SP1, priced on his batting runs).
              const dualUnits = new Set(bothRoles(seed));
              const holders = [...units.entries()].filter(([u, v]) => u !== unitOf(bat) && !dualUnits.has(u) && rank(v) >= TIER_ORDER.indexOf(over.tier));
              const freedSeeds: typeof seeds = [];
              for (const [holder] of holders.slice(0, 4)) {
                const keys = Object.keys(seed).filter((k) => unitOf(seed[k]!) === holder);
                const pitcher = !!byIdD.get(seed[keys[0]!]!)?.isPitcher;
                const onUnits = new Set(Object.values(seed).map(cardIdOf));
                const subs = pool.filter((h) => !!h.isPitcher === pitcher && !onUnits.has(cardIdOf(h.cardId)) && rank(h.val ?? 0) < TIER_ORDER.indexOf(over.tier)
                  && (h.variant ? h.variantOwned : h.baseOwned) && !cardEligibility(h, rules).errors.length)
                  .map((h) => ({ h, v: keys.reduce((a, k) => a + dobj.slotValue(k, h.cardId), 0) }))
                  // Only a card that can play every one of those slots (2026-11-14 sweep: Jake Bauers dropped
                  // at SS and Socks Seybold at C climbed to boards the validator then refused).
                  .filter((x) => keys.every((k) => {
                    const slot = k.replace(/^[RL]:/, "");
                    if (!fitsPosition(x.h, slot)) return false;
                    const pr = x.h.ratings[`Pos Rating ${slot}`];
                    return pr == null || !/^(C|1B|2B|3B|SS|LF|CF|RF)$/.test(slot) || pr >= posFloorAt(MIN_POS, slot);
                  }))
                  .sort((a, b) => b.v - a.v);
                // The best fits are often in tiers that are full too (Diamond and Gold bats for A-Rod's SS):
                // walk down the list to the first that fits the slots.
                for (const { h } of subs) {
                  const s2 = { ...seed };
                  for (const k of keys) s2[k] = h.cardId;
                  if (fitsRules(s2)) { freedSeeds.push({ seed: s2, freed: `${byIdD.get(seed[keys[0]!]!)?.name ?? holder} out for ${h.name}` }); break; }
                }
              }
              if (freedSeeds.length) seeds.splice(0, seeds.length, ...freedSeeds);
            }
          }
          // Over the cap (Rile's 102 onto a full 1500), or still over a tier's slots: trade the dearest bench
          // bats down to the cheapest unrostered bats that fit until it does; the climb takes it from there.
          for (const { seed } of seeds) {
            for (let tries = 0; tries < 8 && !fitsRules(seed); tries++) {
              const units = new Set(Object.values(seed).map(cardIdOf));
              // Not a card in both roles: trading his bench bat keeps him through his arm, adds a player and frees nothing.
              const dualUnits = new Set(bothRoles(seed));
              const benchKey = dshape.benchKeys.filter((k) => seed[k] != null && unitOf(seed[k]!) !== unitOf(bat) && !dualUnits.has(unitOf(seed[k]!)))
                .sort((a, b) => (byIdD.get(seed[b]!)?.val ?? 0) - (byIdD.get(seed[a]!)?.val ?? 0))[0];
              if (!benchKey) break;
              const cheap = pool.filter((h) => !h.isPitcher && !units.has(cardIdOf(h.cardId)) && (h.variant ? h.variantOwned : h.baseOwned) && !cardEligibility(h, rules).errors.length)
                .sort((a, b) => (a.val ?? 0) - (b.val ?? 0) || dobj.slotValue(benchKey, b.cardId) - dobj.slotValue(benchKey, a.cardId))[0];
              if (!cheap || (cheap.val ?? 0) >= (byIdD.get(seed[benchKey]!)?.val ?? 0)) break;
              seed[benchKey] = cheap.cardId;
            }
          }
          for (const { seed, freed } of seeds) {
          // The try must hold the roster's players before it climbs (the climb never drops one): every card the
          // board above carries, plus his second role in the freed spot.
          if (playersOn(seed) !== SIZE) { console.log(`dual: from ${c.name} in both roles${freed ? ` (${freed})` : ""}: the try holds ${playersOn(seed)} players, not ${SIZE}: skipped`); continue; }
          const r = optimizeRoster(seed, pool, rules, dshape, {
            objective: dobj.objective, slotValue: dobj.slotValue, minDefShare: MIN_DEF, posFloor: MIN_POS, pairMoves: { aTop: 10, bCheapest: 12, rank: dobj.rank }, maxPasses: 80,
            shifts: fits.shifts, candidateLimit: CANDIDATE_LIMIT ?? undefined, minCatchers: MIN_CATCHERS, minShortstops: MIN_SS, minLongMen: MIN_LONG, backups: BACKUPS,
            // It competes with the polished board above, so it gets the same staff tier.
            staffTier: POLISH_N > 0, capTier: POLISH_N > 0,
          });
          const onBoard = new Set(Object.values(r.slots));
          // This try's card when he ended in both roles, else any card in both (main's --dual-take key).
          const dualId = onBoard.has(bat) && onBoard.has(arm) ? bat : [...onBoard].find((id) => !byIdD.get(id)?.isPitcher && onBoard.has(otherFormId(id)));
          // Every card in both roles on the climbed board (a seeded dual pick's and this try's).
          const duals = bothRoles(r.slots).map((u) => byIdD.get(u)?.name ?? String(u));
          const who = duals.length ? duals.join(" and ") : null;
          console.log(`dual: from ${c.name} in both roles${freed ? ` (${freed})` : ""}: ${r.legal && who ? `${who} in both, ${r.score.toFixed(1)} runs` : r.legal ? `climbed out of both roles (${r.score.toFixed(1)})` : "no legal board"}`);
          // A two-way card in both roles is one unit (unitOf); the board must still hold SIZE distinct players
          // (validateRoster's roster-size rule). The try is held to it above; this guards the climb's result.
          // 2026-11-01: Daily Diamond Cap and Early Years Cap tries came back from this phase with 25 and were
          // taken, then failed validation; 11-14 found why (the try's bench key was one the board already held).
          const units = playersOn(r.slots);
          if (r.legal && who && units !== SIZE) console.log(`dual: ${who} board holds ${units} players, not ${SIZE}: skipped`);
          else if (r.legal && who && (!dbest || r.score > dbest.score)) dbest = { slots: r.slots, score: r.score, who };
          if (r.legal && who && units === SIZE && dualId != null && (!dtake.has(dualId) || r.score > dtake.get(dualId)!.score)) dtake.set(dualId, { slots: r.slots, score: r.score, who });
          }
        }
        // --dual-take ID (a what-if): take that two-way card's best both-roles board even when it doesn't beat the one above.
        const takeId = num("dual-take", 0)!;
        if (takeId && dtake.has(takeId)) {
          const t = dtake.get(takeId)!;
          console.log(`dual: --dual-take ${t.who}: ${t.score.toFixed(1)} vs ${best.score.toFixed(1)} runs, taken as asked`);
          slots = t.slots; shape = dshape;
          ({ objective, rank, defAt, slotValue } = dobj);
        } else if (dbest && dbest.score > best.score + 0.5) {
          console.log(`dual: ${dbest.who} in both roles beats the board above, ${dbest.score.toFixed(1)} vs ${best.score.toFixed(1)} runs: taken`);
          slots = dbest.slots; shape = dshape;
          ({ objective, rank, defAt, slotValue } = dobj);
        } else console.log(`dual: no two-way card in both roles beats ${best.score.toFixed(1)} runs${dbest ? ` (best ${dbest.who} ${dbest.score.toFixed(1)})` : ""}`);
      }
    }
    if (deepBoard) {
      // Which cards /build's Search longer board has that the CLI's doesn't, and back.
      const nameOf = (id: number) => pool.find((c) => c.cardId === id)?.name ?? String(id);
      const cli = new Set(Object.values(best.slots)), deep = new Set(Object.values(deepBoard));
      const only = (a: Set<number>, b: Set<number>) => [...a].filter((id) => !b.has(id)).map(nameOf).join(", ") || "-";
      console.log(only(deep, cli) === "-" && only(cli, deep) === "-"
        ? "compare-search: Search longer picks the same 26 cards as the CLI"
        : `compare-search: Search longer differs - /build only: ${only(deep, cli)}; CLI only: ${only(cli, deep)}`);
    }
  }
  /*
   * A starter short of the era's stamina floor (more than STAMINA_SLACK under it — what the
   * roster check marks ✗) swaps with the pen arm that clears it at the least cost to the
   * objective: the fix made by hand on 10-25/26 (Iron Dreamland's Orwoll 56, Dank's Robertson 64).
   * Only with a pen arm eligible to start (SP or no role, as the optimiser's SP slots) that clears it.
   */
  {
    const short = starterStaminaFloor(YEAR) - STAMINA_SLACK;
    const byId = new Map(pool.map((c) => [c.cardId, c]));
    const st = (id: number | undefined) => (id == null ? 0 : byId.get(id)?.ratings["Stamina"] ?? 0);
    const keys = Object.keys(slots);
    for (const k of keys.filter((x) => /^SP\d+$/.test(x))) {
      if (st(slots[k]) >= short) continue;
      let pick: string | null = null, pickScore = -Infinity;
      for (const r of keys.filter((x) => /^(RP\d+|CL)$/.test(x))) {
        const c = byId.get(slots[r]!);
        if (!c || st(slots[r]) < short || !(c.role === "SP" || c.role == null)) continue;
        const sc = objective({ ...slots, [k]: slots[r], [r]: slots[k] });
        if (sc > pickScore) { pickScore = sc; pick = r; }
      }
      if (!pick) { console.log(`stamina: ${byId.get(slots[k]!)?.name} (${st(slots[k])}) is under the era floor and no pen arm that can start clears it`); continue; }
      const out = slots[k]!, into = slots[pick]!;
      slots = { ...slots, [k]: into, [pick]: out };
      console.log(`stamina repair: ${byId.get(into)?.name} (${st(into)}) to the rotation, ${byId.get(out)?.name} (${st(out)}) to the pen — era floor ${starterStaminaFloor(YEAR)}; objective ${pickScore.toFixed(1)}`);
    }
  }
  // Rotation and pen best-first: the game starts SP1 most and closes with CL.
  const poolById = new Map(pool.map((c) => [c.cardId, c]));
  // The pen is ranked without the staff-stamina term (roster-objective staminaTerm).
  if (!V4) slots = orderStaff(slots, (id) => fits.runsR.get(id) ?? -Infinity, penValueOf);
  /*
   * The printout walks the shape, and the load file is made from the printout (current-rosters), so the
   * shape must hold every slot on the board. The climb and the dual phase keep it so; anything still outside
   * (a path that skipped boardShape) is added here, priced, and named, rather than left off the load file.
   */
  {
    const grown = boardShape(shape, slots);
    if (grown !== shape) {
      const had = new Set(shapeKeys(shape));
      console.log(`!! the board holds slots its shape lacked: ${shapeKeys(grown).filter((k) => !had.has(k)).join(", ")}; printed and priced with them`);
      shape = grown;
      ({ objective, rank, defAt, slotValue } = objFor(shape));
    }
  }
  /** Slots no shape can print (a lineup position the event doesn't play): listed after the bench, and named. */
  const offShape = offShapeKeys(shape, slots);
  if (offShape.length) console.log(`!! the board holds slots this event has no place for: ${offShape.join(", ")}`);
  const out: RosterSlot[] = Object.entries(slots).map(([k, cardId]) => {
    const [a, b] = k.split(":");
    return { cardId, slot: b ?? a, versusHand: b ? a : "both", lineupOrder: b ? lineupPos.indexOf(b) + 1 : null, useVariant: poolById.get(cardId)?.variant ?? false };
  });
  const v = validateRoster(out, pool, rules);

  /**
   * Defence is only 17% of the fit, so a huge bat can win a slot he has no
   * business playing. The DEF column is the card's rating AT the slot beside
   * his best rating anywhere, and it is flagged when the gap is ugly — the
   * model does not price a butchered position, so that call stays with L.J.
   */
  const row = (key: string, board: "R" | "L" | null) => {
    const cid = slots[key];
    const c = cid != null ? poolById.get(cid) : undefined;
    if (!c) return boardRow(key, undefined, null);
    const runs = board === "L" ? fits.runsL.get(c.cardId) : fits.runsR.get(c.cardId);
    const side = !c.isPitcher && board ? (batsLeftOn(c.bats, board) ? "park:L" : "park:R") : "";
    let def = "";
    if (!c.isPitcher) {
      const pos = key.split(":")[1];
      if (pos && pos !== "DH" && !pos.startsWith("BN")) {
        const here = c.ratings[`Pos Rating ${pos}`] ?? 0;
        const best = Math.max(...HIT_POS.map((p) => c.ratings[`Pos Rating ${p}`] ?? 0));
        const dr = GLOVE * fieldingRuns(pos, here) + (pos === "C" ? FRAMING * framingRuns(c.ratings.CatcherFrame, ERA_YEAR) : 0);
        def = ` DEF ${String(Math.round(here)).padStart(3)}/${String(Math.round(best)).padStart(3)} ${(dr >= 0 ? "+" : "") + dr.toFixed(1)}${here < best * 0.6 ? " <-- out of position" : ""}${here < posFloorAt(MIN_POS, pos) ? " <-- under floor" : ""}`;
      }
    }
    // An arm shows its label and stamina: a bullpen slot filled by an SP card
    // is the whole point of --role-trust, and it has to be visible at a glance.
    const arm = c.isPitcher
      ? ` ${String(c.role ?? "").padEnd(2)} STM ${String(Math.round(c.ratings["Stamina"] ?? 0)).padStart(3)}`
      : "";
    const twoWay = isTwoWayForm(c.cardId) ? ` two-way (${c.isPitcher ? "pitching" : "hitting"})` : "";
    const base = fieldAvg == null || runs == null ? null : c.isPitcher ? fieldAvg.arm : board === "L" ? fieldAvg.batL : fieldAvg.batR;
    const fld = base == null ? "" : ` fld ${f1(runs! - base).padStart(5)}`;
    // lib/load-file boardRow: the row current-rosters reads back into the load file.
    return boardRow(key, c, runs, `${fld}  ${side}${def}${arm}${twoWay}`);
  };

  console.log(`\n--- lineup vs RHP ---   (name, value, bats, year, runs/700 PA on this board)`);
  for (const p of lineupPos) console.log(row(`R:${p}`, "R"));
  console.log(`\n--- lineup vs LHP ---`);
  for (const p of lineupPos) console.log(row(`L:${p}`, "L"));
  /* Batting order, the way /build's board shows it (lib/batting-order): each
     lineup played through nine innings on the event's base/out chain, every
     batter on his own odds against that hand; with no DH the pitcher bats ninth. */
  {
    const chain = orderEnv(scoringRates);
    const s = calibrationSlope("hit");
    for (const hand of ["R", "L"] as const) {
      const ids = lineupPos.map((p) => slots[`${hand}:${p}`]);
      if (ids.some((id) => id == null || !poolById.has(id))) continue;
      const lines = ids.map((id) => {
        const c = poolById.get(id!)!;
        const side = batsLeftOn(c.bats, hand) ? fits.envLeft : fits.envRight;
        const league = paLine(side.rates, side.park);
        const r = hitterRates(c.ratings, side.rates, hand === "R" ? "vR" : "vL");
        return r ? shrink(paLine(r, side.park), league, s) : league;
      });
      if (!DH) lines.push(pitcherLine(scoringRates));
      const res = bestOrder(lines, chain, DH ? [] : [lineupPos.length]);
      const nm = (i: number) => (i < ids.length ? `${poolById.get(ids[i]!)!.name}${poolById.get(ids[i]!)!.variant ? " (VAR)" : ""} ${lineupPos[i]}` : "Pitcher");
      console.log(`\n--- batting order vs ${hand}HP --- (${res.runs.toFixed(2)} runs/game; The Book's order ${res.bookRuns.toFixed(2)})`);
      res.order.forEach((i, k) => console.log(`  ${k + 1}. ${nm(i)}`));
    }
  }
  console.log(`\n--- rotation ---`);
  for (const k of shape.spKeys) console.log(row(k, "R"));
  console.log(`\n--- bullpen ---`);
  for (const k of shape.rpKeys) console.log(row(k, "R"));
  console.log(`\n--- bench ---`);
  for (const k of shape.benchKeys) console.log(row(k, "R"));
  if (offShape.length) {
    console.log(`\n--- off the shape --- (slots this event has no place for; the rules check says whether they stand)`);
    for (const k of offShape) console.log(row(k, k.startsWith("L:") ? "L" : "R"));
  }
  /* The game's depth chart (lib/depth-chart): utility men and a defensive sub per position, pinch hitters and runners. */
  for (const hand of ["R", "L"] as const) {
    const nm = (c: { cardId: number; name: string }) => `${c.name}${poolById.get(c.cardId)?.variant ? " (VAR)" : ""}`;
    const dc = depthChart({
      slots, cards: poolById as unknown as ReadonlyMap<number, DepthCard>, lineupPos, hand, name: nm,
      bat: (id) => (hand === "R" ? fits.runsR : fits.runsL).get(id) ?? 0,
      glove: (pos, c) => GLOVE * fieldingRuns(pos, c.ratings[`Pos Rating ${pos}`]) + (pos === "C" ? FRAMING * framingRuns(c.ratings.CatcherFrame, ERA_YEAR) : 0),
      floor: (pos) => posFloorAt(MIN_POS, pos),
    });
    console.log(`\n--- depth chart vs ${hand}HP --- (Utility 1 / Utility 2 off the bench; a defensive sub where his glove is ${DEF_SUB_RUNS}+ runs a season better)`);
    for (const r of dc.rows) console.log(`  ${r.pos.padEnd(3)} ${(r.starter ?? "-").padEnd(26)} U1 ${(r.utility[0] ? `${r.utility[0].name} ${r.utility[0].rating}` : "NONE").padEnd(28)} U2 ${(r.utility[1] ? `${r.utility[1].name} ${r.utility[1].rating}` : "-").padEnd(28)}${r.defSub ? ` def sub ${r.defSub.name} (+${r.defSub.runs})` : ""}`);
    console.log(`  pinch hitters: ${dc.pinchHit.join(", ") || "-"} · pinch runners: ${dc.pinchRun.join(", ") || "-"}`);
  }

  const rostered = [...new Set(Object.values(slots))].map((id) => poolById.get(id)!).filter(Boolean);
  // A two-way card in both roles is one card (two-way unitOf): its value counts once.
  const totalVal = [...new Map(rostered.map((c) => [unitOf(c.cardId), c.val ?? 0])).values()].reduce((n, x) => n + x, 0);
  const lhbStarters = lineupPos.filter((p) => { const c = poolById.get(slots[`R:${p}`]); return c && batsLeftOn(c.bats, "R"); }).length;
  console.log(`\n${new Set(rostered.map((c) => unitOf(c.cardId))).size} players · value ${totalVal}${CAP ? ` / ${CAP} (${CAP - totalVal} spare)` : ""} · ${lambda === SEED_LAMBDA ? "from seed" : lambda === EXACT_LAMBDA ? "exact search" : `λ ${lambda.toFixed(3)}`} · ${rostered.filter((c) => c.variant).length} variants`);
  console.log(`vs RHP lineup: ${lhbStarters} of ${lineupPos.length} bat from the left side (the platoon edge)${pr ? `; this park favours ${solveEnv(era.rates, era.rg, blendPark(pr, 1)).RG > solveEnv(era.rates, era.rg, blendPark(pr, 0)).RG ? "left" : "right"}-handed bats` : ""}`);
  const bats2 = rostered.filter((c) => !c.isPitcher);
  console.log(`\n--- order inputs (rostered bats) ---`);
  for (const c of bats2.sort((a, b) => (fits.runsR.get(b.cardId) ?? 0) - (fits.runsR.get(a.cardId) ?? 0))) {
    const r = c.ratings;
    const g = (k: string) => Math.round(r[k] ?? 0);
    console.log(`  ${c.name.padEnd(22)} ${(c.bats ?? "-")} EYE ${String(g("Eye")).padStart(3)} (${g("Eye vL")}/${g("Eye vR")})  POW ${String(g("Power")).padStart(3)} (${g("Power vL")}/${g("Power vR")})  K ${String(g("Avoid Ks")).padStart(3)}  BABIP ${String(g("BABIP")).padStart(3)}  GAP ${String(g("Gap")).padStart(3)}  SPE ${String(g("Speed")).padStart(3)}`);
  }
  console.log(v.ready ? "LEGAL — every rule check passes" : `NOT READY: ${[...v.errors, ...v.incomplete].map((e) => e.message).join(" | ")}`);
  {
    // The baseball checks (lib/roster-audit): staff caps beside the field's best quarter, starters' stamina, long men, a backup at every position.
    const top = (fieldConstruction as any).series?.[SERIES ?? ""]?.groups?.find((g: any) => g.key === "top");
    const sum = (k: string) => top ? Object.values(top.tiers as Record<string, Record<string, number>>).reduce((n, t) => n + (t[k] ?? 0), 0) : 0;
    const field = top ? { sp: sum("sp"), rp: sum("rp"), bats: sum("bats") + sum("bench"), label: `field's best quarter (${top.n} teams)` } : null;
    console.log("\n--- roster check ---");
    const coverable = new Set(backupPositions(pool, rules, MIN_POS).map((b) => b.pos));
    for (const l of auditRoster({ slots, cards: poolById as any, lineupPos, envYear: YEAR, posFloor: MIN_POS, field, backupFloorCap: CAP != null || SLOTS != null ? CAP_BACKUP_FLOOR : null, coverable })) console.log(`  ${l.ok ? "✓" : "✗"} ${l.text}`);
  }
  printCapLedger(slots);

  const spend = rostered.filter((c) => (prices.get(cardIdOf(c.cardId)) ?? 0) > 0).length;
  if (spend) console.log(`(${spend} of ${rostered.length} have a live ask in the last shop snapshot)`);
  if (SEED) {
    // What the rebuild is worth, split: his saved roster as saved, the same men in their best order, and the new men.
    const was = savedBoard(SEED), now = objective(slots), one = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`;
    if (!was) console.log("saved: a card on it is no longer in the pool, or a slot can't be read; not scored");
    else {
      const its = objFor(was.shape), scored = its.objective(was.slots), staff = `${was.shape.bats} bats / ${was.shape.spKeys.length} SP / ${was.shape.rpKeys.length} RP`;
      const units = new Set(Object.values(was.slots).map(cardIdOf)), men = pool.filter((c) => units.has(cardIdOf(c.cardId)));
      const inStaff = new Set([...was.shape.spKeys, ...was.shape.rpKeys].map((k) => was.slots[k]!));
      const both = men.find((c) => !c.isPitcher && inStaff.has(otherFormId(c.cardId)) && Object.values(was.slots).includes(c.cardId))?.cardId;
      const same = solveRoster(await highs(), men, rules, was.shape, its, { minDefShare: 0, posFloor: MIN_POS, minCatchers: MIN_CATCHERS, minShortstops: MIN_SS, minLongMen: MIN_LONG, backups: BACKUPS, dual: both, gap: 0.05, timeLimit: 30 });
      const best26 = same ? Math.max(scored, its.objective(same.slots)) : scored;
      console.log(`saved: ${scored.toFixed(1)} as saved (${staff}) · ${same ? `${best26.toFixed(1)} the same players in their best order${rationsVariants(rules) ? " and copies" : ""}` : "the same players can't be arranged under today's rules"}`);
      console.log(`gain: ${one(now - scored)} on the saved roster: ${one(best26 - scored)} from order${rationsVariants(rules) ? " and copies" : ""} alone, ${one(now - best26)} from new players`);
    }
  }
  console.log(`objective: ${objective(slots).toFixed(1)} weighted runs (bats ${Math.round((1-LHP_SHARE)*100)}/${Math.round(LHP_SHARE*100)} R/L, SP ${SP_WEIGHT}, RP ${RP_WEIGHT}, bench ${BENCH_WEIGHT}, C rest ${C_REST})`);
  const group = (keys: string[]) => keys.map((k) => poolById.get(slots[k])).filter(Boolean).reduce((n, c) => n + (c!.val ?? 0), 0);
  const lineupIds = new Set(lineupPos.flatMap((p) => [slots[`R:${p}`], slots[`L:${p}`]]).filter((x) => x != null));
  const lineupVal = [...lineupIds].map((id) => poolById.get(id)?.val ?? 0).reduce((a, b) => a + b, 0);
  console.log(`points: lineup(both boards, ${lineupIds.size} bats) ${lineupVal} · rotation ${group([...shape.spKeys])} · bullpen ${group([...shape.rpKeys])} · bench-only ${totalVal - lineupVal - group([...shape.spKeys]) - group([...shape.rpKeys])}`);

  /* --------------------------- extrapolation warnings ---------------------- */
  const flagged = rostered
    .map((c) => ({ c, f: rangeFlags(c.ratings, c.isPitcher ? "pit" : "hit") }))
    .filter((x) => x.f.length > 0);
  if (flagged.length) {
    console.log(`\n!! ratings past the curves' fitted range — the model extrapolates here, treat the number as a direction not a measurement:`);
    for (const { c, f } of flagged)
      console.log(`   ${c.name.padEnd(24)} ${f.map((x) => `${x.rating} ${x.value} (fitted ${x.fitted[0]}–${x.fitted[1]})`).join(", ")}`);
  }

  /* ------------------------------- the comparison -------------------------- */
  if (COMPARE) {
    const old = fillRoster(pool, rules, shape, fitMaps(pool));
    const oldIds = new Set(Object.values(old.slots)), newIds = new Set(Object.values(slots));
    const added = [...newIds].filter((i) => !oldIds.has(i)).map((i) => poolById.get(i)!);
    const dropped = [...oldIds].filter((i) => !newIds.has(i)).map((i) => poolById.get(i)!);
    console.log(`\n--- vs the old league-composite fit ---`);
    console.log(`in : ${added.map((c) => `${c.name} (${c.bats ?? "-"}, ${c.val})`).join(", ") || "—"}`);
    console.log(`out: ${dropped.map((c) => `${c.name} (${c.bats ?? "-"}, ${c.val})`).join(", ") || "—"}`);
  }
}

main().then(() => process.exit(0));
