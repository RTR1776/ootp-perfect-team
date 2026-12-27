/**
 * Parser for the 200-column PT league season exports
 * (`pel_all.csv`, `hd450_all.csv`, `hd451_vL.csv`, …).
 *
 * These are the goldmine files: one row per card AS ROSTERED BY ONE TEAM, with
 * identity (CID, ORG, VAL, VAR), the full rating block, AND the season stat
 * line in the same row. They are what makes league-relative analysis possible —
 * who plays what, and how it actually performed.
 *
 * Format notes, all verified against L.J.'s real exports of 2026-08-21:
 * - The header is already de-duplicated at source (`G`, `G_1`, `G_2`;
 *   `HR` batting vs `HR_1` pitching) — address columns by exact name.
 * - `ORG` is the PT team name; `"-"` marks an unrostered/free-agent row.
 * - `IP` uses OOTP's thirds notation: 197.1 = 197⅓ innings. Convert before
 *   summing or dividing, or every rate stat is silently wrong.
 * - `K's` (with apostrophe) is the hitter K-avoid rating.
 * - Clan tags live in the team name suffix (`- CG`, `- HotL`, `GH`, …); they
 *   mark coordinated groups that measurably outperform (+2.4 WAR, p = .04).
 * - The view can be wider. HD451 of 2026-09-27 came as 338 columns: hitter
 *   Contact (`CON`, `CON vL`, `CON vR`) before the pitching block, so pitcher
 *   Control is `CON_1`, `CON vL_1`, `CON vR_1`; and `B`/`T` read "Right" with
 *   the letter in `B_1`/`T_1`. `resolveRatingCols` and `hand` handle both.
 */

import { num, parseCsv } from "./csv";

export type LeagueSplit = "all" | "vL" | "vR";

export interface LeagueStint {
  cid: number | null;
  name: string;
  pos: string;
  org: string;
  clan: string | null;
  isFreeAgent: boolean;
  isPitcher: boolean;
  val: number | null;
  tier: string | null;
  isVariant: boolean;
  cardYear: number | null;
  /** The export's B and T columns: L, R or S. Null when the file has none. */
  bats?: string | null;
  throws?: string | null;
  /** Selected ratings, by our canonical short names. */
  ratings: Record<string, number>;
  /** PA for hitters; innings (decimal, thirds converted) for pitchers. */
  pa: number;
  ip: number;
  /** Usage weight: PA + IP × 4.3 — comparable across roles. */
  use: number;
  war: number;
  /** The stat line kept whole for the analytics layer. */
  stats: Record<string, number>;
}

export interface LeagueParseResult {
  league: string | null;
  split: LeagueSplit;
  stints: LeagueStint[];
  stats: {
    rows: number;
    teams: number;
    freeAgentRows: number;
    uniqueCids: number;
    clanTeams: number;
    /** Pitcher rows, and their share of the file. A real export runs ~45%. */
    pitcherRows: number;
    pitcherShare: number;
    /**
     * True when the pitching block is effectively missing. OOTP can write the
     * stats view without it and the file still parses — 2026-08-30 HD451 came
     * out 473 rows with 4 pitchers against 906/423 the week before — so this
     * is the flag that stops a hollow export being taken as current.
     */
    truncated: boolean;
  };
}

/** A complete export runs ~45% pitchers; below this the block is missing. */
export const MIN_PITCHER_SHARE = 0.15;

/** OOTP thirds notation: 197.1 = 197⅓, 197.2 = 197⅔. */
export function ipToDecimal(raw: number | null): number {
  if (raw == null || !Number.isFinite(raw)) return 0;
  const whole = Math.trunc(raw);
  const frac = Math.round((raw - whole) * 10);
  return whole + (frac === 1 ? 1 / 3 : frac === 2 ? 2 / 3 : 0);
}

const CLAN_TAGS = ["CG", "HOTL", "JW", "GH", "TBD", "BFF", "DGAF", "SOM", "F2P", "DCFC"];

/**
 * Clan tag from the team-name suffix. `Castroville Mashers - CG DCFC` → CG;
 * `Charlotte Hellcats GH` → GH. Conservative on purpose: only known tags, so
 * a team merely named with a dash doesn't get misfiled.
 */
export function clanOf(org: string): string | null {
  if (!org || org === "-") return null;
  const upper = org.toUpperCase();
  for (const tag of CLAN_TAGS) {
    if (tag === "DCFC") continue; // sub-tag of CG in the wild; never alone
    if (new RegExp(`[-–]\\s*${tag}\\b`).test(upper)) return tag === "HOTL" ? "HOTL" : tag;
    if (new RegExp(`\\b${tag}\\b\\s*$`).test(upper)) return tag === "HOTL" ? "HOTL" : tag;
  }
  return null;
}

