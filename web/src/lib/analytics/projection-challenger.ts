/** Shadow estimates only. Keep the base projections and roster prices intact. */
import { FIP_CONSTANT } from "./league";
import type { CardProjection, PitcherLine } from "./projections";

export type Metric = "fip" | "woba" | "k9" | "bb9" | "hr9" | "hp9";
export type Sample = { weight: number; projected: number; actual: number };
export type Fit = { center: number; target: number; slope: number; count: number };
export type History = Partial<Record<Metric, Fit>>;

export function fitPrior(rows: Sample[], metric: Metric): Fit | undefined {
  const min = metric === "woba" ? 100 : 33;
  const valid = rows.filter(r => r.weight > 0 && [r.weight, r.projected, r.actual].every(Number.isFinite));
  const qualified = valid.filter(r => r.weight >= min);
  if (qualified.length < 10) return;
  const weight = valid.reduce((s,r) => s + r.weight, 0);
  const center = valid.reduce((s,r) => s + r.projected * r.weight, 0) / weight;
  const target = valid.reduce((s,r) => s + r.actual * r.weight, 0) / weight;
  let xy = 0, xx = 0;
  for (const r of qualified) {
    const x = r.projected - center;
    xy += r.weight * x * (r.actual - target);
    xx += r.weight * x * x;
  }
  // Bound noisy single-event slopes. Keep hitter spread and rare HBP spread fixed.
  const slope = metric === "woba" || metric === "hp9" || xx < 1e-8
    ? 1 : Math.max(0.5, Math.min(2.5, xy / xx));
  return { center, target, slope, count: qualified.length };
}

export function estimate(base: number, fit?: Fit) {
  if (!fit) return { base, shift: base, challenger: base };
  const delta = base - fit.center;
  return { base, shift: fit.target + delta, challenger: fit.target + fit.slope * delta };
}

export function fipFromRates(r: Record<"k9" | "bb9" | "hr9" | "hp9", number>) {
  return FIP_CONSTANT + (13 * r.hr9 + 3 * (r.bb9 + r.hp9) - 2 * r.k9) / 9;
}

/** Reconstruct the implicit HBP term so the components add back to the headline. */
export function pitchComponents(p: CardProjection) {
  const mix = (k: "k9" | "bb9" | "hr9") =>
    p.leftShare * (p.lines.vL as PitcherLine)[k] + (1 - p.leftShare) * (p.lines.vR as PitcherLine)[k];
  const k9 = mix("k9"), bb9 = mix("bb9"), hr9 = mix("hr9");
  return { k9, bb9, hr9, hp9: (9 * (p.all - FIP_CONSTANT) - 13 * hr9 + 2 * k9) / 3 - bb9 };
}

export function challengeCard(p: CardProjection, history: History = {}) {
  const headline = estimate(p.all, history[p.kind === "pit" ? "fip" : "woba"]);
  if (p.kind === "hit") return headline;
  const rates = pitchComponents(p);
  for (const key of ["k9", "bb9", "hr9", "hp9"] as const) {
    rates[key] = Math.max(0, estimate(rates[key], history[key]).challenger);
  }
  return { ...headline, rates, componentFip: fipFromRates(rates) };
}
