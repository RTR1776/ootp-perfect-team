/**
 * Two-way cards: a card that can both pitch and hit (L.J., 2026-10-16: "how
 * would you not include Shohei - he can pitch and hit? … make sure this is
 * applied to all two way players - there are a lot of older ones that can
 * pitch").
 *
 * The card table lists each card in one role. Ohtani's 2026 Live card is a DH
 * (`is_pitcher` false) with full pitching ratings (Stuff 119, Control 78, pHR
 * 111, Stamina 82), so every builder priced him as a bat only and never saw the
 * best starter on the roster. The same holds the other way round: Ruth's 1916
 * card is an SP with Power vR 133.
 *
 * How it is handled: a pool carries the card's OTHER role as a second form, a
 * copy with `isPitcher` flipped and its own id (`twoWayId`, the card id plus
 * TWO_WAY_OFFSET). The form shares the card's player, so the one-card-per-player
 * rule (`samePlayer`) lets a roster use it one way or the other, not both, and
 * everything downstream (fit maps, fill, climb, objective) works on it as on
 * any card. Anything that leaves the builder — a saved slot, a load file, a
 * price or art lookup, an OOTP filter — goes back through `cardIdOf`.
 *
 * One card in both roles (2026-10-31): a card and its form count as one roster
 * unit (`unitOf`) for size, value, variants and tier slots, within the limits
 * of `dualUseOk`. env-roster's dual phase searches it; roster-objective prices
 * the starter's field days lost to his starts.
 *
 * "Pos Rating P" does not say who can pitch: Sam Bankhead's SS card has P 163
 * and Stuff 38, Ohtani P 72 and Stuff 119. So the gate is the ratings
 * themselves, and the model prices the rest: a hitter with real pitching
 * splits (canPitch) gets an arm form; a pitcher whose bat averages BAT_FLOOR
 * or more over Power, Eye, Avoid Ks, BABIP and Gap gets a bat form (DH, plus
 * any field position the card rates above 0). 130 hitter cards and 204
 * pitcher cards pass on the 2026-10-16 card table.
 */

/** Added to a card id for its other-role form. Card ids are 5 digits. */
export const TWO_WAY_OFFSET = 10_000_000;

/**
 * A pitcher's bat below this average (Power, Eye, Avoid Ks, BABIP, Gap) is
 * left out of the bat pool. Only keeps the pool small: a bat that low never
 * beats a real hitter in any tier, so the model would not pick it anyway.
 */
export const BAT_FLOOR = 40;

const SPLIT_KEYS_ARM = ["Stuff", "Control", "pHR", "pBABIP"] as const;
const BAT_KEYS = ["Power", "Eye", "Avoid Ks", "BABIP", "Gap"] as const;

/** The card id behind a pool id: a two-way form's own card, and a variant form's (negative id) too. */
export function cardIdOf(id: number): number {
  const a = Math.abs(id);
  return a >= TWO_WAY_OFFSET ? a - TWO_WAY_OFFSET : a;
}

/** The roster unit an id belongs to: a card and its other-role form are one card on the roster (sign kept, so a variant stays its own unit). */
export function unitOf(id: number): number {
  const a = Math.abs(id), s = id < 0 ? -1 : 1;
  return s * (a >= TWO_WAY_OFFSET ? a - TWO_WAY_OFFSET : a);
}

/**
 * Whether a board uses a two-way card in both roles in a way the game plays.
 * L.J., 2026-10-31: Ed Rile "crushing bat at 1B and full on SP"; in the PTCS 7
 * Championship Open 35 of the 36 teams carrying him did both (about 4.2 PA a
 * game and a rotation turn). A starter can hold a lineup or bench spot; a
 * reliever only a bench spot (a fielder is not brought in to relieve).
 */
export function dualUseOk(slots: Record<string, number>): boolean {
  const keysOf = new Map<number, string[]>();
  for (const [k, id] of Object.entries(slots)) { const a = keysOf.get(id); if (a) a.push(k); else keysOf.set(id, [k]); }
  for (const [id, keys] of keysOf) {
    const other = keysOf.get(otherFormId(id));
    if (!other) continue;
    const all = [...keys, ...other];
    const reliever = all.some((k) => k === "CL" || /^RP\d/.test(k));
    const lineup = all.some((k) => /^[RL]:/.test(k));
    if (reliever && lineup) return false;
  }
  return true;
}

/**
 * The two-way cards a board uses in both roles, by unit (`unitOf`): each is one
 * roster spot holding two slots, so the board needs one bench key more than a
 * shape that counts every slot as a card (env-roster's dual phase adds it).
 */
export function bothRoles(slots: Record<string, number>): number[] {
  const on = new Set(Object.values(slots));
  return [...new Set([...on].filter((id) => !isTwoWayForm(id) && on.has(otherFormId(id))).map(unitOf))];
}

/** A staff slot can share a roster spot with an R-board bat or bench
 * player. A left-only starter isn't in the shape's guaranteed slot count.
 * Validate both lineups when checking whether a reliever can double up. */
export function sharedShapeSlots(slots: Record<string, number | null | undefined>): number {
  const filled: Record<string, number> = {};
  const staff = new Set<number>();
  const bats = new Set<number>();
  for (const [key, id] of Object.entries(slots)) {
    if (id == null) continue;
    filled[key] = id;
    if (key === "CL" || /^(SP|RP)\d/.test(key)) staff.add(id);
    else if (!key.startsWith("L:")) bats.add(id);
  }
  if (!dualUseOk(filled)) return 0;
  return new Set([...staff].filter(id => bats.has(otherFormId(id))).map(unitOf)).size;
}

/** How many players a board holds: a card and its other-role form are one (`unitOf`). */
export function playersOn(slots: Record<string, number>): number {
  return new Set(Object.values(slots).map(unitOf)).size;
}

