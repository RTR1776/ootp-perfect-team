/**
 * Seed tournaments from the LOCAL refresh posts — no databotai crawl.
 *
 *   pnpm import:refresh [--dry] [--file refresh-2026-12.json] [--as-of 2026-12-07] [--show]
 *
 * --file     the post to read, under Tourney Data/ (default: the newest refresh-YYYY-MM.json).
 * --as-of    entries whose `effective` date is on or before this Chicago day are
 *            applied even though they carry `deferred` (default: today).
 * --show     print every event's old -> new rules, column by column.
 * --json f   also write the planned updates, inserts and retirements to f.
 *
 * DELTA POSTS (the file says "delta": true; the 12-07 post is one): the post
 * lists changes only ("X is now <changes>"), so a rule it does not state stays
 * as the row has it. A restated slot keeps its row's caps, variant rules,
 * best-of, card sets and slots unless the post states them; a renamed slot is
 * a new tournament that carries the old one's format keys (caps, variants,
 * best-of, field, RE, park, DH) but not its theme (card sets, slots, card
 * years, value window), takes the entry's new `slug`, and gets the next free
 * id at 9_100_000 + slot (+ 10_000 per id already taken). Every changed event
 * gets formatSince (its first run on or after `effective`) so the old format's
 * exports stop counting as its own play, and previousFormat for an undo. On
 * apply, slot-map.json moves each renamed slot to its new slug.
 *
 * An entry may carry `rules` (keys as parseRestrictions returns them, set over
 * what it read: for wording it misreads) and `drop` (restriction keys to
 * remove), each with a `note` saying why.
 *
 * When PT refreshes a tier it renames slots, and the renamed event is a
 * DIFFERENT tournament sharing a number. The databotai catalog only learns the
 * new name whenever it is next crawled, so until then those events have no row
 * at all: nothing to attach a series slug to, nothing for /build to pick.
 * Everything needed is already in the repo:
 *
 *   Tourney Data/refresh-2026-09.json   name + rules blurb, keyed by slot
 *                                       (silver / iron / bronze / gold / diamond sections)
 *   web/scripts/slot-map.json           slot -> the filer's series slug
 *   Tourney Data/pt27_*_dump_*.csv      observed field size for the slot
 *
 * A slot whose current name already matches a tournament row UPDATES that row.
 * A slot with no matching row is INSERTED at id 9_100_000 + slot — deterministic,
 * idempotent, and well clear of the ids databotai issues. When a real crawl
 * later brings the event in under its own id, retire the seeded row.
 *
 * Perfect Drafts are skipped: their "new" field is a FORMAT ("Perfecto",
 * "Orderly"), not a name, and their pool is a per-round sequence rather than a
 * roster-wide window.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { db } from "../src/db/client";
import { parks, tournaments } from "../src/db/schema";
import { parseRestrictions, tierWindowFromName } from "../src/lib/ingest/restrictions";
import { keepHandRules, isHandNote } from "../src/lib/catalogue-edit";
import { newestDumpFile } from "../src/lib/analytics/dump-files";
import { chicagoDay } from "../src/lib/format";
import { writeFileSync } from "node:fs";

const DRY = process.argv.includes("--dry");
const SHOW = process.argv.includes("--show");
const argOf = (k: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
/**
 * The newest post by default: re-reading an older one would write its rules
 * back over the newer post's (after 12-07, the 09 post over 68 events).
 */
const FILE = argOf("--file") ?? readdirSync(join(process.env.OOTP_DATA_ROOT ?? "..", "Tourney Data")).filter((f) => /^refresh-\d{4}-\d{2}\.json$/.test(f)).sort().at(-1)!;
const AS_OF = argOf("--as-of") ?? chicagoDay(new Date())!;
if (!/^\d{4}-\d{2}-\d{2}$/.test(AS_OF)) throw new Error(`--as-of takes YYYY-MM-DD, got ${AS_OF}`);
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const ROOT = process.env.OOTP_DATA_ROOT ?? "..";
const ID_BASE = 9_100_000;
/**
 * "weekly" is the weekly-tournament post, which spans every tier — Monday
 * Bronze through Sunday Open in one list — so it gets NO section ceiling and
 * relies on the tier word in the name (tierWindowFromName) or an explicit
 * bound in the blurb. Weeklies had never been run through this script before
 * 2026-09-19, which is why their catalogue rows were months stale.
 */
const TIERS = ["quick", "silver", "iron", "bronze", "gold", "diamond", "open", "weekly"] as const;
/** Ceiling implied by the SECTION of the post an event sits in, for names with no tier word. */
/** Open events have no ceiling by design - the section sets none; Quick events span the tiers. */
const SECTION_MAX: Record<(typeof TIERS)[number], number | null> = { quick: null, iron: 59, bronze: 69, silver: 79, gold: 89, diamond: 99, open: null, weekly: null };

