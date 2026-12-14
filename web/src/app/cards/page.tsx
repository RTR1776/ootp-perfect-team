/**
 * Cards — one card, every read the app has on it.
 *
 * What cwhit's card page shows and this one now does: the projection in a
 * chosen event's environment (wOBA / FIP against each hand, calibrated runs),
 * the blend the roster tools actually rank on, and what the card has DONE in
 * every series it has played — each line against that series' own field, so
 * a .380 in a Bronze field and a .346 in Silver fields can be compared.
 *
 *   /cards                      the new cards: where each one starts for L.J. (Card Fit)
 *   /cards?q=banks              name search, PT default engine, neutral park
 *   /cards?q=banks&event=569    read in that event's era, park and field
 *   /cards?id=4711&event=569    one card by id: every CardName link lands here
 *                               (a name can match several cards: two Hank Aarons),
 *                               with where it fits in every current event
 *   /cards/highlights           the same new cards as tiles (its own page)
 *
 * Card Fit scores every card in every current event (about seven seconds), so
 * its results are cached, keyed by everything they read (lib/card-fit-cache),
 * and stream in under the rest of the page.
 *
 * L.J., 2026-12-06: "I would like to also see the projected" next to the
 * actual, and "where does the 94 Perry fit in PTCS 9 Championship: 1 of 100
 * SP, 15 of 100". So every number here is the engine's, read as Build and
 * env-roster read it: runs per 700 with the era correction and tournament
 * terms, an arm on his one number (vL and vR blended by his throwing hand),
 * play blended from the event's own series. Each series row sets the card's
 * line beside the line the model expected against that series' field (its
 * runs over the series' level, observed-blend seriesLevels), and with an
 * event picked the card is ranked at its spots there among every legal card
 * and among his own (card-fit-load ranksIn).
 */
