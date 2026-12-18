import { V5, rangePremium } from "./challenger-v5";
import recovery from "@/data/v4-recovery.json";

// Public build switch so the server, client and search worker agree.
export const V4 = V5 || process.env.NEXT_PUBLIC_OOTP_CHALLENGER_V4 === "1";
type Ratings = Record<string, number>;
const importance: Record<string, number> = { SS: 1, CF: 1, LF: .85, "3B": .7, RF: .3, "2B": .3, "1B": .12 };
const neutral: Record<string, number> = { SS: 100, CF: 100, LF: 75, "3B": 82, RF: 75, "2B": 92, "1B": 50 };

// Retain position eligibility and most of the existing composite glove grade.
export function rangeRuns(pos: string, r: Ratings, final = V5) {
  const range = r[pos.endsWith("F") ? "OF Range" : "Infield Range"];
  if (!importance[pos] || !(range > 0) || !(r["Pos Rating " + pos] > 0)) return 0;
  const extra = .11 * importance[pos] * (range - neutral[pos]);
  return final ? rangePremium(pos,extra) : extra;
}

export function contactProfile(r: Ratings) {
  // Card export coding runs from 0 (extreme ground ball) to 4 (extreme fly ball).
  const ground = Math.max(-1, Math.min(1, (2 - (r.GB ?? 2)) / 2));
  const stuff = r.Stuff ?? ((r["Stuff vL"] ?? 110) + (r["Stuff vR"] ?? 110)) / 2;
  const contact = Math.max(-.2, Math.min(.2, (110 - stuff) / 250));
  return { inf: contact + .35 * ground, out: contact - .35 * ground };
}

export function readiness(pitches: number[], stamina: number) {
  let burden = -recovery[5];
  for (let d = 0; d < 5; d++) burden += recovery[d] * (pitches[d] ?? 0);
  return Math.max(0, 100 - Math.max(0, burden) *
    (1 + recovery[6] * Math.max(-1, Math.min(1, (30 - stamina) / 30))));
}

// Stress scenario, not a claim about game schedules. Include the longer finals.
export function stretches(mode?: string | null) {
  const lengths = Array.from((mode ?? "").matchAll(/(?:bo|best.of.?)\s*(\d+)/gi), m => Number(m[1]));
  if (/round robin/i.test(mode ?? "")) lengths.unshift(15);
  return lengths.length ? lengths.map(n => Math.min(60, Math.max(1,n))) : [7];
}

// Project each role's share of pitches over consecutive games, with 16-pitch
// appearances. Average over possible starting phases. Less fresh arms lose
// high-leverage work first. Return a per-slot cost in runs per 700 BF.
export function penPlan(mode: string | null | undefined, shares: number[], leverage: number[], dailyPitches: number) {
  const days = stretches(mode);
  const total = days.reduce((a,b) => a+b,0);
  const sum = shares.reduce((a,b) => a+b,0);
  const plans = shares.map(w => {
    const perGame = dailyPitches * w / sum;
    const histories: number[][] = [];
    for (let phase = 0; phase < 8; phase++) {
      const recent: number[] = [];
      let work = phase * 2;
      for (const n of days) {
        for (let day = 0; day < n; day++) {
          work += perGame;
          const pitches = Math.floor(work / 16) * 16;
          if (pitches) histories.push(recent.slice(0,5));
          recent.unshift(pitches);
          work -= pitches;
        }
        recent.unshift(0);
      }
    }
    const costs = new Map<number,number>();
    return (stamina: number) => {
      if (!costs.has(stamina)) {
        const loss = histories.reduce((a,h) => a + Math.max(0, 85 - readiness(h,stamina)),0);
        costs.set(stamina, .12 * loss / Math.max(1,histories.length));
      }
      return costs.get(stamina)!;
    };
  });
  const urgency = Math.min(1.3, Math.max(.7, 7 / total));
  const raw = shares.map((x,i) => x * leverage[i] ** urgency);
  const norm = raw.reduce((a,b) => a+b,0) || 1;
  return { cost: plans, tilt: raw.map(x => x * raw.length / norm) };
}