/** League label + split from the export's filename. */
export function parseLeagueFilename(filename: string): {
  league: string | null;
  split: LeagueSplit;
} {
  const base = filename.toLowerCase().replace(/\.csv$/, "");
  // PEL, plus the tiered ladders: hd45x (High Diamond), ld40x (Low Diamond).
  const tier = base.match(/(?<![a-z0-9])(hd|ld)(\d{3})(?![0-9])/);
  const league = /pel/.test(base)
    ? "PEL"
    : tier
      ? `${tier[1].toUpperCase()}${tier[2]}`
      : null;
  /**
   * The split marker is not always its own `_vl` token: OOTP's own filenames
   * hang it straight off the league ("ld404vR_statistics_…"), so match on a
   * word boundary that a digit satisfies. Guarded on both sides so an ordinary
   * word ("view", "vlad") can never read as a split.
   */
  // "PEL2060v_L.csv" (L.J., 11-15) and "pel_vs_l" spell it with an underscore inside the marker.
  // "PeL v L.csv" (12-27) spells it with a space.
  // "PEL2065_vLcsv.csv" (12-20: the extension typed into the name) reads vL too.
  const marker = base.match(/(?:^|[^a-z])(versus_left|versus_right|vs[_ ]?l|vs[_ ]?r|v[_ ]l|v[_ ]r|vl|vr)(?![a-z])/)
    ?? base.match(/(?:^|[^a-z])(vl|vr)(?=csv$)/)
    // "hd452_…_cwhit_export_R.csv" (12-20): a bare L/R as the name's last token.
    ?? base.match(/_(l|r)$/);
  const split: LeagueSplit = !marker
    ? "all"
    : /^(versus_left|vs[_ ]?l|v[_ ]l|vl|l)$/.test(marker[1])
      ? "vL"
      : "vR";
  return { league, split };
}

/** Ratings we carry forward, keyed by canonical short name → export column. */
const RATING_COLS: Array<[key: string, col: string]> = [
  ["POW", "POW"],
  ["EYE", "EYE"],
  ["Kav", "K's"],
  ["BABr", "BABIP"],
  ["GAP", "GAP"],
  ["SPE", "SPE"],
  ["STU", "STU"],
  ["CON", "CON"],
  ["PBAB", "PBABIP"],
  ["HRA", "HRA"],
  ["STM", "STM"],
  ["CABI", "C ABI"],
  ["CFRM", "C FRM"],
  ["CARM", "C ARM"],
  ["IFRNG", "IF RNG"],
  ["IFERR", "IF ERR"],
  ["IFARM", "IF ARM"],
  ["TDP", "TDP"],
  ["OFRNG", "OF RNG"],
  ["OFERR", "OF ERR"],
  ["OFARM", "OF ARM"],
  /*
   * The split ratings the copy played with (variants included) and its variant
   * level. Kept since 2026-09-26 for the league model (scripts/league-panel.ts,
   * league-fit.py): leagues normalise, so each board is fitted on its own split,
   * and before this the database held only the overall ratings.
   */
  ["Kav vL", "K vL"], ["BABr vL", "BA vL"], ["GAP vL", "GAP vL"], ["POW vL", "POW vL"], ["EYE vL", "EYE vL"],
  ["Kav vR", "K vR"], ["BABr vR", "BA vR"], ["GAP vR", "GAP vR"], ["POW vR", "POW vR"], ["EYE vR", "EYE vR"],
  ["STU vL", "STU vL"], ["CON vL", "CON vL"], ["PBAB vL", "PBABIP vL"], ["HRA vL", "HRA vL"],
  ["STU vR", "STU vR"], ["CON vR", "CON vR"], ["PBAB vR", "PBABIP vR"], ["HRA vR", "HRA vR"],
  ["VLvl", "VLvl"],
];

/**
 * A stint's ratings in the collection export's vocabulary ("K vL", "BA vL",
 * "PBABIP vL", "IF RNG", "STM"…), the form card-forms formRatings reads: the
 * tournament archive stores each copy's ratings this way, so a variant line
 * can be scored at the ratings it played with.
 */
export function collectionVocab(r: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, col] of RATING_COLS) if (r[key] != null && Number.isFinite(r[key])) out[col] = r[key];
  return out;
}

/**
 * Pitcher Control, which shares its name with hitter Contact, found by its
 * place in the pitching block: the first column of that name after its Stuff
 * column. The 200-column view has only the pitching one; the 338-column view
 * has Contact first, so reading `CON` by name took hitting for pitching.
 */
const CONTROL_AFTER: Record<string, string> = {
  CON: "STU",
  "CON vL": "STU vL",
  "CON vR": "STU vR",
};

/** A header without the `_1`, `_2` suffix the de-duplication added. */
const baseName = (h: string) => h.replace(/_\d+$/, "");

/** RATING_COLS with each Control column pointed at the file's pitching one. */
export function resolveRatingCols(headers: string[]): Array<[key: string, col: string]> {
  return RATING_COLS.flatMap(([key, col]): Array<[string, string]> => {
    const anchor = CONTROL_AFTER[col];
    if (!anchor) return [[key, col]];
    const at = headers.indexOf(anchor);
    const found = at < 0 ? undefined : headers.slice(at + 1).find((h) => baseName(h) === col);
    if (found) return [[key, found]];
    // No Stuff column to anchor on: trust the name only when nothing shares it.
    return headers.filter((h) => baseName(h) === col).length === 1 ? [[key, col]] : [];
  });
}

