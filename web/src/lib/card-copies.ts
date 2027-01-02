/**
 * Which copy of a card to play, where the event rations variants.
 *
 * A pool holds each card once, in one form. Where variants are free that is
 * the variant, and nothing is lost. Under a variant cap it is a choice the
 * search has to make, and until 2027-01-02 neither search made it: /build's
 * Optimise kept the base copy of every card (Daily Silver Slots, cap 11: the
 * base Francisco Liriano called the best roster there is while L.J. owned the
 * variant), and env-roster only had the variant, so once the cap was full it
 * could not play a good base copy of a card he owns both ways.
 *
 * So under a cap the pool carries the OTHER copy too, as its own entry with
 * the negative id (`otherCopyId`; two-way cardIdOf, unitOf and twoWayForm all
 * read a negative id as another copy of the card, as lib/weekly-boards does).
 * Both entries carry one `player`, so the one-card-per-player rule lets a
 * roster hold one of them. `copiesPicked` turns a board back into card ids
 * and the copy each card is played in.
 */
import type { FillCard, FillResult } from "./roster-fill";
import type { RosterRules } from "./roster-rules";
import { cardIdOf, unitOf } from "./two-way";

/** The pool id of a card's other copy. */
export const otherCopyId = (id: number): number => -id;

/** How many variants the event allows, or null where they are free. */
export function variantRoom(rules: Pick<RosterRules, "restrictions">): number | null {
  const rx = rules.restrictions;
  return rx?.variantsAllowed === false ? 0 : rx?.variantCap ?? null;
}

/** Whether the search has to choose copies here: some variants allowed, but only so many. */
export function rationsVariants(rules: Pick<RosterRules, "restrictions">): boolean {
  const room = variantRoom(rules);
  return room != null && room > 0;
}

/**
 * The pool with the other copy of every card he owns both ways, in an event
 * that rations variants; the pool as it is anywhere else. `other` builds that
 * copy (ratings and `variant`), or null when it can't be scored.
 */
export function withOtherCopies<T extends FillCard>(pool: readonly T[], rules: Pick<RosterRules, "restrictions">, other: (c: T) => T | null): { pool: T[]; added: T[] } {
  if (!rationsVariants(rules)) return { pool: [...pool], added: [] };
  const added: T[] = [];
  const out = pool.map((c) => {
    const o = c.baseOwned && c.variantOwned ? other(c) : null;
    if (!o) return c;
    const player = c.player ?? `#${cardIdOf(c.cardId)}`;
    added.push({ ...o, cardId: otherCopyId(c.cardId), player });
    return { ...c, player };
  });
  return { pool: [...out, ...added], added };
}

/** A board's slots by the pool's own ids, and the copy each card whose other copy was picked is played in. */
export function copiesPicked(slots: FillResult, isVariant: (id: number) => boolean | undefined): { slots: FillResult; forms: Record<number, boolean> } {
  const out: FillResult = {}, forms: Record<number, boolean> = {};
  for (const [k, id] of Object.entries(slots)) {
    out[k] = Math.abs(id);
    if (id < 0) forms[-id] = isVariant(id) ?? false;
  }
  return { slots: out, forms };
}

/**
 * Play the variant of every rostered card while the cap has room, the one
 * worth most first. The search stops within a fraction of a run of the best,
 * which can leave a bench bat on his base copy with variants to spare.
 */
export function spendVariants(slots: FillResult, pool: readonly FillCard[], rules: Pick<RosterRules, "restrictions">, objective: (s: FillResult) => number): FillResult {
  const room = variantRoom(rules);
  if (room == null || room <= 0) return slots;
  const byId = new Map(pool.map((c) => [c.cardId, c]));
  let now = slots;
  for (;;) {
    const units = [...new Set(Object.values(now).map(unitOf))];
    const idsOf = (u: number) => [...new Set(Object.values(now))].filter((id) => unitOf(id) === u);
    if (units.filter((u) => idsOf(u).some((id) => byId.get(id)?.variant)).length >= room) return now;
    const was = objective(now);
    let best: { slots: FillResult; gain: number } | null = null;
    for (const u of units) {
      const ids = idsOf(u);
      if (!ids.every((id) => byId.get(id)?.variant === false && byId.get(otherCopyId(id))?.variant)) continue;
      const next = Object.fromEntries(Object.entries(now).map(([k, id]) => [k, unitOf(id) === u ? otherCopyId(id) : id]));
      const gain = objective(next) - was;
      if (gain >= -1e-9 && (!best || gain > best.gain)) best = { slots: next, gain };
    }
    if (!best) return now;
    now = best.slots;
  }
}

/**
 * Which base copies named by a saved board open as the variant he owns now.
 * All of them where variants are free. Under a cap, all of them when they fit
 * beside the variants already on the board; when they don't, none (Optimise
 * picks between them). `upgradable`: he owns the variant and it can be scored.
 */
export function freeUpgrades(ids: Iterable<number>, forms: Record<number, boolean>, rules: Pick<RosterRules, "restrictions">, upgradable: (id: number) => boolean): Set<number> {
  const room = variantRoom(rules);
  const on = [...new Set(ids)];
  const up = on.filter((id) => !forms[id] && upgradable(id));
  if (room == null) return new Set(up);
  const variants = new Set([...on.filter((id) => forms[id]), ...up].map(unitOf));
  return variants.size <= room ? new Set(up) : new Set();
}
