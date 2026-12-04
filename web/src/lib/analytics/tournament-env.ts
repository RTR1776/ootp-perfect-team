/**
 * Resolving a tournament into a run environment.
 *
 * Two independent settings, and databotai reports them in different places:
 *   era  — the trailing year in the title ("Daily Diamond Cap 1998"), stored as
 *          tournaments.envYear. Year 2010 is databotai's label for PT's default
 *          modern environment (60 of 113 events carry it, matching the ~62
 *          null reYears in engine/config/tournaments.json), so it maps to the
 *          Card Lab's fitted PT-default profile rather than to MLB 2010.
 *   park  — tournaments.stadium, "<year> <name>". Nothing ties the park year to
 *          the era year: PTCS 4 Cap Replay runs the modern environment in 1995
 *          Coors Field.
 *
 * Park factors are looked up by name AND year, because the year is the whole
 * story in some parks — 1996 Coors is an average park (AVG 1.14 / HR 1.05),
 * 2000 Coors is a homer park (AVG 1.09 / HR 1.27), and per the park-factor
 * work the AVG factor moves scoring roughly 3x as hard as the HR factor.
 */

import ERAS from "@/data/eras.json";
import PARKS from "@/data/park-factors.json";
import { blendPark, modelRG, solveEnv, type EraRates, type RunEnv } from "@/lib/analytics/run-env";

export interface ParkRow {
  team: string | null;
  avgL: number; avgR: number; hrL: number; hrR: number; d2: number; d3: number;
}
export interface EraRow { rates: EraRates; rg: number; src: string; preset: string | null }

export const eraTable = ERAS as unknown as Record<string, EraRow>;
export const parkTable = PARKS as unknown as Record<string, Record<string, ParkRow>>;

/** databotai's label for PT's default modern environment. */
export const PT_DEFAULT_ENV_YEAR = 2010;

export const eraYears = Object.keys(eraTable).map(Number).sort((a, b) => b - a);
export const parkNames = Object.keys(parkTable).sort();

export function eraFor(year: number | null): { row: EraRow; label: string } | null {
  if (year == null) return null;
  if (year === PT_DEFAULT_ENV_YEAR && eraTable["0"]) {
    return { row: eraTable["0"], label: `PT default (listed as ${PT_DEFAULT_ENV_YEAR})` };
  }
  const row = eraTable[String(year)];
  return row ? { row, label: `${year} · ${row.src}` } : null;
}

/**
 * THE REGULAR PT LEAGUE IS NOT A DEFAULT-ERA EVENT. It plays the era with
 * these event multipliers on top (vs ×1 in a default-era tournament), found in
 * the save files by L.J.'s friends (2026-11-03). Win-tested on 60 league seasons:
 * scoring ordinary weeks as 2010 with these beats the fitted 2007-2013 eras on
 * runs scored (r +0.018, 40/40), runs allowed (+0.005, 40/40) and wins (+0.002,
 * 37/40). Docs/Game Files Decoded 2026-11-02 §4b. League only; tournaments stay ×1.
 */
export const LEAGUE_EVENT_MULT: EraRates = { K: 0.936, BB: 1.104, HBP: 1.352, HR: 1.134, B2: 1.088, B3: 0.842, BABIP: 1.08 };

/** An era row as the league plays it: the rates × LEAGUE_EVENT_MULT, the stated R/G moved by what that does to the model's runs. */
export function leagueRow(row: EraRow): EraRow {
  const m = LEAGUE_EVENT_MULT, r = row.rates;
  const rates: EraRates = { K: r.K * m.K, BB: r.BB * m.BB, HBP: r.HBP * m.HBP, HR: r.HR * m.HR, B2: r.B2 * m.B2, B3: r.B3 * m.B3, BABIP: r.BABIP * m.BABIP };
  return { ...row, rates, rg: row.rg * (modelRG(rates) / modelRG(r)) };
}

/** eraFor, as the league plays that year. */
export function leagueEraFor(year: number | null): { row: EraRow; label: string } | null {
  const e = eraFor(year);
  return e ? { row: leagueRow(e.row), label: `${e.label} · league multipliers` } : null;
}

export interface ParkPick { name: string | null; year: number | null; row: ParkRow | null; label: string }

/**
 * Catalogue spellings that name a park the factor table files under another
 * name. Each one is the same ballpark: McAfee Coliseum was the Oakland park's
 * name in 2004-08 (the table has it as McAfee Stadium 2008). Minute Maid Park
 * became Daikin Park in 2025: the table has Minute Maid 2005 and Daikin 2026,
 * and a year takes whichever of the two is nearer (parkKeyFor). Heinsohn Park
 * is the PT park the table lists as Heinsohn Ballpark (neutral factors).
 * "Minue Maid Park" is the table's own misspelling before 2026-09-28, which a
 * saved Card Model board can still hold.
 */
