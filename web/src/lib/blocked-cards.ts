/**
 * Cards L.J. never wants on a roster, whatever they score. Every build skips them:
 * scripts/env-roster.ts (so current-rosters too), the Build page's fill and Optimise,
 * the weekly boards, and the league's best team.
 *
 * Only his word puts a card here. One he locks on the page or names with --must is his choice
 * and still plays. Drafts don't read this: the pack decides those.
 */
import { cardIdOf } from "./two-way";

export const BLOCKED_CARDS: ReadonlyMap<number, string> = new Map([
  // 40, a cheap left-handed bench bat the cap events kept picking (L.J. 12-31: "Block Partridge").
  [87764, "Jay Partridge"],
]);

/** Is this card (either copy, either role) blocked from every build? */
export const isBlocked = (id: number): boolean => BLOCKED_CARDS.has(cardIdOf(id));

/** The blocked cards in a pool, less any he locked. */
export const blockedIn = (ids: Iterable<number>, locked: ReadonlySet<number> = new Set()): number[] =>
  [...ids].filter((id) => isBlocked(id) && !locked.has(id));
