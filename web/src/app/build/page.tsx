/**
 * /build — the tournament roster builder.
 *
 * Server side: resolve the tournament catalog (grouped for the picker —
 * dailies by tier, weeklies by day, quicks, drafts, specials
 * last; EF events hidden), the chosen tournament's park + legality
 * window, L.J.'s latest collection joined to ratings, model-v0
 * projections per card, observed per-card performance for this series
 * only (career totals mix parks/eras, so /build never shows them), and
 * the suggested-upgrade list of unowned legal cards with
 * shop prices. Only tournament-legal cards are sent — ineligible cards
 * never render. All interaction lives in the RosterBuilder client
 * component.
 */

import { db } from "@/db/client";
import {
  cards,
  cardSnapshots,
  collectionCards,
  observedCardStats,
  rosters,
  rosterSlots,
  seriesMeta,
  tournaments,
  uploads,
} from "@/db/schema";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { EMPTY_PROJ, projectCard, projectionEnvs, projOf } from "@/lib/analytics/projections";
import { LHP_SHARE_DEFAULT } from "@/lib/roster-objective";
import { eraFor, eraTable, parkFor, solveFor } from "@/lib/analytics/tournament-env";
import { CARD_TERMS } from "@/lib/analytics/card-terms";
import { envFitMaps, referenceFits } from "@/lib/analytics/env-fit";
import { V4, rangeRuns } from "@/lib/analytics/challenger-v4";
import { eventRecord } from "@/lib/analytics/card-record";
import { eraBand } from "@/lib/analytics/calibration";
import { dataConfidence, type Confidence } from "@/lib/data-confidence";
import type { BuilderEnv } from "@/components/roster-builder";
import { getRatingScale } from "@/lib/rating-scale";
import { fieldingRuns } from "@/lib/analytics/fielding";
import { chicagoDay, daysAgo } from "@/lib/format";
import { groupEvents } from "@/lib/event-groups";
import { exportsPredate, loadSetEvidence } from "@/lib/set-evidence-server";
import type { SetEvidence } from "@/lib/set-evidence";

const FIELD_POS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"];
import { cardEligibility, tierCode, tierFitsSlots, type RosterSlot } from "@/lib/roster-rules";
import { newSince, savedCollectionId, type NewCard } from "@/lib/saved-roster-freshness";
import { cardIdOf, formIdForSlot, isTwoWayForm, twoWayForm, withTwoWayForms } from "@/lib/two-way";
import {
  RosterBuilder,
  type BuilderCard,
  type CatalogGroup,
  type ObservedLine,
  type SeriesMetaInfo,
  type TournamentInfo,
  type UpgradeCard,
} from "@/components/roster-builder";
import { PageHeader } from "@/components/page-header";
import fieldConstruction from "@/data/field-construction.json";
import { topShape, type SeriesBuild } from "@/lib/field-construction";

export const dynamic = "force-dynamic";