const PARK_ALIAS: Record<string, string> = {
  "Comisky Park": "Comiskey Park", // databotai's spelling
  "McAfee Coliseum": "McAfee Stadium",
  "Minute Maid Park": "Daikin Park",
  "Heinsohn Park": "Heinsohn Ballpark",
  "Minue Maid Park": "Minute Maid Park",
  // The factor table's spelling; until 2026-10-18 Daily Early Years Cap (1890 Exposition Park) ran neutral.
  "Exposition Park": "Expostition Park III",
  // The 12-07 refresh post's spellings (Danksville, Diamond Cap, Living Deadball would have run neutral).
  "RingCentral Coliseum": "Ring Central Stadium",
  "LA Wrigley Field": "LA Wrigley Field 1961",
  "Union Grounds": "Union Ground (Brooklyn)",
  // Both are in the table: the Braves' park (1959) and the Brewers' (1970, "County Stadium").
  // The year picks the nearer, so "1970 Milwaukee County Stadium" (Daily 1920-69, PTCS 9 Open) is the Brewers'.
  "Milwaukee County Stadium": "County Stadium",
};

/**
 * The table key for a park name: the name itself, its alias, or, when both are
 * in the table (Minute Maid Park 2005, Daikin Park 2026), whichever has a year
 * nearer the one asked for; the most recent park when no year is asked.
 */
export function parkKeyFor(name: string, wantYear: number | null): string | null {
  const alias = PARK_ALIAS[name];
  const keys = [parkTable[name] ? name : null, alias && parkTable[alias] ? alias : null].filter((k): k is string => !!k);
  if (keys.length < 2) return keys[0] ?? null;
  const gap = (k: string) => {
    const ys = Object.keys(parkTable[k]).map(Number);
    return wantYear == null ? -Math.max(...ys) : Math.min(...ys.map((y) => Math.abs(y - wantYear)));
  };
  return gap(keys[1]) < gap(keys[0]) ? keys[1] : keys[0];
}

/** Neutral until proven otherwise — a missing park must never fake a factor. */
export function parkFor(stadium: string | null): ParkPick {
  if (!stadium) return { name: null, year: null, row: null, label: "no stadium listed → neutral" };
  const m = /^(\d{4})\s+(.*)$/.exec(stadium);
  const wantYear = m ? Number(m[1]) : null;
  const name = (m ? m[2] : stadium).trim();
  if (/^standard stadium$/i.test(name)) return { name, year: wantYear, row: null, label: "Standard Stadium (neutral)" };

  let key: string | null = parkKeyFor(name, wantYear);
  if (!key) {
    // Spacing and punctuation are not a different park: "Great American Ball Park" is the
    // table's "Great American Ballpark". Until 2026-09-26 that miss ran Thursday Night Gold
    // Rush in a neutral park instead of a HR ×1.14–1.17 one.
    const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const hits = parkNames.filter((p) => flat(p) === flat(name));
    if (hits.length === 1) key = hits[0];
  }
  if (!key) {
    const hits = parkNames.filter((p) => p.includes(name) || name.includes(p));
    if (hits.length === 1) key = hits[0];
  }
  if (!key) return { name, year: wantYear, row: null, label: `no factors on file for ${name} → neutral` };

  const years = Object.keys(parkTable[key]).map(Number).sort((a, b) => a - b);
  const pick = wantYear == null
    ? years[years.length - 1]
    : years.reduce((best, y) => (Math.abs(y - wantYear) < Math.abs(best - wantYear) ? y : best), years[0]);
  return {
    name: key, year: pick, row: parkTable[key][String(pick)],
    label: pick === wantYear ? `${key} ${pick}` : `${key} ${pick} (nearest on file to ${wantYear})`,
  };
}

export function solveFor(era: EraRow, park: ParkRow | null, lhbShare = 0.35): RunEnv {
  return solveEnv(era.rates, era.rg, park ? blendPark(park, lhbShare) : null);
}

/** The comparable slice of an environment — what a card is judged against. */
export interface EnvVector {
  rg: number; k: number; hr: number; b1: number; b2: number;
  bunt: number; sb: number; preset: string;
}

export const vectorOf = (e: RunEnv): EnvVector => ({
  rg: e.RG, k: e.rates.K, hr: e.rates.HR, b1: e.rates.B1, b2: e.rates.B2,
  bunt: e.bunt_12_0, sb: e.sbbe0, preset: e.preset,
});

/** Offense shape decides which cards are good; the small-ball pair is strategy. */
export const OFFENSE_KEYS = ["rg", "k", "hr", "b1", "b2"] as const;
export const STRATEGY_KEYS = ["bunt", "sb"] as const;
export type MetricKey = (typeof OFFENSE_KEYS)[number] | (typeof STRATEGY_KEYS)[number];

/** z-scored Euclidean distance, so R/G in runs and K in rate weigh the same. */
export function distance(a: EnvVector, b: EnvVector, keys: readonly MetricKey[], sd: Record<string, number>): number {
  return Math.sqrt(keys.reduce((s, k) => s + ((a[k] - b[k]) / (sd[k] || 1)) ** 2, 0));
}

export function spreads(rows: EnvVector[], keys: readonly MetricKey[]): Record<string, number> {
  const sd: Record<string, number> = {};
  for (const k of keys) {
    const v = rows.map((r) => r[k]);
    const m = v.reduce((a, b) => a + b, 0) / (v.length || 1);
    sd[k] = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length || 1)) || 1;
  }
  return sd;
}
