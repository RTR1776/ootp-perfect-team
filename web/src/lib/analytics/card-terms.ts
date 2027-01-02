/**
 * TWO CORRECTIONS TO A CARD'S PRICE, built 2027-01-02 and OFF until the win test on the full archive passes them
 * (Docs/Projection Review 2027-01-02.md). Runs per 700, tournaments only.
 *
 *  - variant: the calibration shrinks every gap between cards by about half, and a variant's boost over its own base copy
 *    with it. Same card, same event, both copies played: bats gained 7.9 and were priced at 6.7 (4,069 pairs), arms 5.4 and
 *    4.5 (3,317 pairs).
 *  - hand: every bat is priced against the same average arm, but right-handers' Control is 90 against left-side bats and 101
 *    against right-side ones (Stuff 93 and 102). Left-side bats walk about 9% more against them than priced. The sizes are the
 *    league model's (LEAGUE_PLATOON, fitted on split exports), not refitted here. League prices add their own, so never both.
 *
 * TO SWITCH ONE ON for good: change its default below, then rerun `pnpm model:record`. The record is each card's gap from its
 * price, so a record built without a term would pay for it twice; card-record.test.ts fails until the two agree. To try one,
 * set its variable to 1.
 */
import { LEAGUE_PLATOON } from "./league-model";

export interface CardTerms { variant: boolean; hand: boolean }
export const NO_TERMS: CardTerms = { variant: false, hand: false };
export const CARD_TERMS: CardTerms = {
  variant: process.env.NEXT_PUBLIC_OOTP_VARIANT_TERM === "1",
  hand: process.env.NEXT_PUBLIC_OOTP_HAND_TERM === "1",
};
export const VARIANT_RUNS = { hit: 1.2, pit: 0.9 };

/** The terms switched on, by name, as card-record.json carries them. */
export const termNames = (t: CardTerms): string[] => (["variant", "hand"] as const).filter((k) => t[k]);

/**
 * `variant` says which copy is priced. Left out, a negative id is the variant (Card Fit, the record). The builder's negative id
 * is a card's OTHER copy, often the base one (lib/card-copies), so its cards must carry the flag.
 */
export function cardTermRuns(c: { cardId: number; isPitcher: boolean; bats: string | null; variant?: boolean | null }, board: "R" | "L", on: CardTerms): number {
  let v = 0;
  if (on.variant && (c.variant ?? c.cardId < 0)) v += c.isPitcher ? VARIANT_RUNS.pit : VARIANT_RUNS.hit;
  if (on.hand && !c.isPitcher && c.bats) v += LEAGUE_PLATOON[c.bats]?.[board === "R" ? "vR" : "vL"] ?? 0;
  return v;
}