interface Entry {
  old: string | null; new: string | null; text: string; note?: string; removed?: boolean; deferred?: string; unchanged?: boolean;
  sameEvent?: string; valueMin?: number; valueMax?: number; effective?: string;
  /** Delta posts: the renamed event's series slug (its exports' filename prefix). */
  slug?: string;
  /** Set over what parseRestrictions read, for wording it misreads. */
  rules?: Record<string, unknown>;
  /** Restriction keys to remove. */
  drop?: string[];
  /** Why `rules` or `drop` is there; stored as restrictions.ruleNote. */
  ruleNote?: string;
}

/** Restriction keys a post states and the catalogue keeps (restrictions JSON). */
const RULE_KEYS = ["slots", "teamCap", "variantCap", "variantsAllowed", "teams", "bestOf", "cardTypes", "reRandom", "noLimitedEdition"] as const;
/** What a renamed event carries from the one it replaces on its slot: the format, not the theme. */
const CARRY_KEYS = ["teamCap", "variantCap", "variantsAllowed", "bestOf", "teams", "noLimitedEdition"] as const;
/** Bookkeeping from the previous post that this one replaces. */
const POST_KEYS = ["refreshText", "refreshedName", "refreshNote", "refreshFrom", "valueWindowFrom", "seededFrom", "carriedFrom"] as const;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The Chicago day an event first runs on or after `effective`: a weekly runs on the weekday its name opens with. */
function firstRun(name: string, effective: string): string {
  const wd = WEEKDAYS.findIndex((d) => new RegExp(`^${d}\\b`, "i").test(name.trim()));
  if (wd < 0) return effective;
  const t = new Date(`${effective}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + ((wd - t.getUTCDay() + 7) % 7));
  return t.toISOString().slice(0, 10);
}

/** Observed field size per slot, from the newest community dumps. */
function fieldSizes(): Map<number, number> {
  const out = new Map<number, number>();
  const dir = join(ROOT, "Tourney Data");
  for (const kind of ["tournaments", "drafts"] as const) {
    const newest = newestDumpFile(dir, kind);
    if (!newest) continue;
    const lines = readFileSync(join(dir, newest), "utf8").split(/\r?\n/).slice(2);
    for (const line of lines) {
      const cells = line.split(",");
      const n = Number(cells[0]);
      if (!Number.isFinite(n) || !cells[0]) continue;
      const slot = Math.floor(n / 10000);
      const field = cells.slice(3).filter((c) => c.trim()).length;
      if (field > (out.get(slot) ?? 0)) out.set(slot, field);
    }
  }
  return out;
}

async function main() {
  const refresh = JSON.parse(readFileSync(join(ROOT, "Tourney Data", FILE), "utf8"));
  const DELTA = refresh.delta === true;
  // New slots the post adds ("newTournaments": [{ slot, tier, name, text }]) go in their section as renames from nothing.
  for (const n of (refresh.newTournaments ?? []) as (Entry & { slot: number; tier: string; name: string })[]) {
    const { slot: nslot, tier: ntier, name: nname, ...rest } = n;
    (refresh[ntier] ??= {})[String(nslot)] ??= { ...rest, old: null, new: nname };
  }
  const slotMapPath = join(process.cwd(), "scripts/slot-map.json");
  const slotMapText = readFileSync(slotMapPath, "utf8");
  const slotMapRaw = JSON.parse(slotMapText);
  const slotSlug = new Map<number, string>(
    Object.entries(slotMapRaw).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [Number(k), v as string]),
  );
  const fields = fieldSizes();

  const parkNames = (await db.select({ name: parks.name }).from(parks)).map((p) => p.name);
  /**
   * The post's name for a park the table files under another: the 12-07 post's
   * "RingCentral Coliseum" is the Oakland Coliseum, "Heinsohn Park" is Heinsohn
   * Ballpark, and the table carries the year in "LA Wrigley Field 1961".
   */
  const PARK_ALIAS: Record<string, string[]> = {
    "RingCentral Coliseum": ["Ring Central Stadium", "Oakland Coliseum"], "Heinsohn Park": ["Heinsohn Ballpark"],
    "LA Wrigley Field": ["LA Wrigley Field 1961"], "Union Grounds": ["Union Ground (Brooklyn)"],
    // The table has the Braves' 1959 park under this name and the Brewers' 1970 one as "County Stadium".
    "1970 Milwaukee County Stadium": ["County Stadium"],
  };
  const resolvePark = (stadium: string | null) => {
    if (!stadium) return null;
    let bare = stadium.replace(/^\d{4}\s+/, "").trim();
    const alias = (PARK_ALIAS[stadium.trim()] ?? PARK_ALIAS[bare] ?? []).find((a) => parkNames.includes(a));
    if (alias) bare = alias;
    if (parkNames.includes(bare)) return bare;
    const hits = parkNames.filter((p) => p.includes(bare) || bare.includes(p));
    if (hits.length === 1) return hits[0];
    /**
     * Whitespace-blind last resort: the post writes "Great American Ball Park",
     * the parks table has "Great American Ballpark", and substring matching
     * misses on the space — leaving park_name null and the event with no park
     * factors at all, silently. Only accepted when exactly one park matches.
     */
    const sq = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
    const squashed = parkNames.filter((p) => sq(p) === sq(bare));
    return squashed.length === 1 ? squashed[0] : null;
  };

  const existing = await db.select({
    id: tournaments.id, name: tournaments.name, series: tournaments.series, slot: tournaments.slot, restrictions: tournaments.restrictions,
    retired: tournaments.retired, envYear: tournaments.envYear, stadium: tournaments.stadium, parkName: tournaments.parkName, dh: tournaments.dh,
    ratingsMin: tournaments.ratingsMin, ratingsMax: tournaments.ratingsMax, cardYearMin: tournaments.cardYearMin, cardYearMax: tournaments.cardYearMax,
    mode: tournaments.mode, entrants: tournaments.entrants,
  }).from(tournaments);
  // A live row, not a retired one, answers for its slot.
  existing.sort((a, b) => Number(!!b.retired) - Number(!!a.retired));
  const takenIds = new Set(existing.map((r) => r.id));
  const byName = new Map(existing.map((r) => [r.name.toLowerCase().trim(), r]));
  /**
   * tournaments.slot (catalogue-sync fills it from the dumps) is the join
   * that survives spelling: the dump titles "Daily PTCS 2 Iron Replay", the
   * post writes "PTCS 2 Iron Replay", and without the slot the two scripts
   * rename the same row back and forth. A restated slot updates its row;
   * a RENAMED slot updates its row only once the row already carries the new
   * name, otherwise it is a new tournament and is seeded.
   */
  const bySlot = new Map(existing.filter((r) => r.slot != null).map((r) => [r.slot!, r]));

  const inserts: (typeof tournaments.$inferInsert)[] = [];
  const updates: { id: number; name: string; set: Record<string, unknown> }[] = [];
  const retireIds: { id: number; name: string; replacedBy: string }[] = [];
  const deferred: string[] = [];
  const diffs: string[] = [];
  const slotMoves: { slot: number; old: string | null; oldName: string; slug: string; name: string }[] = [];
  const warnings: string[] = [];
  const fmt = (v: unknown) => (v == null ? "-" : typeof v === "object" ? JSON.stringify(v) : String(v));
  /** One line per changed field: "  envYear 1987 -> 2019". */
  const diffOf = (before: Record<string, unknown>, after: Record<string, unknown>, keys: string[]) =>
    keys.filter((k) => fmt(before[k]) !== fmt(after[k])).map((k) => `      ${k.padEnd(17)} ${fmt(before[k])}  ->  ${fmt(after[k])}`);
  const COLS = ["name", "series", "envYear", "stadium", "parkName", "dh", "ratingsMin", "ratingsMax", "cardYearMin", "cardYearMax", "mode", "entrants"];
  const RX = [...RULE_KEYS, "valueConfirmed", "notes", "formatSince"];

  for (const tier of TIERS) {
    for (const [slotStr, e] of Object.entries((refresh[tier] ?? {}) as Record<string, Entry>)) {
      const slot = Number(slotStr);
      // "192 Daily Diamond & Friends Slots is removed": nothing to seed or
      // update - pnpm retire flags the row.
      if (e.removed) continue;
      // "NO CHANGES" in the post: the row is already right, and running it
      // through the parser would rebuild restrictions from the word "NO
      // CHANGES" and wipe what is there.
      if (e.unchanged) continue;
      // A change the post says takes effect LATER. Applying it now would make
      // the catalogue describe a format that is not the one being played this
      // week, so the text is recorded and skipped until the date passes.
      // An `effective` date after --as-of holds an entry back whether or not it says `deferred`.
      if ((e.effective && e.effective > AS_OF) || (e.deferred && !e.effective)) { deferred.push(`${slot} ${(e.new ?? e.old)}`); continue; }
      // A slot restated again by a later section: the older entry is history.
      if ((e as { superseded?: string }).superseded) continue;
      const name = (e.new ?? e.old ?? "").trim();
      // A delta rename gets its own series: the old slug's exports are another event's play.
      const renamed = !!e.new && !e.sameEvent;
      const slug = (DELTA && renamed ? e.slug : null) ?? slotSlug.get(slot) ?? null;
      if (DELTA && renamed && !e.slug) warnings.push(`${slot} ${name}: a rename with no new slug keeps "${slug}", so the old event's play would count as its own`);
      /**
       * The post opens a renamed slot's blurb with its new name ("Daily Diamond
       * Star-Spangled Negro Leagues, All-Star and Negro League cards only"): the
       * rules are read from what follows it, so the name is not taken for a card
       * set, a cap ("Keeping it 100 Cap") or a park. The name still says the
       * years ("Daily Iron 1970-Present") and a numeric window ("Daily 95-101
       * Cap") when the rules don't.
       */
      const body = e.new && e.text.startsWith(e.new) ? e.text.slice(e.new.length).replace(/^\s*,\s*/, "") : e.text;
      const r = parseRestrictions(body);
      if (e.new) {
        const fromName = parseRestrictions(e.new);
        if (r.yearMin == null && r.yearMax == null) { r.yearMin = fromName.yearMin; r.yearMax = fromName.yearMax; }
        if (r.valueMin == null && r.valueMax == null) { r.valueMin = fromName.valueMin; r.valueMax = fromName.valueMax; }
      }
      Object.assign(r, e.rules ?? {});
      // The name carries the tier when the blurb does not restate it.
      const win = tierWindowFromName(name);
      // A hand override on the entry wins over both the blurb and the name —
      // for a name the tier parser reads wrongly ("Silver and Gold" caps at
      // Silver). Always paired with a `note` saying why.
      const ratingsMin = e.valueMin ?? r.valueMin ?? win?.min ?? null;
      let ratingsMax = e.valueMax ?? r.valueMax ?? win?.max ?? null;
      const derived = r.valueMin == null && r.valueMax == null && win != null;
      // "Daily Golden Age", "Daily Goldfather II": no tier WORD in the name, but
      // the post lists them under Gold. Take the section's ceiling and say so -
      // an "Open" or "& Friends" event is deliberately unwindowed and is left alone.
      let sectionCeiling = false;
      if (ratingsMax == null && win == null && SECTION_MAX[tier] != null && !/\bopen\b|&\s*friends/i.test(name)) {
        ratingsMax = SECTION_MAX[tier];
        sectionCeiling = true;
      }

      const extra: Record<string, unknown> = { slot, slug, refreshText: e.text, refreshedName: name };
      for (const k of ["slots", "teamCap", "variantCap", "variantsAllowed", "teams", "bestOf",
                       "cardTypes", "reRandom"] as const) if (r[k] != null) extra[k] = r[k];
      if (r.notes.length) extra.notes = r.notes;
      if (derived) extra.valueWindowFrom = `name: ${win!.basis}`;
      if (sectionCeiling) extra.valueWindowFrom = `refresh post section: ${tier} (name has no tier word - confirm on screen)`;
      if (e.note) extra.refreshNote = e.note;

      // Exact name first; then a UNIQUE containment either way, because the
      // refresh post and the databotai catalog spell some events differently
      // ("Daily Dank" vs "Daily Dank Iron"). Without this a naming difference
      // reads as a rename and seeds a duplicate row.
      const key = name.toLowerCase();
      const slotRow = bySlot.get(slot);
      // "Daily PTCS 2 Iron Replay" (dump) is "PTCS 2 Iron Replay" (post): the
      // new name is carried when one squashed spelling contains the other.
      const carries = (a: string, b: string) => { const x = squash(a), y = squash(b); return (x.includes(y) || y.includes(x)) && Math.min(x.length, y.length) / Math.max(x.length, y.length) >= 0.6; };
      /**
       * `sameEvent`: a rename that is NOT a replacement. A weekly is identified
       * by its slot — "Thursday Silver Spectacular" becoming "Thursday Silver
       * Only Spectacular" is the same Thursday Silver weekly with a new blurb.
       * Without this the row is retired and a new one seeded carrying the SAME
       * series slug, so two rows answer to `silverweekly` and the observed play
       * keyed to it (315k PA) no longer resolves to one tournament.
       */
      let hit = slotRow && (!e.new || e.sameEvent || carries(slotRow.name, name)) ? slotRow : byName.get(key);
      // Punctuation-blind equality next: the catalog's "PTCS 2 Iron Replay."
      // (trailing period) is the post's "PTCS 2 Iron Replay".
      if (!hit) hit = existing.find((r) => squash(r.name) === squash(name));
      // A RENAME is a different tournament on a reused slot: only a match on
      // the new name itself (the catalog already caught up) may update a row.
      // Containment would fold "Daily Low Diamond Only" into the old "Daily
      // Low Diamond" - and retire would then flag the row it just refreshed.
      if (!hit && !e.new) {
        const near = existing.filter((r) => {
          const n = r.name.toLowerCase().trim();
          if (!(n.includes(key) || key.includes(n))) return false;
          // The shorter name must be most of the longer one. Without this the
          // stray catalog row named just "low gold" swallows "Daily Low Gold
          // Only" AND "Daily High Silver-Low Gold Cap" as if both were it.
          return Math.min(n.length, key.length) / Math.max(n.length, key.length) >= 0.6;
        });
        if (near.length === 1) hit = near[0];
      }
      /**
       * A delta rename is a new tournament (below), built over the slot's live
       * event, never a restatement of whatever row the name matched. A row that
       * already carries the new name is an OLDER event of that name ("Daily
       * Silver Cap", 559, retired at the 09 refresh): its id is reused so the
       * catalogue holds one row per name, but none of its rules are.
       */
      let reuse: typeof hit;
      if (DELTA && renamed && hit) {
        reuse = squash(hit.name) === squash(name) && !(hit.slot === slot && !hit.retired) ? hit : undefined;
        hit = undefined;
      }
      const effective = e.effective ?? AS_OF;
      const windowStated = (e.valueMin ?? r.valueMin) != null || (e.valueMax ?? r.valueMax) != null;
      if (DELTA && hit) {
        const before = { ...hit } as Record<string, unknown>;
        const old = { ...((hit.restrictions as Record<string, unknown> | null) ?? {}) };
        delete old.previousFormat;
        const next: Record<string, unknown> = { ...old };
        for (const k of POST_KEYS) delete next[k];
        for (const k of e.drop ?? []) delete next[k];
        for (const k of RULE_KEYS) if (r[k] != null) next[k] = r[k];
        // "including Live cards": the set rule is lifted, not replaced.
        if (Array.isArray(r.cardTypes) && !r.cardTypes.length) delete next.cardTypes;
        // A stated variant cap answers the old "variants off"; "Variants on" with no cap is no cap (the post writes "Variant Cap N" when there is one).
        if (r.variantCap != null && r.variantsAllowed == null && next.variantsAllowed === false) delete next.variantsAllowed;
        if (r.variantsAllowed === true && r.variantCap == null) delete next.variantCap;
        const reStated = r.reYear != null || r.reRandom != null || r.notes.includes("default RE") || r.notes.includes("random RE");
        const staleNote = (n: unknown) => (reStated && /^(default|random) RE$/.test(String(n))) || (r.park != null && n === "random park");
        /**
         * L.J.'s confirmations ("2026-09-25 confirmed by L.J.: … 1987 RE, 1977
         * Kingdome") and a catalogue:set `text` describe the format this post
         * replaces: kept, they would show as "On file from L.J." over the new
         * rules. They stay readable under previousFormat.
         */
        delete next.text; delete next.textFrom;
        const notes = [...r.notes, ...((Array.isArray(old.notes) ? old.notes : []) as unknown[]).filter((n) => !staleNote(n) && !isHandNote(n) && !r.notes.includes(n as string))];
        if (notes.length) next.notes = notes; else delete next.notes;
        const nameChanged = !!e.sameEvent && hit.name !== name;
        // A window the post states, or a renamed tier, replaces one L.J. confirmed for the old format.
        if (windowStated || nameChanged) delete next.valueConfirmed;
        Object.assign(next, { slot, slug, refreshText: e.text, refreshedName: name, refreshFrom: `${FILE} (delta, effective ${effective})` });
        if (e.note) next.refreshNote = e.note;
        if (e.ruleNote) next.ruleNote = e.ruleNote; else delete next.ruleNote;
        next.formatSince = firstRun(name, effective);
        next.formatSinceFrom = `${FILE}: the post's changes run from ${effective}`;
        next.previousFormat = {
          changedOn: effective, envYear: hit.envYear, stadium: hit.stadium, dh: hit.dh,
          ratingsMin: hit.ratingsMin, ratingsMax: hit.ratingsMax, cardYearMin: hit.cardYearMin, cardYearMax: hit.cardYearMax, restrictions: old,
        };
        const set: Record<string, unknown> = { restrictions: next, slot, retired: false };
        if (nameChanged) set.name = name;
        if (windowStated) { set.ratingsMin = e.valueMin ?? r.valueMin ?? null; set.ratingsMax = e.valueMax ?? r.valueMax ?? null; }
        else if (nameChanged && win) { set.ratingsMin = win.min; set.ratingsMax = win.max; next.valueWindowFrom = `name: ${win.basis}`; }
        if (r.yearMin != null || r.yearMax != null) { set.cardYearMin = r.yearMin; set.cardYearMax = r.yearMax; }
        if (r.reYear != null) set.envYear = r.reYear;
        else if (reStated) set.envYear = null;
        if (r.park != null) { set.stadium = r.park; set.parkName = resolvePark(r.park); if (!set.parkName) warnings.push(`${slot} ${name}: park "${r.park}" is not in the parks table`); }
        if (r.dh != null) set.dh = r.dh;
        if (r.teams != null) set.entrants = r.teams;
        if (r.bestOf != null) set.mode = `BO${r.bestOf}`;
        if (slug && !hit.series) set.series = slug;
        updates.push({ id: hit.id, name, set });
        const after = { ...before, ...set };
        diffs.push(`  ${String(hit.id).padStart(8)}  ${slot} ${name}  (restated; format from ${next.formatSince})\n    post: ${e.text}` +
          (e.note ? `\n    note: ${e.note}` : "") + "\n" +
          [...diffOf(before, after, COLS), ...diffOf(old, next, RX as unknown as string[])].join("\n"));
        continue;
      }
      if (hit) {
        if (e.new && !e.sameEvent) for (const other of existing) {
          if (other.slot === slot && other.id !== hit.id && !carries(other.name, name)) retireIds.push({ id: other.id, name: other.name, replacedBy: name });
        }
        // A value window L.J. confirmed (catalogue:set --value) stands unless
        // the post states one: an inference from the name or the section
        // doesn't replace it.
        const confirmed = typeof (hit.restrictions as Record<string, unknown> | null)?.valueConfirmed === "string";
        const stated = (e.valueMin ?? r.valueMin) != null || (e.valueMax ?? r.valueMax) != null;
        const keepWindow = confirmed && !stated;
        const fresh = { ...extra };
        if (keepWindow) delete fresh.valueWindowFrom;
        // Card-set rules and notes set by hand survive a post that does not state them.
        const set: Record<string, unknown> = { restrictions: keepHandRules(hit.restrictions, fresh), slot };
        /**
         * Only a `sameEvent` rename rewrites the NAME. Every other update
         * leaves it alone on purpose: the post and the databotai catalog spell
         * some events differently ("PTCS 2 Iron Replay" vs "Daily PTCS 2 Iron
         * Replay"), and writing the post's spelling here would have this script
         * and catalogue:sync rename the same row back and forth forever.
         */
        if (e.sameEvent && hit.name !== name) set.name = name;
        if (ratingsMin != null && !keepWindow) set.ratingsMin = ratingsMin;
        if (ratingsMax != null && !keepWindow) set.ratingsMax = ratingsMax;
        if (r.yearMin != null) set.cardYearMin = r.yearMin;
        if (r.yearMax != null) set.cardYearMax = r.yearMax;
        if (r.reYear != null) set.envYear = r.reYear;
        // "Default RE" is a change too: the old fixed year must not survive it.
        else if (r.notes.includes("default RE")) set.envYear = null;
        if (r.park != null) { set.stadium = r.park; set.parkName = resolvePark(r.park); }
        if (r.dh != null) set.dh = r.dh;
        if (r.teams != null) set.entrants = r.teams;
        if (r.bestOf != null) set.mode = `BO${r.bestOf}`;
        if (slug && !hit.series) set.series = slug;
        set.retired = false;   // it is the CURRENT name, so it is a live event
        updates.push({ id: hit.id, name, set });
        continue;
      }
      // A rename on a slot that still carries a live row under the OLD name:
      // that row is the retired tournament, not a second live one.
      /**
       * Only a rename replaces the slot's live event. A slot the post ADDS
       * (newTournaments, no `old`) replaces nothing: 200 Deadball Quick Slots
       * shares its number with the live Perfect Draft quick (9100200, drafts
       * use 200-264), which stays until the game shows it gone.
       */
      const live = e.old ? existing.find((o) => o.slot === slot && !o.retired && !carries(o.name, name)) ?? null : null;
      if (e.new && e.old) for (const other of existing) {
        const onSlot = other.slot === slot && !carries(other.name, name);
        // A live row under the old name with no slot ("Low Gold Quick", 511, L.J.'s 10-20 rules) is the same old event.
        const oldName = other.slot == null && squash(other.name) === squash(e.old);
        if ((onSlot || oldName) && !other.retired && other.id !== reuse?.id) retireIds.push({ id: other.id, name: other.name, replacedBy: name });
      }
      if (DELTA) {
        let id = reuse?.id ?? ID_BASE + slot;
        if (!reuse) for (let k = 1; takenIds.has(id); k++) id = ID_BASE + 10_000 * k + slot;
        takenIds.add(id);
        const base = (live?.restrictions as Record<string, unknown> | null) ?? {};
        const rx: Record<string, unknown> = {};
        const carried: string[] = [];
        for (const k of CARRY_KEYS) if (base[k] != null) { rx[k] = base[k]; carried.push(k); }
        for (const k of RULE_KEYS) if (r[k] != null) rx[k] = r[k];
        if (Array.isArray(r.cardTypes) && !r.cardTypes.length) delete rx.cardTypes;
        if (r.variantCap != null && r.variantsAllowed == null && rx.variantsAllowed === false) delete rx.variantsAllowed;
        if (r.variantsAllowed === true && r.variantCap == null) delete rx.variantCap;
        const reStated = r.reYear != null || r.reRandom != null || r.notes.includes("default RE") || r.notes.includes("random RE");
        const envYear = r.reYear ?? (reStated ? null : live?.envYear ?? null);
        const notes = [...r.notes];
        if (!reStated && Array.isArray(base.notes)) for (const n of base.notes) if (/^(default|random) RE$/.test(String(n)) && !notes.includes(n)) notes.push(n);
        if (notes.length) rx.notes = notes;
        const stadium = r.park ?? live?.stadium ?? null;
        const parkName = r.park != null ? resolvePark(r.park) : live?.parkName ?? null;
        if (r.park != null && !parkName) warnings.push(`${slot} ${name}: park "${r.park}" is not in the parks table`);
        let ratingsMin = e.valueMin ?? r.valueMin ?? win?.min ?? null;
        let ratingsMax = e.valueMax ?? r.valueMax ?? win?.max ?? (win == null && SECTION_MAX[tier] != null && !/\bopen\b|&\s*friends/i.test(name) ? SECTION_MAX[tier] : null);
        // An untiered event replacing an untiered one ("Daily Live Plus" 40-105 becoming
        // "Daily 1920-69") keeps the old all-values window: the post names no tier for either.
        const openCarry = !windowStated && win == null && ratingsMax == null && live != null && tierWindowFromName(live.name) == null
          && (live.ratingsMin != null || live.ratingsMax != null);
        if (openCarry) { ratingsMin = live!.ratingsMin; ratingsMax = live!.ratingsMax; }
        for (let i = carried.length - 1; i >= 0; i--) if (rx[carried[i]] == null || r[carried[i] as keyof typeof r] != null) carried.splice(i, 1);
        Object.assign(rx, {
          slot, slug, refreshText: e.text, refreshedName: name, refreshFrom: `${FILE} (delta, effective ${effective})`,
          seededFrom: FILE, formatSince: firstRun(name, effective), formatSinceFrom: `${FILE}: a new event from ${effective}`,
        });
        if (live) { rx.carriedFrom = { id: live.id, name: live.name, keys: carried, columns: "envYear, stadium, DH, mode and field size unless the post states them" }; if (live.series) rx.replacesSeries = live.series; }
        if (windowStated) rx.valueWindowFrom = "post"; else if (win) rx.valueWindowFrom = `name: ${win.basis}`;
        else if (openCarry) rx.valueWindowFrom = `carried: no tier in the name, as ${live!.name} had it (${live!.ratingsMin}-${live!.ratingsMax})`;
        else if (ratingsMax != null) rx.valueWindowFrom = `refresh post section: ${tier} (name has no tier word - confirm on screen)`;
        if (e.note) rx.refreshNote = e.note;
        if (e.ruleNote) rx.ruleNote = e.ruleNote;
        const row = {
          id, slot, name,
          envYear,
          mode: r.bestOf ? `BO${r.bestOf}` : live?.mode ?? null,
          stadium, parkName,
          dh: r.dh ?? live?.dh ?? null,
          entrants: r.teams ?? live?.entrants ?? fields.get(slot) ?? null,
          ratingsMin, ratingsMax,
          cardYearMin: r.yearMin, cardYearMax: r.yearMax,
          series: slug, isDraft: false, restrictions: rx,
        };
        inserts.push(row);
        if (e.slug) slotMoves.push({ slot, old: slotSlug.get(slot) ?? null, oldName: live?.name ?? e.old ?? "", slug: e.slug, name });
        const before = (live ?? {}) as Record<string, unknown>;
        diffs.push(`  ${String(id).padStart(8)}  ${slot} ${name}  (NEW${reuse ? `, reusing the id of an older row of this name` : ""}, replaces ${live ? `${live.id} ${live.name}` : "nothing"}; carries ${carried.join(", ") || "no rule keys"})\n    post: ${e.text}` +
          (e.note ? `\n    note: ${e.note}` : "") + "\n" +
          [...diffOf(before, row as unknown as Record<string, unknown>, COLS), ...diffOf(base, rx, RX as unknown as string[])].join("\n"));
        continue;
      }
      inserts.push({
        id: ID_BASE + slot,
        slot,
        name,
        envYear: r.reYear,
        mode: r.bestOf ? `BO${r.bestOf}` : null,
        stadium: r.park,
        parkName: resolvePark(r.park),
        dh: r.dh,
        entrants: r.teams ?? fields.get(slot) ?? null,
        ratingsMin, ratingsMax,
        cardYearMin: r.yearMin, cardYearMax: r.yearMax,
        series: slug,
        isDraft: false,
        restrictions: { ...extra, seededFrom: FILE },
      });
    }
  }

  console.log(`${FILE}${DELTA ? " (delta post)" : ""}, as of ${AS_OF}: ${updates.length} existing rows refreshed, ${inserts.length} seeded, ${retireIds.length} replaced rows retired${DRY ? " (dry run)" : ""}\n`);
  /**
   * Before the first write, every row this run touches (updated, retired, or
   * reused for a rename) is saved whole, so an apply can be read back or undone.
   */
  if (!DRY) {
    const ids = [...new Set([...updates.map((u) => u.id), ...retireIds.map((r) => r.id), ...inserts.map((i) => i.id!)])];
    const before = ids.length ? (await db.execute(sql`select * from tournaments where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`)).rows : [];
    const out = join(ROOT, "Docs/Archive", `tournaments-before-${FILE.replace(/\.json$/, "")}-${chicagoDay(new Date())}.json`);
    writeFileSync(out, JSON.stringify({ file: FILE, asOf: AS_OF, savedAt: new Date().toISOString(), rows: before }, null, 1));
    console.log(`Saved the ${before.length} rows this run changes to ${out}\n`);
  }
  if (warnings.length) { console.log(`CHECK (${warnings.length}):`); for (const w of warnings) console.log(`    ${w}`); console.log(""); }
  if (SHOW && diffs.length) { console.log("OLD -> NEW, event by event:"); for (const d of diffs) console.log(d + "\n"); }
  if (deferred.length) {
    console.log(`HELD BACK — the post says these change only after this week (${deferred.length}):`);
    for (const d of deferred) console.log(`    ${d}`);
    console.log("  Their new text is in the refresh json under `deferred`; clear the flag when the date passes.\n");
  }
  for (const r of retireIds) {
    console.log(`  retire ${String(r.id).padStart(8)}  ${r.name.slice(0, 36).padEnd(38)} -> replaced by ${r.replacedBy}`);
    if (!DRY) await db.execute(sql`update tournaments set retired = true, restrictions = coalesce(restrictions, '{}'::jsonb) || ${JSON.stringify({ replacedBy: r.replacedBy })}::jsonb, updated_at = now() where id = ${r.id}`);
  }
  const show = (id: number, name: string, min: unknown, max: unknown, extra: Record<string, unknown>) =>
    console.log(`  ${String(id).padStart(8)}  ${name.slice(0, 36).padEnd(38)} ` +
      `val ${String(min ?? 40)}-${String(max ?? "none")}`.padEnd(16) +
      `${extra.valueWindowFrom ? "(from name) " : ""}series=${extra.slug ?? "—"}`);

  if (inserts.length) {
    console.log("SEEDED — no catalog row carried this name:");
    for (const row of inserts) show(row.id!, row.name, row.ratingsMin, row.ratingsMax, row.restrictions as Record<string, unknown>);
    if (!DRY) {
      await db.insert(tournaments).values(inserts).onConflictDoUpdate({
        target: tournaments.id,
        set: {
          name: sql`excluded.name`, envYear: sql`excluded.env_year`, mode: sql`excluded.mode`,
          stadium: sql`excluded.stadium`, parkName: sql`excluded.park_name`, dh: sql`excluded.dh`,
          entrants: sql`excluded.entrants`,
          ratingsMin: sql`excluded.ratings_min`, ratingsMax: sql`excluded.ratings_max`,
          cardYearMin: sql`excluded.card_year_min`, cardYearMax: sql`excluded.card_year_max`,
          series: sql`excluded.series`, restrictions: sql`excluded.restrictions`, slot: sql`excluded.slot`,
          retired: sql`false`, updatedAt: sql`now()`,
        },
      });
    }
  }
  const jsonOut = argOf("--json");
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ file: FILE, asOf: AS_OF, updates, inserts, retire: retireIds, slotMoves }, null, 1));
  if (slotMoves.length) {
    console.log(`\nslot-map.json: ${slotMoves.length} renamed slots move to their new slug${DRY ? " (not written: dry run)" : ""}`);
    for (const m of slotMoves) console.log(`    ${m.slot}  ${m.old ?? "-"} -> ${m.slug}   (${m.name})`);
    if (!DRY) writeFileSync(slotMapPath, movedSlotMap(slotMapText, slotMoves, FILE));
  }
  if (updates.length) {
    console.log("\nUPDATED from the refresh post:");
    for (const u of updates) show(u.id, u.name, u.set.ratingsMin, u.set.ratingsMax, u.set.restrictions as Record<string, unknown>);
    if (!DRY) for (const u of updates) {
      await db.update(tournaments).set({ ...u.set, updatedAt: sql`now()` }).where(sql`${tournaments.id} = ${u.id}`);
    }
  }
  process.exit(0);
}