import { cache, Suspense } from "react";
import Link from "next/link";
import { desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { cards, collectionCards, seriesMeta, tournaments, uploads } from "@/db/schema";
import { projectCard, projectionEnvs, type HitterLine, type PitcherLine } from "@/lib/analytics/projections";
import { eraFor, eraTable, parkFor } from "@/lib/analytics/tournament-env";
import { armReads, envFitMaps, pitchLhbShareFor, referenceFits, type EnvFitInput } from "@/lib/analytics/env-fit";
import { bothHands, loadObservedBook, observedRunsFrom, OBS_K_DEFAULT, seriesLevels, seriesSide } from "@/lib/analytics/observed-blend";
import { OBS_K_OWN_SERIES } from "@/lib/analytics/calibration";
import { staffStaminaRuns } from "@/lib/roster-objective";
import { armRole } from "@/lib/card-fit";
import { fitRules } from "@/lib/card-fit-load";
import { exportsPredate } from "@/lib/set-evidence-server";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { CircleDot, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/empty-state";
import { TierBadge } from "@/components/tier-badge";
import { cardArtUrl } from "@/lib/card-art";
import { isTier } from "@/lib/tiers";
import { CardFitTable, NewCardsBoard } from "@/components/card-fit";
import { cardFit, cardRanks, newCardsFit } from "@/lib/card-fit-cache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function NewCards() {
  const { pulled, data } = await newCardsFit();
  if (!data.cards.length) return <p className="py-6 text-center text-sm text-muted-foreground">No new cards on file. Drop the shop list (or your collection) on Upload after a release.</p>;
  return <NewCardsBoard data={data} pulled={pulled} />;
}

async function FitFor({ id }: { id: number }) {
  return <CardFitTable data={await cardFit(id)} cardId={id} />;
}

const fitLoading = (what: string) => (
  <p className="animate-pulse py-6 text-center text-sm text-muted-foreground">{what}</p>
);
const asRows = <T,>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));
const f3 = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : n.toFixed(3).replace(/^0/, ""));
const f2 = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : n.toFixed(2));
const f1 = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(1)}`);
const fPct = (n: number) => `${(n * 100).toFixed(1)}%`;
/** A difference in the stat's own units: FIP to two places, wOBA to three without the leading zero. */
const fDiff = (d: number | null, isP: boolean) => (d == null || Number.isNaN(d) ? "—" : `${d >= 0 ? "+" : ""}${isP ? d.toFixed(2) : d.toFixed(3).replace(/^(-?)0/, "$1")}`);
const toneOf = (d: number | null) => (d != null && d > 0 ? "text-positive" : d != null && d < 0 ? "text-negative" : "");
/** Runs per unit of wOBA (observed-blend's WOBA_SCALE). */
const WOBA_SCALE = 1.25;
/** Batters faced per inning, where a line has no BF counter. */
const BF_PER_IP = 4.3;

type Obs = { card_id: number; series: string; is_pitcher: boolean; instances: number; pa: number; ip: number; bf: number | null; woba: number | null; fip: number | null; field_woba: number | null; field_fip: number | null };

/** One request's ranks for an event: every card on the page in one cached scoring, shared by each card's row. */
const ranksFor = cache((eventId: number, idsKey: string) => cardRanks(eventId, idsKey.split(",").map(Number)));

async function RankLine({ eventId, idsKey, cardId }: { eventId: number; idsKey: string; cardId: number }) {
  const data = await ranksFor(eventId, idsKey);
  const r = data?.cards.find((c) => c.cardId === cardId);
  if (!data || !r) return <span className="text-muted-foreground">not ranked: event not on file</span>;
  if (!r.legal) return <span className="text-muted-foreground">not legal here: {r.why.length ? `${r.why.map((w) => w.replace(/\.$/, "")).join("; ")}.` : "outside the event's rules."}</span>;
  if (!r.spots.length) return <span className="text-muted-foreground">no spot it can play here (glove floors, no DH)</span>;
  return (
    <span className="flex flex-col gap-0.5">
      {r.spots.slice(0, 3).map((s) => (
        <span key={s.spot} title={`${s.spot}: ${s.value.toFixed(1)} runs per 700 here as Build prices it (both hands${s.spot === "SP" || s.spot === "RP" ? "" : ", glove at the spot"}${s.variant ? ", your variant" : ""}, play in this event's series blended in). Rank ${s.rank} of the ${s.of} legal cards at ${s.spot} (base cards, as Where it fits counts them); ${s.mine.rank} of ${s.mine.of} among your own legal cards there with this one counted.`}>
          <span className="font-semibold text-foreground">{s.spot}</span> {f1(s.value)}{s.variant ? " (V)" : ""} · <span className="font-semibold text-foreground">{s.rank}</span> of {s.of.toLocaleString("en-US")} legal · {s.mine.rank} of {s.mine.of.toLocaleString("en-US")} with yours
        </span>
      ))}
      {r.spots.length > 3 && <span className="text-[11px]">+{r.spots.length - 3} more spot{r.spots.length === 4 ? "" : "s"}, each lower in its field</span>}
    </span>
  );
}

/** The projected line beyond the headline stat: K/9, BB/9, HR/9 and WHIP for an arm; slash, K% and BB% for a bat. */
function lineOf(p: NonNullable<ReturnType<typeof projectCard>>, lhp: number): string {
  if (p.kind === "pit") {
    const L = p.lines.vL as PitcherLine, R = p.lines.vR as PitcherLine, b = (k: keyof PitcherLine) => p.leftShare * L[k] + (1 - p.leftShare) * R[k];
    return `K/9 ${b("k9").toFixed(1)} · BB/9 ${b("bb9").toFixed(1)} · HR/9 ${b("hr9").toFixed(2)} · WHIP ${b("whip").toFixed(2)}`;
  }
  const L = p.lines.vL as HitterLine, R = p.lines.vR as HitterLine, b = (k: keyof HitterLine) => lhp * L[k] + (1 - lhp) * R[k];
  return `${f3(b("avg"))}/${f3(b("obp"))}/${f3(b("slg"))} · K ${fPct(b("kPct"))} · BB ${fPct(b("bbPct"))}`;
}