/**
 * What a two-way starter's lineup spot gives back on the days he pitches, on one
 * board, in the caller's units (a slot value, or runs before the board's weight).
 * The caller multiplies it by his share of the starts.
 *
 * No DH: he is off the field, and the best sub plays his spot (his bat that day is
 * the pitcher's: roster-objective starterBat credits it). With a DH he bats for
 * himself on the days he starts (L.J. 2026-11-14; Ed Rile took about 4.2 PA a game
 * in the PTCS 7 Championship Open, an everyday bat): at DH he gives back nothing; at
 * a field spot he moves to DH, and the regular DH sits or takes the spot, whichever
 * leaves the better field (`dhAtSpot`), else the best sub plays it. Never below 0:
 * a start day can't make the everyday lineup better.
 *
 * `mine`: him at his spot. `mineAtDh`: him at DH. `dhNow`: the regular DH at DH
 * (null when the DH spot is empty). `dhAtSpot`: the regular DH at his spot (null
 * where that card can't play it). `subs`: each sub at his spot (bench cards, the
 * card he displaced).
 */
export function startDayLoss(p: {
  dh: boolean; atDh: boolean; mine: number; subs: readonly number[];
  mineAtDh?: number | null; dhNow?: number | null; dhAtSpot?: number | null;
}): number {
  const bestSub = (xs: readonly (number | null | undefined)[]) => {
    let b = -Infinity;
    for (const x of xs) if (x != null && x > b) b = x;
    return Number.isFinite(b) ? b : 0;
  };
  if (!p.dh) return p.mine - bestSub(p.subs);
  if (p.atDh) return 0;
  return Math.max(0, p.mine + (p.dhNow ?? 0) - (p.mineAtDh ?? p.mine) - bestSub([...p.subs, p.dhAtSpot]));
}

export function twoWayId(cardId: number): number {
  return cardId + TWO_WAY_OFFSET;
}

export function isTwoWayForm(id: number): boolean {
  return Math.abs(id) >= TWO_WAY_OFFSET;
}

/** The pool id of a card's other-role form (either way round, variants keep their sign); it may not be in the pool. */
export function otherFormId(id: number): number {
  const a = Math.abs(id), s = id < 0 ? -1 : 1;
  return s * (a >= TWO_WAY_OFFSET ? a - TWO_WAY_OFFSET : a + TWO_WAY_OFFSET);
}

/**
 * A hitter card that can pitch: real pitching splits, pBABIP included. A
 * plain bat reads 1 on all of them; a handful of position players carry
 * mop-up Stuff/Control/pHR (Stuff ~40) with pBABIP left at 1, and the model
 * mis-reads a blank pBABIP, so those are left out (Tyler Fitzgerald, Craig
 * Reynolds, Pepper Martin, George Van Haltren, 2026-10-16).
 */
export function canPitch(ratings: Record<string, number> | null | undefined): boolean {
  const r = ratings ?? {};
  return SPLIT_KEYS_ARM.every((k) => (r[`${k} vL`] ?? 0) > 1 && (r[`${k} vR`] ?? 0) > 1);
}

/** A pitcher card with a bat worth pricing (see BAT_FLOOR). */
export function canHit(ratings: Record<string, number> | null | undefined): boolean {
  const r = ratings ?? {};
  if (!((r["Power vR"] ?? 0) > 1 && (r["Power vL"] ?? 0) > 1)) return false;
  const avg = BAT_KEYS.reduce((s, k) => s + (r[k] ?? 0), 0) / BAT_KEYS.length;
  return avg >= BAT_FLOOR;
}

/** Can this card play the role it is not listed in? */
export function hasOtherRole(c: { isPitcher: boolean | null; ratings: Record<string, number> | null | undefined }): boolean {
  return c.isPitcher ? canHit(c.ratings) : canPitch(c.ratings);
}

/**
 * The card's other-role form, or null. `role` is cleared for an arm form (a
 * hitter card has no pitcher role, so it may start or relieve; stamina sets
 * how the model uses it) and for a bat form.
 */
export function twoWayForm<T extends { cardId: number; isPitcher: boolean | null; role?: string | null; ratings: Record<string, number> }>(c: T): T | null {
  if (isTwoWayForm(c.cardId) || !hasOtherRole(c)) return null;
  return { ...c, cardId: c.cardId < 0 ? -twoWayId(-c.cardId) : twoWayId(c.cardId), isPitcher: !c.isPitcher, role: null };
}

/** A pool with every two-way card's other-role form appended. */
export function withTwoWayForms<T extends { cardId: number; isPitcher: boolean | null; role?: string | null; ratings: Record<string, number> }>(pool: readonly T[]): T[] {
  const out = [...pool];
  for (const c of pool) {
    const f = twoWayForm(c);
    if (f) out.push(f);
  }
  return out;
}

const ARM_SLOT = /^(SP\d+|RP\d+|CL)$/;
export const isArmSlot = (slot: string): boolean => ARM_SLOT.test(slot);

/**
 * The pool id a saved slot means: a saved roster stores the card id, so an
 * arm slot held by a hitter card (or a lineup slot held by a pitcher card)
 * is that card's two-way form when the pool has one.
 */
export function formIdForSlot(cardId: number, slot: string, has: (id: number) => { isPitcher: boolean | null } | undefined): number {
  const c = has(cardId);
  const arm = isArmSlot(slot.includes(":") ? slot.split(":")[1]! : slot);
  if (c && Boolean(c.isPitcher) === arm) return cardId;
  const f = has(twoWayId(cardId));
  return f && Boolean(f.isPitcher) === arm ? twoWayId(cardId) : cardId;
}