export default async function BuildPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>;
}) {
  const { t } = await searchParams;
  const ratingScale = await getRatingScale();

  const catalog = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      envYear: tournaments.envYear,
      simRuns: tournaments.simRuns,
      isDraft: tournaments.isDraft,
      retired: tournaments.retired,
      series: tournaments.series,
    })
    .from(tournaments)
    .orderBy(tournaments.name);

  if (catalog.length === 0) {
    return (
      <PageHeader
        eyebrow="Play"
        title="Build"
        description={<>No tournaments loaded yet — run <code className="font-mono">pnpm import:tournaments</code> after the next data drop.</>}
      />
    );
  }

  // Dailies by tier, weeklies by day, quicks, drafts, specials last (lib/event-groups).
  const groups: CatalogGroup[] = groupEvents(catalog, (c) => ({
    id: c.id,
    label: `${c.name}${c.envYear ? ` · ${c.envYear}` : ""}`,
    hasSeries: !!c.series,
    simRuns: c.simRuns ?? 0,
  }));

  const picked = t ? catalog.find((c) => String(c.id) === t) ?? null : null;

  let tournament: TournamentInfo | null = null;
  let pool: BuilderCard[] = [];
  let upgrades: UpgradeCard[] = [];
  let meta: SeriesMetaInfo | null = null;
  let confidence: Confidence | null = null;
  let env: BuilderEnv | null = null;
  let savedRosters: { id: number; name: string; slots: RosterSlot[]; savedAt: number; recommended?: boolean; builtOn?: string | null; newCards?: NewCard[] }[] = [];
  let setEvidence: SetEvidence | null = null;
  // Read before the event: the empty picker shows the collection's date too.
  const [latestCollection] = await db
    .select({ id: uploads.id, date: uploads.uploadedAt })
    .from(uploads)
    .where(eq(uploads.kind, "collection"))
    .orderBy(desc(uploads.uploadedAt), desc(uploads.id))
    .limit(1);
  const collectionDate = chicagoDay(latestCollection?.date);
  const collectionAgeDays = daysAgo(latestCollection?.date);

  if (picked) {
    const [full] = await db.select().from(tournaments).where(eq(tournaments.id, picked.id));
    const parkPick = parkFor(full.stadium);
    const park = parkPick.row;
    const notes = (full.restrictions as { notes?: string[] } | null)?.notes;
    const envYear = full.envYear ?? (notes?.includes("default RE") ? 2010 : null);
    const era = eraFor(envYear);
    const environment = era ? solveFor(era.row, park) : null;
    tournament = {
      id: full.id,
      name: full.name,
      envYear,
      mode: full.mode,
      stadium: full.stadium,
      dh: full.dh,
      entrants: full.entrants,
      ratingsMin: full.ratingsMin,
      ratingsMax: full.ratingsMax,
      cardYearMin: full.cardYearMin,
      cardYearMax: full.cardYearMax,
      restrictions: (full.restrictions ?? null) as TournamentInfo["restrictions"],
      series: full.series,
      isDraft: full.isDraft,
      retired: full.retired,
      park: park
        ? { name: parkPick.label, avg: avg2(park.avgL, park.avgR), hr: avg2(park.hrL, park.hrR), b2: park.d2, b3: park.d3 }
        : null,
      environment: {
        eraLabel: era?.label ?? "RE not recorded",
        parkLabel: parkPick.label,
        parkFactors: park,
        runsPerGame: environment?.RG ?? null,
      },
    };

    // A "Slots: S16, B5, I5" spec is a set of per-tier MAXIMUMS and a lower
    // card may sit in a higher slot (L.J., 2026-09-07) — so the only card-level
    // consequence is a ceiling at the highest tier that has a slot. The
    // per-tier budget itself is a whole-roster check (roster-rules.ts).
    const rx = (full.restrictions ?? null) as { slots?: Record<string, number> } | null;
    const slotRules = rx?.slots ?? null;

    const isLegal = (val: number | null, year: number | null): boolean => {
      if (full.ratingsMax != null && (val ?? 0) > full.ratingsMax) return false;
      if (full.ratingsMin != null && (val ?? 0) < full.ratingsMin) return false;
      if (full.cardYearMin != null && year != null && year < full.cardYearMin) return false;
      if (full.cardYearMax != null && year != null && year > full.cardYearMax) return false;
      if (slotRules && val != null && !tierFitsSlots(tierCode(val), slotRules)) return false;
      return true;
    };

    /* A weekly keeps its name and slot when its era, park or rules rotate, so
       its exports can describe a different event. restrictions.formatSince
       marks the change: while any of this series' exports on file predates it
       (exportsPredate: the series is summed as one, so one old file taints the
       lot), its card lines, set evidence, field handedness and roster shape
       no longer describe the event and are left out. The cards' play
       elsewhere still counts - it is scored against each series' own
       baseline. */
    const formatSince = (full.restrictions as { formatSince?: string } | null)?.formatSince ?? null;
    let seriesLive = !!full.series;
    if (full.series) {
      const [m] = await db.select().from(seriesMeta).where(eq(seriesMeta.series, full.series));
      if (m && formatSince && (await exportsPredate(full.series, formatSince)).stale) {
        seriesLive = false;
        tournament.staleSeriesSince = formatSince;
      } else if (m) {
        // The staff shape is the field's best quarter's (field-construction topShape) when there is one.
        const top = topShape((fieldConstruction as { series: Record<string, SeriesBuild> }).series[full.series]);
        meta = {
          files: m.files, avgTeams: m.avgTeams, avgSp: top?.avgSp ?? m.avgSp, avgRp: top?.avgRp ?? m.avgRp,
          avgBats: top?.avgBats ?? m.avgBats, topCards: m.topCards,
          lhpBfShare: m.lhpBfShare ?? null, lhbPaShare: m.lhbPaShare ?? null,
          construction: (fieldConstruction as { series: Record<string, SeriesBuild> }).series[full.series] ?? null,
        };
      }
    }

    const owned = latestCollection
      ? await db
          .select({
            cardId: collectionCards.cardId,
            isActive: collectionCards.isActive,
            isVariant: collectionCards.isVariant,
            ratings: collectionCards.ratings,
          })
          .from(collectionCards)
          .where(eq(collectionCards.uploadId, latestCollection.id))
      : [];
    /* A draft is played with the cards drafted, owned or not, as base cards. So a drafted roster saved
       here puts its cards in the pool (or opening it would drop the ones he doesn't own), and the
       collection's variants stay out. */
    const drafted = full.isDraft
      ? (await db.selectDistinct({ cardId: rosterSlots.cardId }).from(rosterSlots)
          .innerJoin(rosters, eq(rosterSlots.rosterId, rosters.id)).where(eq(rosters.tournamentId, picked.id)))
          .map((r) => r.cardId)
      : [];
    const ownedIds = [...new Set([...owned.map((o) => o.cardId), ...drafted].filter((x): x is number => x != null))];

    const cardRows = ownedIds.length
      ? await db
          .select({
            cardId: cards.cardId,
            name: cards.name,
            brefId: cards.brefId,
            tier: cards.tier,
            cardValue: cards.cardValue,
            position: cards.position,
            pitcherRole: cards.pitcherRole,
            isPitcher: cards.isPitcher,
            bats: cards.bats,
            throws: cards.throws,
            year: cards.year,
            ratings: cards.ratings,
            cardType: cards.cardType,
            cardSubType: cards.cardSubType,
          })
          .from(cards)
          .where(inArray(cards.cardId, ownedIds))
      : [];

    const activeSet = new Set(owned.filter((o) => o.isActive).map((o) => o.cardId));
    const variantSet = new Set(owned.filter((o) => o.isVariant && !full.isDraft).map((o) => o.cardId));
    const baseSet = new Set([...owned.filter((o) => !o.isVariant).map((o) => o.cardId), ...drafted]);
    const variants = new Map(owned.filter(o=>o.isVariant).map(o=>[o.cardId,o.ratings]));

    // Observed: this tournament's series only — career mixes parks and eras.
    const seriesRows: ObservedLine[] = full.series && seriesLive
      ? (
          await db
            .select({
              cardId: observedCardStats.cardId,
              pa: observedCardStats.pa,
              ip: observedCardStats.ip,
              woba: observedCardStats.woba,
              fip: observedCardStats.fip,
              war: observedCardStats.war,
              instances: observedCardStats.instances,
            })
            .from(observedCardStats)
            .where(eq(observedCardStats.series, full.series))
        ).map((r) => ({ ...r, woba: r.woba ?? null, fip: r.fip ?? null }))
      : [];

    // A card's base and variant copies are separate rows: one line per card here.
    const bySeries = new Map<number, ObservedLine>();
    for (const r of seriesRows) {
      const a = bySeries.get(r.cardId);
      if (!a) { bySeries.set(r.cardId, r); continue; }
      const pa = a.pa + r.pa, ip = a.ip + r.ip;
      bySeries.set(r.cardId, {
        ...a, pa, ip, war: (a.war ?? 0) + (r.war ?? 0), instances: Math.max(a.instances ?? 0, r.instances ?? 0),
        woba: pa > 0 ? ((a.woba ?? 0) * a.pa + (r.woba ?? 0) * r.pa) / pa : null,
        fip: ip > 0 ? ((a.fip ?? 0) * a.ip + (r.fip ?? 0) * r.ip) / ip : null,
      });
    }
    // What the field plays here, for the rules strip (a missing set rule shows
    // as "field plays only …"). Skipped when the exports predate the format.
    setEvidence = full.series && seriesLive ? await loadSetEvidence(full.series) : null;

    /* ------- the environment every number on the page is read in -------
       The event's era and park (PT default when no era is recorded), and how
       the FIELD is handed off its exports: the share of batters faced thrown
       left-handed weights the two lineups, the share of PA by left-handed
       bats sets the park an arm works in (series_meta; 0.30 / 0.35 when the
       series has no exports yet). */
    const eraRow = era?.row ?? eraTable["0"];
    const lhpShare = meta?.lhpBfShare ?? LHP_SHARE_DEFAULT;
    const lhbShare = meta?.lhbPaShare ?? 0.35;
    const envs = eraRow ? projectionEnvs(eraRow.rates, park, lhbShare) : null;
    const projFor = (isP: boolean, bats: string | null, throws: string | null, r: Record<string, number>) =>
      envs ? projOf(projectCard({ isPitcher: isP, bats, throws, ratings: r }, envs, lhpShare)) : EMPTY_PROJ;

    pool = cardRows
      .filter((c) => isLegal(c.cardValue, c.year))
      .map((c) => {
        const r = (c.ratings ?? {}) as Record<string, number>;
        const isP = c.isPitcher ?? false;
        return {
          cardId: c.cardId,
          name: c.name,
          tier: c.tier,
          val: c.cardValue,
          pos: c.position ?? "?",
          role: c.pitcherRole,
          isPitcher: isP,
          bats: c.bats,
          throws: c.throws,
          year: c.year,
          active: activeSet.has(c.cardId),
          variant: variantSet.has(c.cardId),
          baseOwned: baseSet.has(c.cardId),
          variantOwned: variantSet.has(c.cardId),
          player: c.brefId,
          variantRatings: variants.get(c.cardId) ?? null,
          cardType: c.cardType,
          le: c.cardSubType === "LE",
          ratings: trimRatings(r),
          proj: projFor(isP, c.bats, c.throws, r),
          obs: bySeries.get(c.cardId) ?? null,
        };
      }).filter(c => cardEligibility(c, tournament!).errors.length === 0)
      // Two-way cards (lib/two-way) also enter in the role they aren't listed in.
      .flatMap((c) => {
        const f = twoWayForm(c);
        return f ? [c, { ...f, pos: f.isPitcher ? "P" : "DH", proj: projFor(f.isPitcher, c.bats, c.throws, c.ratings), obs: null }] : [c];
      });
    const cardsOnly = pool.filter((c) => !isTwoWayForm(c.cardId));

    /* ------- the scorer's level, and the upgrade board -------
       The same scorer as env-roster: runs per 700 PA in this event's run
       environment and park, calibrated to what play returns, the relief
       role bonus at the trusted quarter, and observed play blended in by
       precision. The observed level of each series is set from the model's
       runs over EVERY card that played it, so the whole catalogue is scored
       once here; the client re-scores only the pool (with L.J.'s position
       floor) when a variant form is toggled. The same universe scoring is
       the upgrade board: the best legal cards not owned, by the runs they
       would add here. */
    if (eraRow) {
      const universe = await db.select({
        cardId: cards.cardId, name: cards.name, tier: cards.tier, cardValue: cards.cardValue, position: cards.position,
        pitcherRole: cards.pitcherRole, isPitcher: cards.isPitcher, bats: cards.bats, throws: cards.throws, year: cards.year, cardType: cards.cardType, ratings: cards.ratings,
        title: cards.title, firstSeenAt: cards.firstSeenAt, cardSubType: cards.cardSubType,
      }).from(cards);
      const base = referenceFits(withTwoWayForms(universe.map((c) => ({ cardId: c.cardId, isPitcher: c.isPitcher ?? false, bats: c.bats, throws: c.throws, role: c.pitcherRole, ratings: (c.ratings ?? {}) as Record<string, number> }))), { era: eraRow.rates, park, roleTrust: 0.25, leagueLhbShare: lhbShare, eraYear: envYear ?? 2010, capped: (tournament?.restrictions as { teamCap?: number | null } | null)?.teamCap != null });
      const both = (id: number) => { const r = base.runsR.get(id), l = base.runsL.get(id); return r == null || l == null ? null : (1 - lhpShare) * r + lhpShare * l; };
      // Each card's record in every event it has played, against its price there (card-record.ts).
      const observed = eventRecord(pool.map((c) => c.cardId), { series: full.series, year: envYear });
      env = { rates: eraRow.rates, park, lhpShare, lhbShare, eraYear: envYear ?? 2010, observed: [...observed.entries()].map(([id, o]) => [id, o.runs, o.n, o.model]) };
      {
        const ns = cardsOnly.map((c) => observed.get(c.cardId)?.n ?? 0).filter((n) => n > 0).sort((a, b) => a - b);
        const band = eraBand(envYear ?? 2010);
        confidence = dataConfidence({
          seriesFiles: meta?.files ?? 0, seriesTeams: meta?.avgTeams ?? null,
          poolSize: cardsOnly.length, poolWithPlay: ns.length, poolMedianN: ns.length ? ns[Math.floor(ns.length / 2)] : 0,
          eraBand: band ? { band: band.band, series: band.series } : null,
          envYearKnown: envYear != null, parkOnFile: park != null, staleSince: tournament.staleSeriesSince ?? null,
        });
      }

      const ownedSet = new Set(ownedIds);
      // The upgrade board prices a two-way card in both roles (lib/two-way).
      const universe2 = universe.flatMap((c) => {
        const f = twoWayForm({ ...c, isPitcher: c.isPitcher ?? false, role: c.pitcherRole, ratings: (c.ratings ?? {}) as Record<string, number> });
        return f ? [c, { ...c, cardId: f.cardId, isPitcher: f.isPitcher, pitcherRole: null, position: f.isPitcher ? "P" : "DH" }] : [c];
      });
      const scored = universe2
        .filter((c) => !ownedSet.has(cardIdOf(c.cardId)) && isLegal(c.cardValue, c.year))
        .map((c) => ({ c, runs: c.isPitcher ? base.runsR.get(c.cardId) : both(c.cardId) }))
        .filter((x): x is { c: (typeof universe)[number]; runs: number } => x.runs != null)
        .filter(({ c }) => cardEligibility({ cardId: c.cardId, name: c.name, val: c.cardValue, year: c.year, isPitcher: c.isPitcher ?? false, role: c.pitcherRole, cardType: c.cardType, le: c.cardSubType === "LE", ratings: (c.ratings ?? {}) as Record<string, number>, baseOwned: false, variantOwned: false }, tournament!).errors.length === 0);
      const top = (wantPitcher: boolean, limit: number) => scored
        .filter((x) => (x.c.isPitcher ?? false) === wantPitcher)
        .sort((a, b) => b.runs - a.runs)
        .slice(0, limit);
      /* The shop board ranks these by what they add to the roster on the page,
         so the list has to reach past the best overall bats: the best few at
         every fielding position (bat + glove there) come along too. */
      const byPos = FIELD_POS.flatMap((pos) => scored
        .filter((x) => !(x.c.isPitcher ?? false))
        .map((x) => ({ x, v: x.runs + (V4 ? rangeRuns(pos, (x.c.ratings ?? {}) as Record<string,number>) : 0) + fieldingRuns(pos, ((x.c.ratings ?? {}) as Record<string, number>)[`Pos Rating ${pos}`] ?? 0), ok: (((x.c.ratings ?? {}) as Record<string, number>)[`Pos Rating ${pos}`] ?? 0) >= 40 }))
        .filter((y) => y.ok)
        .sort((a, b) => b.v - a.v)
        .slice(0, 8)
        .map((y) => y.x));
      // "New" = first seen within a week of the latest card drop on file, so the
      // badge tracks shop uploads rather than the clock.
      const newSince = universe.reduce((m, c) => Math.max(m, c.firstSeenAt.getTime()), 0) - 7 * 86_400_000;
      const picked = new Map<number, (typeof scored)[number]>();
      for (const x of [...top(false, 60), ...top(true, 40), ...byPos, ...(V4 ? scored.filter(x => x.c.firstSeenAt.getTime() >= newSince) : [])]) picked.set(x.c.cardId, x);
      upgrades = [...picked.values()].map(({ c, runs }) => {
        const r = (c.ratings ?? {}) as Record<string, number>;
        const isP = c.isPitcher ?? false;
        return {
          cardId: c.cardId, name: c.name, tier: c.tier, val: c.cardValue,
          pos: isP ? c.pitcherRole ?? "P" : c.position ?? "?", isPitcher: isP, year: c.year, bats: c.bats,
          ratings: trimRatings(r), proj: projFor(isP, c.bats, c.throws, r), runs,
          runsR: base.runsR.get(c.cardId) ?? null, runsL: base.runsL.get(c.cardId) ?? null,
          isNew: c.firstSeenAt.getTime() >= newSince, clubhouse: /clubhouse/i.test(c.title),
          last10: null as number | null, ask: null as number | null, cardType: c.cardType,
        };
      });

      /* Variant offers: the variant of a card you own and play here. Its
         ratings are not in the shop list, so they are estimated at the typical
         bump (card-forms: hitting splits ≈ +5, pitching ≈ +3; positions left
         at the base — conservative) and scored on the same scorer. Skipped
         where the event bars variants. */
      const variantsOk = (tournament!.restrictions as { variantsAllowed?: boolean | null } | null)?.variantsAllowed !== false;
      if (variantsOk) {
        const fullById = new Map(cardRows.map((c) => [c.cardId, (c.ratings ?? {}) as Record<string, number>]));
        const baseRun = (c: (typeof pool)[number]) => (c.isPitcher ? base.runsR.get(c.cardId) : both(c.cardId)) ?? -99;
        const cands = [
          ...cardsOnly.filter((c) => c.baseOwned && !c.variantOwned && !c.isPitcher).sort((a, b) => baseRun(b) - baseRun(a)).slice(0, 30),
          ...cardsOnly.filter((c) => c.baseOwned && !c.variantOwned && c.isPitcher).sort((a, b) => baseRun(b) - baseRun(a)).slice(0, 20),
        ];
        const bump = (r: Record<string, number>, isP: boolean) => {
          const o = { ...r };
          const keys = isP ? ["Stuff", "Control", "pHR", "pBABIP"] : ["BABIP", "Gap", "Power", "Eye", "Avoid K", "Contact"];
          const d = isP ? 3 : 5;
          for (const k of keys) for (const side of [" vL", " vR", ""]) if (o[k + side] != null) o[k + side] += d;
          if (!isP && o["Avoid Ks"] != null) o["Avoid Ks"] += d;
          return o;
        };
        const vr = cands.map((c) => ({ c, r: bump(fullById.get(c.cardId) ?? {}, c.isPitcher) }));
        const vfit = envFitMaps(vr.map(({ c, r }) => ({ cardId: c.cardId, isPitcher: c.isPitcher, bats: c.bats, throws: c.throws, role: c.role, ratings: r, variant: true })), { cardTerms: CARD_TERMS, era: eraRow.rates, park, roleTrust: 0.25, leagueLhbShare: lhbShare, eraYear: envYear ?? 2010, capped: (tournament?.restrictions as { teamCap?: number | null } | null)?.teamCap != null });
        for (const { c, r } of vr) {
          const rr = vfit.runsR.get(c.cardId) ?? null, rl = vfit.runsL.get(c.cardId) ?? null;
          if (rr == null) continue;
          upgrades.push({
            cardId: c.cardId, name: c.name, tier: c.tier, val: c.val, pos: c.isPitcher ? c.role ?? "P" : c.pos, isPitcher: c.isPitcher, year: c.year, bats: c.bats,
            ratings: trimRatings(r), proj: projFor(c.isPitcher, c.bats, c.throws, r), runs: c.isPitcher ? rr : (1 - lhpShare) * rr + lhpShare * (rl ?? rr),
            runsR: rr, runsL: rl, isNew: false, clubhouse: false, last10: null, ask: null, variant: true, cardType: c.cardType,
          });
        }
      }
    }

    if (upgrades.length) {
      const [latestShop] = await db
        .select({ id: uploads.id })
        .from(uploads)
        .where(eq(uploads.kind, "shop_list"))
        .orderBy(desc(uploads.uploadedAt), desc(uploads.id))
        .limit(1);
      if (latestShop) {
        const prices = await db
          .select({ cardId: cardSnapshots.cardId, last10: cardSnapshots.last10, ask: cardSnapshots.sellOrderLow, last10Variant: cardSnapshots.last10Variant })
          .from(cardSnapshots)
          .where(and(eq(cardSnapshots.uploadId, latestShop.id), inArray(cardSnapshots.cardId, upgrades.map((u) => cardIdOf(u.cardId)))));
        const priceBy = new Map(prices.map((p) => [p.cardId, p]));
        for (const u of upgrades) {
          const p = priceBy.get(cardIdOf(u.cardId));
          u.last10 = (u.variant ? p?.last10Variant : p?.last10) ?? null;
          u.ask = u.variant ? null : p?.ask ?? null;
        }
        // A variant with no price on file cannot be bought here - drop it.
        upgrades = upgrades.filter((u) => !u.variant || (u.last10 != null && u.last10 > 0));
      }
    }

    const savedList = await db
      .select()
      .from(rosters)
      .where(eq(rosters.tournamentId, picked.id))
      .orderBy(desc(rosters.updatedAt));
    if (savedList.length) {
      const slotRows = await db
        .select()
        .from(rosterSlots)
        .where(inArray(rosterSlots.rosterId, savedList.map((r) => r.id)));
      /* A roster saved against an older collection: the cards owned now that
         weren't then and that this event takes (lib/saved-roster-freshness),
         so the list can say it is behind and the load can name them. */
      const savedOn = new Map(savedList.map((r) => [r.id, savedCollectionId(r.notes)]));
      const olderIds = latestCollection
        ? [...new Set([...savedOn.values()].filter((id): id is number => id != null && id !== latestCollection.id))]
        : [];
      const older = olderIds.length
        ? await db.select({ id: uploads.id, date: uploads.uploadedAt }).from(uploads)
            .where(and(inArray(uploads.id, olderIds), eq(uploads.kind, "collection"), lt(uploads.uploadedAt, latestCollection!.date)))
        : [];
      const thenRows = older.length
        ? await db.select({ uploadId: collectionCards.uploadId, cardId: collectionCards.cardId, isVariant: collectionCards.isVariant })
            .from(collectionCards).where(inArray(collectionCards.uploadId, older.map((u) => u.id)))
        : [];
      const variantsAllowed = (tournament.restrictions as { variantsAllowed?: boolean | null } | null)?.variantsAllowed !== false;
      const fresh = new Map(older.map((u) => {
        const rows = thenRows.filter((r) => r.uploadId === u.id && r.cardId != null);
        const then = { base: new Set(rows.filter((r) => !r.isVariant).map((r) => r.cardId!)), variant: new Set(rows.filter((r) => r.isVariant).map((r) => r.cardId!)) };
        return [u.id, { builtOn: chicagoDay(u.date), newCards: newSince(cardsOnly, then, variantsAllowed) }];
      }));
      // The newest "Claude pick" is the recommended roster: /build opens on it
      // unless his own board here is newer (L.J. 10-05: "make it the default").
      const poolById = new Map(pool.map((c) => [c.cardId, c]));
      const recommended = savedList.find((r) => /^claude pick/i.test(r.name))?.id ?? null;
      savedRosters = savedList.map((r) => {
        const f = fresh.get(savedOn.get(r.id) ?? -1);
        return {
          id: r.id,
          name: r.name,
          savedAt: r.updatedAt.getTime(),
          ...(r.id === recommended ? { recommended: true } : {}),
          slots: slotRows
            .filter((s) => s.rosterId === r.id)
            // A saved slot holds the card id: a two-way card's arm (or bat) slot is its other form.
            .map((s) => ({ cardId: formIdForSlot(s.cardId, s.slot, (id) => poolById.get(id)), slot: s.slot, versusHand: s.versusHand, lineupOrder: s.lineupOrder, useVariant: s.useVariant })),
          ...(f ? { builtOn: f.builtOn, newCards: f.newCards } : {}),
        };
      });
    }
  }

  return (
    <RosterBuilder
      groups={groups}
      ratingScale={ratingScale}
      tournament={tournament}
      pool={pool}
      env={env}
      upgrades={upgrades}
      meta={meta}
      confidence={confidence}
      savedRosters={savedRosters}
      collectionDate={collectionDate}
      collectionAgeDays={collectionAgeDays}
      setEvidence={setEvidence}
    />
  );
}