export default async function CardsPage({ searchParams }: { searchParams: Promise<{ q?: string; event?: string; id?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const eventId = sp.event ? Number(sp.event) : null;
  const cardId = sp.id && /^\d{1,9}$/.test(sp.id) ? Number(sp.id) : null;

  const events = await db.select({ id: tournaments.id, name: tournaments.name, envYear: tournaments.envYear, stadium: tournaments.stadium })
    .from(tournaments).where(eq(tournaments.retired, false)).orderBy(tournaments.name);
  const ev = eventId ? (await db.select().from(tournaments).where(eq(tournaments.id, eventId)))[0] ?? null : null;
  // The event read as Build reads it (card-fit-load fitRules): "default RE" is 2010, which is the PT default table.
  const envYear = ev ? fitRules(ev).envYear : null;
  const park = ev ? parkFor(ev.stadium) : null;
  const era = envYear != null ? eraFor(envYear)?.row ?? eraTable["0"] : eraTable["0"];
  // The field's hands, unless its exports predate the event's current format (as Build).
  const since = (ev?.restrictions as { formatSince?: string } | null)?.formatSince;
  const metaRow = ev?.series ? (await db.select().from(seriesMeta).where(eq(seriesMeta.series, ev.series)))[0] ?? null : null;
  const meta = metaRow && since && ev?.series && (await exportsPredate(ev.series, since)).stale ? null : metaRow;
  const lhp = meta?.lhpBfShare ?? 0.3, lhb = meta?.lhbPaShare ?? 0.35;
  const envs = projectionEnvs(era.rates, park?.row ?? null, lhb);
  const capped = (ev?.restrictions as { teamCap?: number | null } | null)?.teamCap != null;
  const envLabel = ev
    ? `${ev.name} · ${envYear ?? "PT default"} RE${park?.row ? ` @ ${park.label}` : " (no park factors on file → neutral)"} · field ${Math.round(lhp * 100)}% LHP`
    : "PT default engine, neutral park, 30% LHP";

  // One card by id, unless a different name was typed over it (then it's a search again).
  const byId = cardId != null ? (await db.select().from(cards).where(eq(cards.cardId, cardId)))[0] ?? null : null;
  const single = byId && (!q || q.toLowerCase() === byId.name.toLowerCase()) ? byId : null;
  const missingId = cardId != null && !byId && !q;
  const hits = single
    ? [single]
    : q.length >= 2
      ? await db.select().from(cards).where(ilike(cards.name, `%${q}%`)).orderBy(desc(cards.cardValue)).limit(40)
      : [];
  const ids = hits.map((c) => c.cardId);
  const idsKey = [...ids].sort((a, b) => a - b).join(",");

  const [latest] = await db.select({ id: uploads.id, at: uploads.uploadedAt }).from(uploads).where(eq(uploads.kind, "collection")).orderBy(desc(uploads.uploadedAt), desc(uploads.id)).limit(1);
  const owned = new Map<number, boolean>();
  const [, obs, universe, book] = ids.length ? await Promise.all([
    latest ? db.select({ cardId: collectionCards.cardId, isVariant: collectionCards.isVariant }).from(collectionCards)
      .where(sql`${collectionCards.uploadId} = ${latest.id} and ${inArray(collectionCards.cardId, ids)}`)
      .then((rows) => { for (const o of rows) if (o.cardId != null) owned.set(o.cardId, owned.get(o.cardId) || !!o.isVariant); }) : null,
    db.execute(sql`
      with f as (
        select series, is_pitcher, sum(woba * pa) / nullif(sum(pa), 0) woba, sum(fip * ip) / nullif(sum(ip), 0) fip
        from observed_card_stats group by 1, 2)
      select o.card_id, o.series, o.is_pitcher, max(o.instances) instances, sum(o.pa) pa, sum(o.ip) ip, sum((o.counters->>'BF')::float) bf,
        sum(o.woba * o.pa) / nullif(sum(o.pa), 0) woba, sum(o.fip * o.ip) / nullif(sum(o.ip), 0) fip, f.woba field_woba, f.fip field_fip
      from observed_card_stats o join f on f.series = o.series and f.is_pitcher = o.is_pitcher
      where o.card_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
      group by o.card_id, o.series, o.is_pitcher, f.woba, f.fip
      order by o.card_id, (sum(o.pa) + sum(o.ip) * 4.3) desc`).then((r) => asRows<Obs>(r)),
    // The whole catalogue, for each series' level on the model's scale.
    db.select({ cardId: cards.cardId, isPitcher: cards.isPitcher, bats: cards.bats, throws: cards.throws, role: cards.pitcherRole, ratings: cards.ratings }).from(cards),
    loadObservedBook(ids),
  ]) : [null, [] as Obs[], [], null];
  const obsBy = new Map<number, Obs[]>();
  for (const o of obs) obsBy.set(Number(o.card_id), [...(obsBy.get(Number(o.card_id)) ?? []), o]);

  /*
   * The engine's read (env-roster, Card Fit). The reference is ratings only, without the tournament-only
   * terms play can't see (env-fit referenceFits): it sets each series' level and is what play is set
   * against. The model adds those terms; the blend adds play: the event's own series at
   * OBS_K_OWN_SERIES when an event is picked, else every series at OBS_K_DEFAULT (play elsewhere
   * was tested and barely moves a card).
   */
  const opts = { era: era.rates, park: park?.row ?? null, roleTrust: 0.25, leagueLhbShare: lhb, eraYear: envYear ?? 2010, capped };
  const asInput = (c: { cardId: number; isPitcher: boolean | null; bats: string | null; throws: string | null; ratings: unknown }, role: string | null): EnvFitInput =>
    ({ cardId: c.cardId, isPitcher: c.isPitcher ?? false, bats: c.bats, throws: c.throws, role, ratings: (c.ratings ?? {}) as Record<string, number> });
  const ref = ids.length ? referenceFits(universe.map((c) => asInput(c, c.role)), opts) : null;
  const level = (id: number) => { const r = ref?.runsR.get(id), l = ref?.runsL.get(id); return r == null || l == null ? null : (1 - lhp) * r + lhp * l; };
  const levels = book && ref ? seriesLevels(book, level) : new Map<string, number>();
  const observed = book && ref ? observedRunsFrom(book, level, bothHands(ref), ev?.series ? { series: ev.series, ratingsMax: ev.ratingsMax, ownSeriesOnly: true } : undefined) : new Map();
  const input = hits.map((c) => asInput(c, c.pitcherRole));
  const engine = { ...opts, tournamentTerms: true };
  const modelFits = ids.length ? envFitMaps(input, engine) : null;
  const playFits = ids.length ? envFitMaps(input, { ...engine, observed, observedK: ev?.series ? OBS_K_OWN_SERIES : OBS_K_DEFAULT }) : null;
  /** All / vL / vR runs per 700 as Build prices the card: a reliever without the staff-stamina term (the pen slots price him so). */
  const reads = (fits: typeof modelFits, c: (typeof hits)[number]) => {
    const r = fits?.runsR.get(c.cardId), l = fits?.runsL.get(c.cardId);
    if (r == null || l == null) return null;
    if (!c.isPitcher) return { all: (1 - lhp) * r + lhp * l, vL: l, vR: r };
    const pen = armRole(c.pitcherRole, (c.ratings as Record<string, number> | null)?.Stamina) === "RP" ? staffStaminaRuns({ isPitcher: true, ratings: c.ratings as Record<string, number> }) : 0;
    return armReads(r - pen, l - pen, pitchLhbShareFor(c.throws));
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <SectionTabs section="cards" />
      <PageHeader
        eyebrow="Scout"
        title="Cards"
        description={<>Where a card fits for you in every current event, its projection and blend in one event&rsquo;s environment, and every series it has played. With no search: the new cards.</>}
      />

      <Card className="p-4">
        <form method="get" className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex min-w-48 flex-1 flex-col gap-1.5">
            <span className="label-eyebrow">Name</span>
            <span className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input name="q" defaultValue={q || single?.name || ""} placeholder="e.g. banks" minLength={2} className="pl-8" />
            </span>
          </label>
          <label className="flex min-w-60 flex-[2] flex-col gap-1.5">
            <span className="label-eyebrow">Read in</span>
            <select name="event" defaultValue={eventId ?? ""} className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">PT default engine, neutral park</option>
              {events.map((e) => <option key={e.id} value={e.id}>{e.name}{e.envYear ? ` · ${e.envYear}` : ""}{e.stadium ? ` · ${e.stadium}` : ""}</option>)}
            </select>
          </label>
          {/* Keeps the one card when only the event changes. */}
          {single && <input type="hidden" name="id" value={single.cardId} />}
          <Button type="submit">Show</Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">{envLabel}</p>
      </Card>

      {missingId && (
        <EmptyState icon="search" title="No such card" description={`No card with id ${cardId} in the card table.`} className="min-h-[30vh]" />
      )}
      {!single && !missingId && q.length < 2 && (
        <>
          <p className="text-sm text-muted-foreground">Type at least two letters of a card&rsquo;s name to look one up. Below: the newest cards, and where each would start for you. <Link href="/cards/highlights" className="font-medium text-primary hover:underline">See them as highlights</Link>.</p>
          <Suspense fallback={fitLoading("Placing the new cards in every current event…")}>
            <NewCards />
          </Suspense>
        </>
      )}
      {!single && q.length >= 2 && hits.length === 0 && (
        <EmptyState icon="search" title="No match" description={<>No card named like &ldquo;{q}&rdquo; in the card table.</>} className="min-h-[30vh]" />
      )}

      {hits.map((c) => {
        const p = projectCard({ isPitcher: c.isPitcher ?? false, bats: c.bats, throws: c.throws, ratings: (c.ratings ?? {}) as Record<string, number> }, envs, lhp);
        const model = reads(modelFits, c), blend = reads(playFits, c), o = observed.get(c.cardId);
        const rows = obsBy.get(c.cardId) ?? [];
        const isP = c.isPitcher ?? false;
        const own = owned.has(c.cardId) ? (owned.get(c.cardId) ? "owned (variant)" : "owned") : "not owned";
        const me = level(c.cardId);
        // Each series: the line the model expected against that field (the card's runs over the series' level, in this environment).
        let wSum = 0, projSum = 0, actSum = 0;
        const lines = rows.map((r) => {
          const v = isP ? r.fip : r.woba, fv = isP ? r.field_fip : r.field_woba;
          const d = v != null && fv != null ? (isP ? fv - v : v - fv) : null;
          const M = levels.get(seriesSide(r.series, isP));
          const projRuns = me != null && M != null ? me - M : null;
          const bfPerIp = r.bf && r.ip > 0 ? r.bf / r.ip : BF_PER_IP;
          // Runs per 700 into the stat's own units: FIP per 9 innings over his BF per inning; wOBA by its scale.
          const pd = projRuns == null ? null : isP ? (projRuns / 700) * bfPerIp * 9 : (projRuns / 700) * WOBA_SCALE;
          const pv = pd == null || fv == null ? null : isP ? fv - pd : fv + pd;
          const w = isP ? r.ip * bfPerIp : r.pa;
          if (projRuns != null && d != null && w > 0) {
            wSum += w; projSum += w * projRuns;
            actSum += w * (isP ? (d / 9 / bfPerIp) * 700 : (d / WOBA_SCALE) * 700);
          }
          return { r, v, fv, d, pv, pd };
        });
        const pooled = wSum > 0 ? { proj: projSum / wSum, act: actSum / wSum } : null;
        return (
          <Card key={c.cardId} className="flex gap-4 p-4">
            {/* Art as a background over a baseball mark: a card with no art on file shows the mark. */}
            <div aria-hidden className="relative hidden aspect-[2/3] w-24 shrink-0 self-start overflow-hidden rounded-md bg-muted ring-1 ring-border sm:block">
              <CircleDot className="absolute inset-0 m-auto size-8 text-muted-foreground/30" />
              <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${cardArtUrl(c.cardId)})` }} />
            </div>
            <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="font-display text-2xl font-semibold uppercase leading-none tracking-wide">{c.name}</h2>
              <span className="stat-value text-2xl leading-none text-muted-foreground">{c.cardValue}</span>
              {isTier(c.tier) && <TierBadge tier={c.tier} />}
              {owned.has(c.cardId) && <Badge variant="outline" className="border-positive/40 text-positive">{own}</Badge>}
            </div>
            <div className="mt-1 text-sm text-muted-foreground">{c.position}{c.pitcherRole ? ` ${c.pitcherRole}` : ""} · {isP ? `T ${c.throws ?? "?"}` : `B ${c.bats ?? "?"}`} · {c.year ?? "—"} · {c.cardType ?? ""}{!owned.has(c.cardId) && " · not owned"}</div>
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
              <div className="min-w-0 text-sm">
                <div className="label-eyebrow">Projection in this environment</div>
                <div className="overflow-x-auto">
                <table className="mt-1 font-mono text-xs tabular-nums [&_td:not(:first-child)]:whitespace-nowrap lg:[&_td]:whitespace-nowrap">
                  <tbody>
                    <tr><td className="pr-3 text-muted-foreground">{isP ? "FIP" : "wOBA"}</td><td className="pr-3">{p ? (isP ? f2(p.all) : f3(p.all)) : "—"}</td><td className="pr-3 text-muted-foreground">vL {p ? (isP ? f2(p.vL) : f3(p.vL)) : "—"}</td><td className="text-muted-foreground">vR {p ? (isP ? f2(p.vR) : f3(p.vR)) : "—"}</td></tr>
                    <tr title={isP ? "Runs saved per 700 batters faced as Build prices him: one number, his vL and vR blended by the hand he throws with (vL / vR: his read against each hand of batter)." : "Runs per 700 PA as Build prices him: vs RHP and vs LHP, weighted by the field's share of each."}>
                      <td className="pr-3 text-muted-foreground">runs / 700, model</td><td className="pr-3">{f1(model?.all)}</td><td className="pr-3 text-muted-foreground">vL {f1(model?.vL)}</td><td className="text-muted-foreground">vR {f1(model?.vR)}</td>
                    </tr>
                    <tr>
                      <td className="pr-3 text-muted-foreground">runs, blended with play</td><td className="pr-3 font-semibold">{f1(blend?.all)}</td>
                      <td className="pr-3 text-muted-foreground">vL {f1(blend?.vL)}</td><td className="text-muted-foreground">vR {f1(blend?.vR)}</td>
                    </tr>
                  </tbody>
                </table>
                </div>
                {p && <p className="mt-1 font-mono text-xs text-muted-foreground">{lineOf(p, lhp)}</p>}
                <p className="mt-1 text-xs text-muted-foreground">{o
                  ? `Play: ${Math.round(o.n).toLocaleString("en-US")} ${isP ? "BF" : "PA"} ${ev?.series ? `in ${ev.series}, weighed by age` : `across ${o.series} series`}, reading ${f1(o.runs)} against the model's ${f1(o.model)}.`
                  : ev?.series ? `No play in ${ev.series} on record: ratings alone.` : "No tournament play on record: ratings alone."}</p>
                <div className="mt-2 text-xs text-muted-foreground">
                  <div className="label-eyebrow">{ev ? `Rank in ${ev.name}` : "Rank"}</div>
                  <div className="mt-0.5 font-mono tabular-nums">
                    {ev
                      ? <Suspense fallback={<span className="animate-pulse">ranking among every legal card…</span>}><RankLine eventId={ev.id} idsKey={idsKey} cardId={c.cardId} /></Suspense>
                      : <span className="font-sans">Pick an event under Read in to rank it there{single ? "; every current event is in Where it fits, below" : ""}.</span>}
                  </div>
                </div>
                {p?.flags.length ? <p className="mt-1 text-xs text-warning">past the fitted range: {p.flags.map((f) => `${f.rating} ${f.value}`).join(", ")}</p> : null}
              </div>
              <div className="min-w-0 overflow-x-auto text-sm">
                <div className="label-eyebrow">Projected and actual, by series (each against that series&rsquo; field)</div>
                {rows.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">nothing on record: the projection at left is ratings alone</p> : (
                  <>
                  <table className="mt-1 w-full font-mono text-xs tabular-nums [&_td:not(:first-child)]:pl-3 [&_th:not(:first-child)]:pl-3 [&_th]:whitespace-nowrap">
                    <thead className="text-muted-foreground">
                      <tr>
                        <th className="text-left font-normal">series</th><th className="text-right font-normal">events</th><th className="text-right font-normal">{isP ? "IP" : "PA"}</th>
                        <th className="text-right font-normal">{isP ? "FIP" : "wOBA"}</th>
                        <th className="text-right font-normal" title={`What the model expected this card to post against that series' field, read in ${envLabel}: its runs over the average card that played the series, scored the same way (the blend's own comparison), turned back into ${isP ? "FIP over his batters faced per inning there" : "wOBA"}.`}>proj</th>
                        <th className="text-right font-normal">field</th><th className="text-right font-normal">vs field</th>
                        <th className="text-right font-normal" title="The projected line against the field: what vs field would read had he played to the model.">proj vs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map(({ r, v, fv, d, pv, pd }) => (
                        <tr key={r.series}>
                          <td className="max-w-[7rem] truncate sm:max-w-[11rem]" title={r.series}>{r.series}</td><td className="text-right">{r.instances}</td><td className="text-right">{isP ? Math.round(r.ip) : r.pa}</td>
                          <td className="text-right">{isP ? f2(v) : f3(v)}</td>
                          <td className="text-right text-muted-foreground">{isP ? f2(pv) : f3(pv)}</td>
                          <td className="text-right text-muted-foreground">{isP ? f2(fv) : f3(fv)}</td>
                          <td className={`text-right ${toneOf(d)}`}>{fDiff(d, isP)}</td>
                          <td className={`text-right ${toneOf(pd)}`}>{fDiff(pd, isP)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {pooled && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Over these {rows.length} series, by {isP ? "batters faced" : "PA"}: projected <span className={toneOf(pooled.proj)}>{f1(pooled.proj)}</span> runs / 700 against their fields, actual <span className={toneOf(pooled.act)}>{f1(pooled.act)}</span>: {Math.abs(pooled.act - pooled.proj) < 0.5 ? "on the projection" : `${Math.abs(pooled.act - pooled.proj).toFixed(1)} ${pooled.act > pooled.proj ? "better" : "worse"} than projected`}.
                    </p>
                  )}
                  </>
                )}
              </div>
            </div>
            </div>
          </Card>
        );
      })}
      {single && (
        <Suspense fallback={fitLoading(`Placing ${single.name} in every current event…`)}>
          <FitFor id={single.cardId} />
        </Suspense>
      )}
      {latest && <p className="text-xs text-muted-foreground">Ownership from the collection of {String(latest.at).slice(0, 10)}. Observed lines pool every instance of a series; &ldquo;vs field&rdquo; is the card against that series&rsquo; own average, which is the read the blend uses; &ldquo;proj&rdquo; is the line the model expected there, in the environment read above.</p>}
    </div>
  );
}
