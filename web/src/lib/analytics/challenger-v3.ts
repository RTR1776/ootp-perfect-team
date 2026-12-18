import weights from "@/data/pitching-v3.json";
import type { EnvFitInput } from "./env-fit";
import type { ParkRow } from "./tournament-env";
import { pitchLhbShareFor } from "./pitcher-platoon";

/** Additional runs saved per 700 BF over V2. Fit to both hands together.
 * Use card roles only. Realized usage and team defense are diagnostic variables.
 */
export function v3Adjustment(card: EnvFitInput, park: ParkRow | null, share?: number) {
  if (!card.isPitcher) return 0;
  const r = card.ratings;
  const pl = share ?? pitchLhbShareFor(card.throws);
  const [stuff, control, phr, pbabip] = ["Stuff", "Control", "pHR", "pBABIP"].map(key => {
    const l = r[key + " vL"], right = r[key + " vR"];
    return l > 0 && right > 0 ? (pl * l + (1 - pl) * right - 110) / 40 : NaN;
  });
  if (![stuff, control, phr, pbabip].every(Number.isFinite)) return 0;
  const left = Number(card.throws === "L");
  const gb = ((r.GB ?? 2) - 2) / 2;
  const stamina = ((r.Stamina ?? 65) - 65) / 40;
  const relief = Number(card.role === "RP" || card.role === "CL");
  const avg = park ? ((park.avgL + park.avgR) / 2 - 1) * 10 : 0;
  const hr = park ? ((park.hrL + park.hrR) / 2 - 1) * 4 : 0;
  const features: typeof weights = {
    stuff, control, phr, stuff2: stuff ** 2, control2: control ** 2, phr2: phr ** 2,
    left, hold: ((r.Hold ?? 70) - 70) / 50, gb, pbabip, pbabip2: pbabip ** 2,
    contact: pbabip * stuff, ground: pbabip * gb, relief, closer: Number(card.role === "CL"),
    stamina, low: Math.min(stamina + .75, 0), reliefStuff: relief * stuff,
    reliefControl: relief * control, reliefStamina: relief * stamina,
    parkHR: hr * phr, parkGround: hr * gb, parkStuff: avg * stuff,
    parkLeft: park ? (park.hrL - park.hrR) * left * 4 : 0, parkGB: avg * gb,
  };
  return (Object.keys(weights) as (keyof typeof weights)[])
    .reduce((sum, key) => sum + weights[key] * features[key], 0);
}
