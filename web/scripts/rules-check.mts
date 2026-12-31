/**
 * Each current event's rules on file against the cards teams have fielded there since its format began: a rule
 * the exports break is stale (Friday Nightmare Cap kept "No LE" from its old format, 12-31). Writes nothing.
 *
 *   pnpm rules:check [--min 50]
 *
 * --min: plate appearances or batters faced below which a card is ignored (default 50). Live cards are left out
 * of the value check, because their value moves.
 */
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { cards, observedCardStats, tournaments } from "@/db/schema";
import { cardEligibility, type RosterRules } from "@/lib/roster-rules";

const at = process.argv.indexOf("--min"), MIN = at > 0 ? Number(process.argv[at + 1]) : 50;
const LIVE = 1;
const [events, stats, all] = await Promise.all([
  db.select().from(tournaments).where(and(eq(tournaments.isDraft, false), eq(tournaments.retired, false), isNotNull(tournaments.series))),
  db.select({ series: observedCardStats.series, cardId: observedCardStats.cardId, variant: observedCardStats.isVariant, days: observedCardStats.byDay }).from(observedCardStats),
  db.select().from(cards),
]);
const card = new Map(all.map((c) => [c.cardId, c]));
const bySeries = new Map<string, typeof stats>();
for (const s of stats) { const l = bySeries.get(s.series); if (l) l.push(s); else bySeries.set(s.series, [s]); }
let clean = 0, none = 0;
for (const e of events) {
  const rx = e.restrictions as (RosterRules["restrictions"] & { formatSince?: string }) | null;
  const since = rx?.formatSince ? Math.floor(Date.parse(rx.formatSince) / 864e5) : -Infinity;
  const rules: RosterRules = { name: e.name, dh: e.dh, ratingsMin: e.ratingsMin, ratingsMax: e.ratingsMax, cardYearMin: e.cardYearMin, cardYearMax: e.cardYearMax, isDraft: false, restrictions: rx };
  const broken = new Map<string, { n: number; play: number; top: string; topPlay: number }>();
  let play = 0;
  for (const s of bySeries.get(e.series!) ?? []) {
    const c = card.get(s.cardId), days = (s.days ?? []) as [number, number, number][];
    const n = days.filter(([d]) => d >= since).reduce((a, [, p]) => a + p, 0);
    if (!c || n < MIN) continue;
    play += n;
    const errors = cardEligibility({ cardId: c.cardId, name: c.name, val: c.cardType === LIVE ? null : c.cardValue, year: c.year, cardType: c.cardType, le: c.cardSubType === "LE" } as never, rules).errors.map((x) => x.code);
    if (s.variant && rx?.variantsAllowed === false) errors.push("variant");
    for (const code of errors) {
      const b = broken.get(code) ?? { n: 0, play: 0, top: "", topPlay: 0 };
      b.n++; b.play += n;
      if (n > b.topPlay) { b.topPlay = n; b.top = `${c.name} ${c.cardValue}${s.variant ? " VAR" : ""}`; }
      broken.set(code, b);
    }
  }
  if (!play) { none++; continue; }
  // A stray card or two is a mismatched export row, not a rule: under half a percent of play is let go.
  for (const [code, b] of broken) if (b.play < play * 0.005) broken.delete(code);
  if (!broken.size) { clean++; continue; }
  for (const [code, b] of broken) console.log(`STALE RULE? ${e.id} ${e.name}: ${code} broken by ${b.n} cards, ${((100 * b.play) / play).toFixed(1)}% of play since ${rx?.formatSince ?? "the start"}; most: ${b.top} (${b.topPlay})`);
}
console.log(`\n${clean} events agree with their exports, ${none} have no play on file since their format began`);
process.exit(0);