/**
 * slot-map.json with each renamed slot pointing at its new slug, and the old
 * one kept under _cutover.renames (the filer's alias for back-filing an old
 * export). The file's own key order is kept: JSON.parse would put the numeric
 * slot keys first.
 */
function movedSlotMap(text: string, moves: { slot: number; old: string | null; oldName: string; slug: string; name: string }[], file: string): string {
  const obj = JSON.parse(text) as Record<string, unknown>;
  const order = [...text.matchAll(/^ "([^"]+)":/gm)].map((m) => m[1]);
  const cut = (obj._cutover ??= {}) as Record<string, unknown>;
  const renames = (cut.renames ??= {}) as Record<string, unknown>;
  for (const m of moves) {
    const prev = renames[String(m.slot)];
    renames[String(m.slot)] = { old: m.old, oldName: m.oldName, new: m.slug, newName: m.name, lastOldRun: null, firstNewRun: null, note: `from Tourney Data/${file}`, ...(prev ? { previous: prev } : {}) };
    obj[String(m.slot)] = m.slug;
    if (!order.includes(String(m.slot))) order.push(String(m.slot));
  }
  cut.refresh = `${String(cut.refresh ?? "")}; ${file}: ${moves.map((m) => m.slot).join("/")} renamed`;
  return "{\n" + order.map((k) => ` ${JSON.stringify(k)}: ${JSON.stringify(obj[k], null, 1).replace(/\n/g, "\n ")}`).join(",\n") + "\n}";
}

main().catch((e) => { console.error(e); process.exit(1); });
