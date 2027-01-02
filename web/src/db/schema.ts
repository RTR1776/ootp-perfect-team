/**
 * Postgres schema for the OOTP Perfect Team app (Drizzle ORM).
 *
 * Design notes worth keeping in mind before changing anything here:
 *
 * 1. `cards` is the universe, keyed by OOTP's own Card ID. Ratings live in a
 *    JSONB blob rather than 90 columns — we filter and sort on tier / position /
 *    era / value, and read individual ratings only on a card page or in the
 *    projector, so indexing them is not worth the schema churn every time OOTP
 *    adds a column.
 *
 * 2. `cardSnapshots` is append-only. Every pt_card_list upload writes a new row
 *    per card, which gives price history and ownership history for free. This
 *    is the main reason for a real database instead of static JSON.
 *
 * 3. Ownership is split deliberately: `cardSnapshots.owned` is copies of the
 *    BASE card (from the shop list) and `collectionCards.isVariant` is whether
 *    the boosted VARIANT is owned (from the collection export). The shop list
 *    cannot tell you the second thing. Any "what do I own" query needs both.
 */

import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Uploads                                                             */
/* ------------------------------------------------------------------ */

export const uploads = pgTable("uploads", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // shop_list | collection | standings | results
  filename: text("filename").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).defaultNow().notNull(),
  rowCount: integer("row_count"),
  /** Parser stats + warnings, kept so a bad ingest can be diagnosed later. */
  report: jsonb("report").$type<Record<string, unknown>>(),
});

/* ------------------------------------------------------------------ */
/* Cards                                                               */
/* ------------------------------------------------------------------ */

export const cards = pgTable(
  "cards",
  {
    cardId: integer("card_id").primaryKey(),
    title: text("title").notNull(),
    name: text("name").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    nickName: text("nick_name"),

    tier: text("tier").notNull(), // Iron..Perfect
    cardValue: integer("card_value").notNull(),
    position: text("position").notNull(), // P, C, 1B..RF, DH
    pitcherRole: text("pitcher_role"), // SP | RP | CL | null
    isPitcher: boolean("is_pitcher").notNull(),
    bats: text("bats"),
    throws: text("throws"),

    year: integer("year"),
    eraCode: integer("era_code"),
    eraLabel: text("era_label"),
    team: text("team"),
    franchise: text("franchise"),
    series: text("series"),
    badge: text("badge"),
    cardType: integer("card_type"),
    cardSubType: text("card_sub_type"),
    brefId: text("bref_id"),
    releasedOn: date("released_on"),

    ratings: jsonb("ratings").$type<Record<string, number>>().notNull(),

    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("cards_tier_pos_idx").on(t.tier, t.position),
    index("cards_era_idx").on(t.eraCode),
    index("cards_value_idx").on(t.cardValue),
    index("cards_name_idx").on(t.name),
  ],
);

/** Append-only price + ownership history, one row per card per upload. */
export const cardSnapshots = pgTable(
  "card_snapshots",
  {
    uploadId: integer("upload_id")
      .notNull()
      .references(() => uploads.id, { onDelete: "cascade" }),
    cardId: integer("card_id")
      .notNull()
      .references(() => cards.cardId, { onDelete: "cascade" }),
    capturedAt: timestamp("captured_at", { withTimezone: true }).defaultNow().notNull(),

    /** Copies of the base card owned. 0 = not owned. */
    owned: integer("owned").notNull().default(0),
    /** Highest bid — what you receive selling instantly. */
    buyOrderHigh: integer("buy_order_high"),
    /** Lowest ask — what you pay buying instantly. */
    sellOrderLow: integer("sell_order_low"),
    /** Fair market value. */
    last10: integer("last10"),
    /** Variant listing — a separate, much pricier market. 0/null = none listed. */
    last10Variant: integer("last10_variant"),
    missionValue: integer("mission_value"),
    limit: integer("limit"),
    packs: integer("packs"),
  },
  (t) => [
    primaryKey({ columns: [t.uploadId, t.cardId] }),
    index("snap_card_time_idx").on(t.cardId, t.capturedAt),
  ],
);

/**
 * The collection export, matched to card ids by rating fingerprint.
 * Carries the two things the shop list cannot: variant ownership and the
 * active-roster flag.
 */