/** L, R or S from either the letter or the word ("Right", "Switch"). */
export function hand(value: string | undefined): string | null {
  const v = (value ?? "").trim().toUpperCase();
  if (v === "LEFT") return "L";
  if (v === "RIGHT") return "R";
  if (v === "SWITCH") return "S";
  return v || null;
}

const STAT_COLS: Array<[key: string, col: string]> = [
  // batting
  ["PA", "PA"],
  ["AB", "AB"],
  ["H", "H"],
  ["b1", "1B_1"],
  ["b2", "2B_1"],
  ["b3", "3B_1"],
  ["HR", "HR"],
  ["BB", "BB"],
  ["IBB", "IBB"],
  ["HP", "HP"],
  ["SF", "SF"],
  ["K", "K"],
  ["SB", "SB"],
  ["CS", "CS"],
  ["R", "R"],
  ["wRAA", "wRAA"],
  ["WAR_h", "WAR"],
  // pitching
  ["IP_raw", "IP"],
  ["BF", "BF"],
  ["G_p", "G_1"],
  ["GS_p", "GS_1"],
  ["W", "W"],
  ["L", "L"],
  ["Ra", "R_1"],
  ["HRa", "HR_1"],
  ["BBa", "BB_1"],
  ["HPa", "HP_1"],
  ["Ka", "K_1"],
  ["ER", "ER"],
  ["WAR_p", "WAR_1"],
  ["SIERA", "SIERA"],
  // fielding
  ["ZR", "ZR"],
  ["EFF", "EFF"],
  ["E", "E"],
];

const PITCHER_POS = new Set(["SP", "RP", "CL"]);

export function parseLeagueExport(text: string, filename = ""): LeagueParseResult {
  const meta = parseLeagueFilename(filename);
  const parsed = parseCsv(text, { extraFields: "drop" });
  const ratingCols = resolveRatingCols(parsed.headers);

  const stints: LeagueStint[] = [];
  const teams = new Set<string>();
  const clans = new Set<string>();
  const cids = new Set<number>();
  let freeAgentRows = 0;
  let pitcherRows = 0;

  for (const row of parsed.rows) {
    const name = (row["Name"] ?? "").trim();
    const pos = (row["POS"] ?? "").trim();
    if (!name || !pos) continue;

    const org = (row["ORG"] ?? "").trim();
    const isFreeAgent = org === "-" || org === "";
    if (isFreeAgent) freeAgentRows++;
    else teams.add(org);

    const clan = isFreeAgent ? null : clanOf(org);
    if (clan) clans.add(org);

    const cid = num(row["CID"]);
    if (cid != null) cids.add(cid);

    const ratings: Record<string, number> = {};
    for (const [key, col] of ratingCols) {
      const v = num(row[col]);
      if (v != null) ratings[key] = v;
    }

    const stats: Record<string, number> = {};
    for (const [key, col] of STAT_COLS) {
      const v = num(row[col]);
      if (v != null) stats[key] = v;
    }

    const isPitcher = PITCHER_POS.has(pos);
    if (isPitcher) pitcherRows++;
    const pa = stats.PA ?? 0;
    const ip = ipToDecimal(stats.IP_raw ?? null);
    stats.IP = Math.round(ip * 100) / 100;

    stints.push({
      cid,
      name,
      pos,
      org,
      clan,
      isFreeAgent,
      isPitcher,
      val: num(row["VAL"]),
      tier: (row["Tier"] ?? "").trim() || null,
      isVariant: (row["VAR"] ?? "").trim().toUpperCase() === "Y",
      cardYear: num(row["CYear"]),
      bats: hand(row["B"]),
      throws: hand(row["T"]),
      ratings,
      pa,
      ip,
      use: pa + ip * 4.3,
      war: (isPitcher ? stats.WAR_p : stats.WAR_h) ?? 0,
      stats,
    });
  }

  return {
    league: meta.league,
    split: meta.split,
    stints,
    stats: {
      rows: stints.length,
      teams: teams.size,
      freeAgentRows,
      uniqueCids: cids.size,
      clanTeams: clans.size,
      pitcherRows,
      pitcherShare: stints.length > 0 ? pitcherRows / stints.length : 0,
      truncated:
        stints.length > 0 && pitcherRows / stints.length < MIN_PITCHER_SHARE,
    },
  };
}

/**
 * Sniff: the league export is the only PT file whose header carries ORG and
 * CID and a WAR column together.
 */
export function looksLikeLeagueExport(headerLine: string): boolean {
  return /(^|,)ORG(,|$)/.test(headerLine) && /(^|,)CID(,|$)/.test(headerLine) && /,WAR(,|$)/.test(headerLine);
}
