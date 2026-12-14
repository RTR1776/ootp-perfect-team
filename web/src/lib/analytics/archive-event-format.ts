/** Determine which structured catalogue rules were in effect for an archived tournament. */
export interface ArchiveRules {
  env_year: number | null;
  stadium: string | null;
  restrictions: unknown;
}
export type ArchiveFormat = "cap" | "slots" | "cap+slots" | "neither" | "unknown";
export type ArchiveFormatSource = "catalogue" | "previous" | "unresolved";
export interface ArchivePricing {
  format: ArchiveFormat;
  source: ArchiveFormatSource;
  year: number | null;
  stadium: string | null;
  /** Unknown takes the straight line for exploratory output, never for the known-format A/B score. */
  capped: boolean;
}
const object = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const day = (v: unknown): string | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const ts = Date.parse(v);
  return Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) === v ? v : null;
};
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function restrictionFormat(raw: unknown): ArchiveFormat {
  const r = object(raw);
  if (!r) return "unknown";
  const { teamCap, slots, cards } = r;
  const cap = count(teamCap) && teamCap > 0;
  if (teamCap != null && !cap) return "unknown";
  let hasSlots = false;
  if (slots != null) {
    const s = object(slots);
    if (!s || (cards != null && (!count(cards) || cards === 0))) return "unknown";
    let total = 0;
    for (const [tier, n] of Object.entries(s)) {
      if (!/^[PDGSBI]$/.test(tier) || !count(n)) return "unknown";
      total += n;
    }
    if (total <= 0 || total > (typeof cards === "number" ? cards : 26)) return "unknown";
    hasSlots = true;
  }
  if (cap) return hasSlots ? "cap+slots" : "cap";
  // Explicit null is the parser's representation for no rule; hand edits can
  // delete a cap, so a valid slots rule with no cap mirrors the builder.
  if (hasSlots) return "slots";
  return teamCap === null && slots === null ? "neither" : "unknown";
}

export function archivedPricing(t: ArchiveRules, runDay: string | null): ArchivePricing {
  const r = object(t.restrictions);
  const unknown: ArchivePricing = { format: "unknown", source: "unresolved", year: t.env_year, stadium: t.stadium, capped: true };
  const from = (rules: unknown, source: Exclude<ArchiveFormatSource, "unresolved">, year: number | null, stadium: string | null): ArchivePricing => {
    const format = restrictionFormat(rules);
    return { format, source, year, stadium, capped: format === "cap" || format === "cap+slots" || format === "unknown" };
  };
  if (!r) return unknown;
  if (r.formatSince == null) {
    // A changed catalogue row without an effective date cannot date its rules.
    return r.previousFormat != null ? unknown : from(r, "catalogue", t.env_year, t.stadium);
  }
  const since = day(r.formatSince), played = day(runDay);
  if (!since || !played) return unknown;
  if (played >= since) return from(r, "catalogue", t.env_year, t.stadium);
  // The editor keeps only ONE previous snapshot. Never extrapolate it before
  // its own documented first-run date, even when the new format is known.
  const old = object(r.previousFormat);
  const oldRules = object(old?.restrictions), oldSince = day(oldRules?.formatSince);
  if (!old || !oldRules || !oldSince || oldSince >= since || played < oldSince) return unknown;
  const year = old.envYear === null || (count(old.envYear) && old.envYear > 0) ? old.envYear : null;
  const stadium = typeof old.stadium === "string" ? old.stadium : null;
  return from(oldRules, "previous", year, stadium);
}