export const collectionCards = pgTable(
  "collection_cards",
  {
    id: serial("id").primaryKey(),
    uploadId: integer("upload_id")
      .notNull()
      .references(() => uploads.id, { onDelete: "cascade" }),
    cardId: integer("card_id").references(() => cards.cardId, { onDelete: "set null" }),

    name: text("name").notNull(),
    pos: text("pos"),
    cardValue: integer("card_value"),
    isVariant: boolean("is_variant").notNull().default(false),
    isActive: boolean("is_active"),
    released: text("released"),

    /** 0 for a clean base-card match; ~6-9 for a variant; higher = suspect. */
    matchDistance: real("match_distance"),
    matchQuality: text("match_quality"), // exact | variant | fuzzy | unmatched
    /** Actual ratings on this owned copy; preserves exported variant boosts. */
    ratings: jsonb("ratings").$type<Record<string, number>>(),
  },
  (t) => [
    index("collection_card_idx").on(t.cardId),
    index("collection_upload_idx").on(t.uploadId),
  ],
);

/* ------------------------------------------------------------------ */
/* Tournament contexts (from OOTP26 Historic Tourney_Draft List.xlsx)   */
/* ------------------------------------------------------------------ */

export const contexts = pgTable(
  "contexts",
  {
    id: text("id").primaryKey(), // slug, e.g. "daily-silver-friends-deadball-slots"
    name: text("name").notNull(),
    family: text("family").notNull(), // season | tournament | draft
    tierTag: text("tier_tag"), // Silver, Gold, ... as it feeds standings

    /** Roster legality rules. */
    valueCeiling: integer("value_ceiling"),
    valueFloor: integer("value_floor"),
    teamCap: integer("team_cap"),
    /** Max boosted variant cards allowed. 0 = variants banned outright. */
    variantCap: integer("variant_cap"),
    dh: boolean("dh"),
    eraMin: integer("era_min"),
    eraMax: integer("era_max"),
    /** Run-environment year the sim uses, vs modern. */
    reYear: integer("re_year"),
    mode: text("mode"), // Bo7, Bo5F7, ...
    fieldSize: integer("field_size"),
    /** live / unsung / snapshot / nel / fl / legend / hh / allstar / rookie flags. */
    eligibility: jsonb("eligibility").$type<Record<string, boolean>>(),
    prize: text("prize"),
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("contexts_family_idx").on(t.family)],
);

/* ------------------------------------------------------------------ */
/* PTCS tracking                                                       */
/* ------------------------------------------------------------------ */

export const periods = pgTable("periods", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(), // "PTCS 6"
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  /** Per-category qualifying targets. Estimated until standings land. */
  targets: jsonb("targets").$type<Record<string, number>>(),
  targetsAreOfficial: boolean("targets_are_official").notNull().default(false),
});

/**
 * One row per tournament entry that resolved. Points are stored per category
 * because a single event can feed two or three, each receiving the full amount.
 */
export const results = pgTable(
  "results",
  {
    id: serial("id").primaryKey(),
    periodId: integer("period_id")
      .notNull()
      .references(() => periods.id, { onDelete: "cascade" }),
    /**
     * OOTP's per-instance event id, parsed from "(1900080)" in the name.
     * THE dedup key — ids increment by one per day per event, so the same
     * tournament on consecutive days has different ids. Unique so a re-uploaded
     * overlapping screenshot cannot double-count.
     */
    eventId: integer("event_id"),
    occurredOn: date("occurred_on").notNull(),
    name: text("name").notNull(),
    standingsTag: text("standings_tag"),
    categories: jsonb("categories").$type<string[]>().notNull(),
    fieldSize: integer("field_size"),
    placement: text("placement"),
    eliminated: boolean("eliminated").notNull().default(false),
    /** Points awarded to EACH listed category. */
    points: integer("points").notNull().default(0),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("results_event_idx").on(t.eventId),
    index("results_period_date_idx").on(t.periodId, t.occurredOn),
  ],
);