const KEEP_RATINGS = [
  "Contact", "Gap", "Power", "Eye", "Avoid Ks", "BABIP",
  "Contact vL", "Gap vL", "Power vL", "Eye vL", "Avoid K vL", "BABIP vL",
  "Contact vR", "Gap vR", "Power vR", "Eye vR", "Avoid K vR", "BABIP vR",
  "Stuff", "Movement", "Control", "pHR", "pBABIP",
  "Stuff vL", "Movement vL", "Control vL", "pHR vL", "pBABIP vL",
  "Stuff vR", "Movement vR", "Control vR", "pHR vR", "pBABIP vR",
  "Speed", "Stealing", "Baserunning", "Stamina",
  "Pos Rating C", "Pos Rating 1B", "Pos Rating 2B", "Pos Rating 3B",
  "Pos Rating SS", "Pos Rating LF", "Pos Rating CF", "Pos Rating RF",
  // Catcher framing is priced by the optimiser (roster-objective framingRuns) and the Field view's Def.
  "CatcherFrame", "GB", "Hold", "OF Range", "Infield Range",
];

function trimRatings(r: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of KEEP_RATINGS) if (r[k] != null) out[k] = r[k];
  return out;
}

function avg2(a: number | null, b: number | null): number | null {
  if (a == null && b == null) return null;
  return Math.round((((a ?? b)! + (b ?? a)!) / 2) * 1000) / 1000;
}
