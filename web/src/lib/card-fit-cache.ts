/**
 * Card Fit's reads, cached for the pages that show them: /cards (the New
 * table and one card's fit) and /cards/highlights (the same new cards as
 * tiles). Both read one cache entry, so whichever page loads first warms the
 * other.
 *
 * Card Fit scores every card in every current event (seven seconds and up),
 * so each entry is keyed by everything it reads (card-fit-load fitVersion):
 * a new import, collection, shop list, rule change or saved roster makes a
 * new one. Server only.
 */
import { unstable_cache } from "next/cache";
import { fitVersion, loadCardFit, loadCardRanks, newCardIds, type CardFitData } from "@/lib/card-fit-load";

/** Bump when Card Fit's scoring changes, so cached results from the old code aren't served. */
const FIT_CODE = "fit-v10"; // v10 2027-01-02: a card's record is set against the ratings it had then (scripts/card-record.mts). v9 2026-12-17: 1994–2009 team weights starters 1.25 / pen 2 (calibration.ts TEAM_WEIGHTS). v8 2026-11-22: a two-way card in both roles at once (card-fit dualFitIn, from the 11-14 branch) and the DH start-day rule (two-way startDayLoss). v7 2026-11-17: arms priced on the staff as the objective prices it (card-fit staffValue: tilt, pen stamina, long men, a two-way starter's bat). v6 2026-11-12: Speed and Stamina stay outside the observed blend (env-fit referenceFits); harvested positions back on the cards. v5 2026-10-27: slots and cap hold the swap to a legal roster (card-fit Room). v4 2026-10-25: model review
/** Bump when newCardIds' result changes shape (v2: `variants`). */
const IDS_CODE = "new-ids-v2";

const cached = <T,>(fn: () => Promise<T>, key: string[]) => unstable_cache(fn, [FIT_CODE, ...key], { revalidate: 86_400, tags: ["card-fit"] })();

export interface NewCardsFit {
  /** Cards and variants new to his collection since the one before. */
  pulled: number[];
  /** Of those, the ones whose variant is what's new. */
  variants: number[];
  /** The newest week of shop lists. */
  shop: number[];
  /** Every one of them placed in every current event: the pulled first, then the shop's. */
  data: CardFitData;
}

/** The new card ids (shop and pulled), one cache entry per data version. */
export async function newIds(version?: string[]) {
  const v = version ?? (await fitVersion());
  const ids = await cached(newCardIds, [IDS_CODE, ...v]);
  return { ...ids, variants: ids.variants ?? [] };
}

/** The new cards (shop and pulled) with their fit, one cache entry per data version. */
export async function newCardsFit(version?: string[]): Promise<NewCardsFit> {
  const v = version ?? (await fitVersion());
  const ids = await newIds(v);
  const all = [...ids.pulled, ...ids.shop.filter((id) => !ids.pulled.includes(id))];
  const data = await cached(() => loadCardFit(all), ["new-fit", ...v]);
  return { pulled: ids.pulled, variants: ids.variants, shop: ids.shop, data };
}

/** One card's fit: a new card reads the new cards' entry; any other is scored on its own. */
export async function cardFit(id: number): Promise<CardFitData> {
  const version = await fitVersion();
  const ids = await newIds(version);
  return ids.pulled.includes(id) || ids.shop.includes(id)
    ? (await newCardsFit(version)).data
    : cached(() => loadCardFit([id]), ["card", String(id), ...version]);
}

/**
 * Cards ranked at their spots in one event (card-fit-load loadCardRanks), one
 * cache entry per event, card set and data version: the /cards panel's rank.
 */
export async function cardRanks(eventId: number, ids: readonly number[]) {
  const version = await fitVersion();
  const key = [...new Set(ids)].sort((a, b) => a - b);
  return cached(() => loadCardRanks(eventId, key), ["ranks", String(eventId), key.join(","), ...version]);
}