/**
 * The official standings exports — real point lines, not estimates.
 *
 * CAREFUL: a standings export is a snapshot as of the moment it was downloaded,
 * NOT the final result for the period named in its filename. The PTCS 5 files
 * are named "period 5 (weeks 18-21) - jul 06th till aug 02nd" but were exported
 * on Jul 28, five days before the period closed — verified by matching all
 * eight files against the rank/points L.J. recorded in PTCS5 Tracker.xlsx.
 *
 * So `capturedOn` is load-bearing: cutoffs read off a mid-period file understate
 * the final line, and the linear projection (line × totalDays / elapsedDays)
 * needs the elapsed days to be measured from this date, not from the filename.
 * Treat a cutoff as final only when capturedOn is at or after the period end.
 */
export const standings = pgTable(
  "standings",
  {
    id: serial("id").primaryKey(),
    uploadId: integer("upload_id")
      .notNull()
      .references(() => uploads.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    period: integer("period"),
    weeks: text("weeks"),
    /** Date the export was taken. Defaults to the upload date. */
    capturedOn: date("captured_on"),
    rank: integer("rank").notNull(),
    user: text("user").notNull(),
    team: text("team"),
    points: integer("points").notNull(),
    played: integer("played"),
  },
  (t) => [index("standings_cat_rank_idx").on(t.category, t.period, t.rank)],
);

/**
 * Per-day, per-category point totals.
 *
 * This exists because the PTCS 6 history that predates the app lives in a
 * spreadsheet as day × category totals with free-text notes — there are no
 * per-event rows and, critically, no event ids. Writing that into `results`
 * would mean inventing event ids, which are the dedupe key, so a later upload
 * of the same day could not be recognised as an overlap.
 *
 * `results` stays the per-event ledger for anything entered through the app.
 * A day should be represented by ONE of the two, never both — the tracker sums
 * across both sources and would otherwise double count. `source` records which
 * path a day came in by so that conflict can be detected and shown.
 */
export const dailyTotals = pgTable(
  "daily_totals",
  {
    id: serial("id").primaryKey(),
    periodId: integer("period_id")
      .notNull()
      .references(() => periods.id, { onDelete: "cascade" }),
    occurredOn: date("occurred_on").notNull(),
    category: text("category").notNull(),
    points: integer("points").notNull().default(0),
    /** The day's free-text log line. Kept whole — it is the only record of which events fired. */
    note: text("note"),
    source: text("source").notNull().default("import"), // import | manual
  },
  (t) => [
    // Re-running the importer overwrites rather than duplicates.
    uniqueIndex("daily_totals_day_cat_idx").on(t.periodId, t.occurredOn, t.category),
  ],
);

/**
 * Championship-ladder finishes — a separate scoring system from the above —
 * and the other PTWC inputs entered on /qualifying (lib/qualifying-load):
 * standing "league" is a league season's final place (event "League",
 * berth = the league, occurred_on = the week's Sunday, placement = the place),
 * standing "live" is the PT Live leaderboard total (points = raw points).
 */
export const ptcsFinishes = pgTable("ptcs_finishes", {
  id: serial("id").primaryKey(),
  event: text("event").notNull(), // "PTCS 5" | "PTMS 3" | "League" | "PT Live"
  occurredOn: date("occurred_on"),
  berth: text("berth"), // which category berth was played; the league for a league row
  standing: text("standing").notNull(), // tournament | perfect_draft | league | live
  placement: text("placement").notNull(),
  points: integer("points").notNull(),
});

/* ------------------------------------------------------------------ */
/* Rosters                                                             */
/* ------------------------------------------------------------------ */

export const rosters = pgTable("rosters", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  /** The databotai tournament this roster was built for (nullable — legacy rosters predate it). */
  tournamentId: integer("tournament_id"),
  contextId: text("context_id").references(() => contexts.id, { onDelete: "set null" }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const rosterSlots = pgTable(
  "roster_slots",
  {
    id: serial("id").primaryKey(),
    rosterId: integer("roster_id")
      .notNull()
      .references(() => rosters.id, { onDelete: "cascade" }),
    cardId: integer("card_id")
      .notNull()
      .references(() => cards.cardId, { onDelete: "cascade" }),
    slot: text("slot").notNull(), // C, 1B, ..., SP1..SP4, RP1..RP5, BENCH
    lineupOrder: integer("lineup_order"),
    /** Which platoon lineup this slot belongs to. */
    versusHand: text("versus_hand"), // L | R | both
    /** Denormalised so a saved roster survives a variant being sold. */
    useVariant: boolean("use_variant").notNull().default(false),
  },
  (t) => [index("roster_slots_roster_idx").on(t.rosterId)],
);

/* ------------------------------------------------------------------ */
/* League seasons                                                      */
/* ------------------------------------------------------------------ */

/**
 * One uploaded league export = one snapshot: a league (PEL, HD450…), a split
 * (all / vL / vR), and when it was captured. The stint rows hang off it.
 *
 * Snapshots are append-only like card snapshots — uploading next week's PEL
 * file alongside this week's is what makes churn and meta drift measurable.
 */
export const leagueSnapshots = pgTable(
  "league_snapshots",
  {
    id: serial("id").primaryKey(),
    uploadId: integer("upload_id")
      .notNull()
      .references(() => uploads.id, { onDelete: "cascade" }),
    league: text("league").notNull(), // PEL | HD450 | ...
    split: text("split").notNull().default("all"), // all | vL | vR
    /** Which week of play the export covers — supplied on upload, defaults to today. */
    capturedOn: date("captured_on").notNull(),
    /**
     * Run environment the season was played in. Leagues default to 2010; a
     * THEME WEEK overrides it (HD451 ran 1989 the week of 2026-09-20). Anything
     * that pools weeks — split:check, meta percentiles, curve work — must filter
     * on this or it fits one environment's rates on another's.
     */
    envYear: integer("env_year").notNull().default(2010),
    teams: integer("teams").notNull().default(0),
    rows: integer("rows").notNull().default(0),
  },
  (t) => [index("league_snap_idx").on(t.league, t.split, t.capturedOn)],
);

/**
 * One row per card per team per snapshot — the atom of the meta analysis.
 * Ratings and the stat line ride in JSONB: the analytics layer consumes them
 * whole, and OOTP adds columns often enough that pinning them would churn.
 */
export const leagueStints = pgTable(
  "league_stints",
  {
    id: serial("id").primaryKey(),
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => leagueSnapshots.id, { onDelete: "cascade" }),
    cid: integer("cid"),
    name: text("name").notNull(),
    pos: text("pos").notNull(),
    org: text("org").notNull(),
    /** CG | HOTL | GH | … — the coordinated groups that outperform. Null = solo. */
    clan: text("clan"),
    isFreeAgent: boolean("is_free_agent").notNull().default(false),
    isPitcher: boolean("is_pitcher").notNull().default(false),
    val: integer("val"),
    tier: text("tier"),
    isVariant: boolean("is_variant").notNull().default(false),
    cardYear: integer("card_year"),
    pa: integer("pa").notNull().default(0),
    /** Decimal innings — thirds already converted at ingest. */
    ip: real("ip").notNull().default(0),
    use: real("use").notNull().default(0),
    war: real("war").notNull().default(0),
    ratings: jsonb("ratings").$type<Record<string, number>>().notNull(),
    stats: jsonb("stats").$type<Record<string, number>>().notNull(),
  },
  (t) => [
    index("league_stints_snap_idx").on(t.snapshotId),
    index("league_stints_org_idx").on(t.snapshotId, t.org),
    index("league_stints_cid_idx").on(t.cid),
  ],
);

/* ------------------------------------------------------------------ */
/* Tournament catalog (crawled from databotai)                         */
/* ------------------------------------------------------------------ */

/**
 * Park factors from reference/ballparks.csv — one row per park variant
 * ("1919 Fenway Park" and "2023 Fenway Park" are different parks).
 */
export const parks = pgTable("parks", {
  name: text("name").primaryKey(),
  team: text("team"),
  avgL: real("avg_l"),
  avgR: real("avg_r"),
  hrL: real("hr_l"),
  hrR: real("hr_r"),
  b2: real("b2"),
  b3: real("b3"),
});

/**
 * One row per tournament as databotai knows it. `series` is the slug that
 * L.J.'s per-tourney stat exports use as their filename prefix
 * (earlygold_125.csv → "earlygold"), which is how observed stats join in.
 */
export const tournaments = pgTable("tournaments", {
  /** databotai's tournament id (the /<id>/ page). */
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  envYear: integer("env_year"),
  mode: text("mode"),
  stadium: text("stadium"),
  /** Stadium with its leading year stripped, matched into parks.name. */
  parkName: text("park_name"),
  fee: text("fee"),
  dh: boolean("dh"),
  entrants: integer("entrants"),
  ratingsMin: integer("ratings_min"),
  ratingsMax: integer("ratings_max"),
  cardYearMin: integer("card_year_min"),
  cardYearMax: integer("card_year_max"),
  simRuns: integer("sim_runs"),
  series: text("series"),
  /**
   * The PT slot: the first three digits of every event id in the community
   * dump (1440025 = slot 144 run 25). A tournament keeps its slot across
   * renames and refreshes, which the name does not survive and the game's
   * own id (this row's `id`) is not always known. Filled by catalogue:sync.
   */
  slot: integer("slot"),
  isDraft: boolean("is_draft").notNull().default(false),
  /**
   * Everything the value/year columns above cannot express: per-tier slot
   * counts, roster value cap, variant cap, card-type limits, draft round
   * schedule. Shape is `Restrictions` from lib/ingest/restrictions.ts.
   */
  restrictions: jsonb("restrictions").$type<Record<string, unknown>>(),
  /** True once the game retires the event (e.g. the 8/26 bronze/iron refresh). */
  retired: boolean("retired").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Every finish rtr1776 has recorded — one row per tournament/draft entry,
 * extracted from the community finish-order dumps by
 * scripts/import-myresults.ts (idempotent upsert by event id).
 */
export const myResults = pgTable("my_results", {
  /** The dump's event id (tournaments 1xxxxxx, drafts 2xxxxxx). */
  eventId: text("event_id").primaryKey(),
  source: text("source").notNull(), // tournaments | drafts
  name: text("name").notNull(),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  finish: integer("finish").notNull(),
  fieldSize: integer("field_size").notNull(),
  /** PTCS points at the scheduled field size for this finish. */
  points: integer("points").notNull(),
  /** Comma-joined PTCS categories this event counts toward ("" = excluded). */
  categories: text("categories").notNull().default(""),
});

/** A card's usage line inside one series (for the series meta panel). */
export interface SeriesTopCard {
  cardId: number;
  name: string;
  pos: string;
  isPitcher: boolean;
  teams: number; // team-stints using it
  pct: number; // share of all team-stints in the series, 0-100
  pa: number;
  ip: number;
}

/**
 * Per-series usage meta computed at ingest by import:observed — how teams
 * actually build in each tournament (roster shape + most-used cards).
 */
export const seriesMeta = pgTable("series_meta", {
  series: text("series").primaryKey(),
  files: integer("files").notNull(),
  teamStints: integer("team_stints").notNull(),
  avgTeams: real("avg_teams"),
  avgSp: real("avg_sp"),
  avgRp: real("avg_rp"),
  avgBats: real("avg_bats"),
  /**
   * How the FIELD is handed, measured off the exports: the share of batters
   * faced thrown by left-handers (what the vs-LHP lineup's weight should be)
   * and the share of plate appearances taken by left-handed bats (switch
   * hitters at 0.7 — what an arm's park blend should be). Ranges 0.10
   * (deadball events, few lefties) to 0.58 (Sporer's Sandlot) — the fixed
   * 0.30 / 0.35 defaults were wrong for a third of the catalogue.
   */
  lhpBfShare: real("lhp_bf_share"),
  lhbPaShare: real("lhb_pa_share"),
  topCards: jsonb("top_cards").$type<SeriesTopCard[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Observed per-card performance aggregated across every instance of a
 * tournament series in Archive/Completed. Counters keep the parser's stat
 * keys (b1, b2, HRa, Ka…); woba/fip are precomputed at import so pages never
 * re-derive them.
 *
 * A card's variant copies get their own row (is_variant), with the ratings
 * the copies played with (2026-10-17 audit: a quarter of all play is
 * variants, which run 4-5 points over the base card on every rating; scored
 * at the base card's ratings they skewed the calibration). A reader that
 * wants the card's whole line sums the two rows.
 */
export const observedCardStats = pgTable(
  "observed_card_stats",
  {
    series: text("series").notNull(),
    cardId: integer("card_id").notNull(),
    isVariant: boolean("is_variant").notNull().default(false),
    isPitcher: boolean("is_pitcher").notNull(),
    /** How many tournament instances (files) fed this aggregate. */
    instances: integer("instances").notNull(),
    pa: integer("pa").notNull().default(0),
    ip: real("ip").notNull().default(0),
    war: real("war").notNull().default(0),
    woba: real("woba"),
    fip: real("fip"),
    counters: jsonb("counters").$type<Record<string, number>>().notNull(),
    /** The ratings the copies played with, weighted by playing time (they move for Live cards). Null before 10-17. */
    ratings: jsonb("ratings").$type<Record<string, number>>(),
    /**
     * Play by run day (2026-11-05): [day, n, dev] per day, day = days since 1970-01-01 (Chicago),
     * n = PA (BF for arms), dev = runs above THAT day's field over the line (arms: runs saved).
     * observed-blend weighs each day by age. Null before the 11-05 import.
     */
    byDay: jsonb("by_day").$type<[number, number, number][]>(),
  },
  (t) => [primaryKey({ columns: [t.series, t.cardId, t.isVariant] }), index("observed_series_idx").on(t.series)],
);

/* ------------------------------------------------------------------ */
/* Import lineage                                                      */
/* ------------------------------------------------------------------ */

/** One source file that fed an import batch, hashed so a replay is provable. */
export interface ImportFile {
  name: string;
  bytes: number;
  sha256: string;
  /**
   * The file was read but carried no batting or pitching (fielding only, G
   * blank, PA and IP 0), so nothing from it was used. An OOTP export can come
   * out this way (10-18, 11-05); the event still needs exporting again.
   */
  noStats?: boolean;
  /** Byte for byte the file named here, which is read instead (ingest/duplicate-exports). */
  copyOf?: string;
}

/**
 * One row per publish attempt of a derived table. The reason this exists:
 * the observed importer used to delete a series and then re-insert it, so a
 * failed batch — the Neon HTTP driver rejecting a large payload, a dropped
 * connection — left that series EMPTY until someone noticed and re-ran it.
 * Now an import stages its rows against a batch id, publishes with one upsert
 * statement (atomic in Postgres on its own), and only then removes what the
 * new batch no longer contains. The live table is never empty or half-built,
 * and this record says which files, which parser and which outcome produced
 * what is there.
 */
export const importBatches = pgTable("import_batches", {
  id: serial("id").primaryKey(),
  /** What was imported: "observed" today; league / cards can join later. */
  kind: text("kind").notNull(),
  /** The partitions this batch replaces when it publishes (series slugs). */
  scope: jsonb("scope").$type<string[]>().notNull(),
  files: jsonb("files").$type<ImportFile[]>().notNull(),
  parserVersion: text("parser_version").notNull(),
  /** Rows staged (and, once published, live) for this batch. */
  rows: integer("rows"),
  /** staged → published | failed. Anything left "staged" for hours is a crash. */
  status: text("status").notNull(),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
});

/**
 * Staging area for observed_card_stats: identical columns plus the batch that
 * wrote them. Rows live here only between staging and publish; a crash leaves
 * them behind harmlessly (the next run sweeps any batch no longer "staged").
 */
export const observedCardStatsStage = pgTable(
  "observed_card_stats_stage",
  {
    batchId: integer("batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    series: text("series").notNull(),
    cardId: integer("card_id").notNull(),
    isVariant: boolean("is_variant").notNull().default(false),
    isPitcher: boolean("is_pitcher").notNull(),
    instances: integer("instances").notNull(),
    pa: integer("pa").notNull().default(0),
    ip: real("ip").notNull().default(0),
    war: real("war").notNull().default(0),
    woba: real("woba"),
    fip: real("fip"),
    counters: jsonb("counters").$type<Record<string, number>>().notNull(),
    ratings: jsonb("ratings").$type<Record<string, number>>(),
    byDay: jsonb("by_day").$type<[number, number, number][]>(),
  },
  (t) => [primaryKey({ columns: [t.batchId, t.series, t.cardId, t.isVariant] })],
);

/**
 * The game's own rating at every position, per card FORM (base or variant),
 * harvested from the stat exports (scripts/positions-harvest.ts). The shop
 * dumps list only a card's rated positions and the collection export carries
 * only DEF, but every export row shows all eight — variant copies included.
 */
export const cardPositions = pgTable(
  "card_positions",
  {
    cardId: integer("card_id").notNull(),
    variant: boolean("variant").notNull().default(false),
    positions: jsonb("positions").$type<Record<string, number>>().notNull(),
    /** Export file the numbers came from (the newest seen). */
    source: text("source"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.variant] })],
);
