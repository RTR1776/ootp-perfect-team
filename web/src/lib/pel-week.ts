/** Server-side only. A missing or expired private forecast leaves the base model intact. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface PelWeek {
  end: string;
  lhp: number;
  hits: Record<string, number>;
  arms: Record<string, number>;
  parks: Record<string, Record<string, number>>;
}

export function inWeek(week: PelWeek, now: Date): boolean {
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const end = Date.parse(week.end);
  const elapsed = end - Date.parse(local);
  return new Date(end).getUTCDay() === 0 && elapsed >= 0 && elapsed < 7 * 86400000;
}

export async function pelWeek(family: string, year: number, now = new Date()): Promise<PelWeek | undefined> {
  if (family !== "PEL" || year !== 2010) return;
  try {
    if(process.env.DATABASE_URL) {
      const {forecastFor}=await import("./week-store");
      const {sunday}=await import("./week-metrics");
      const {chicagoDay}=await import("./format");
      return await forecastFor(sunday(chicagoDay(now)!));
    }
    const week = JSON.parse(await readFile(join(process.cwd(), ".pel-week.json"), "utf8")) as PelWeek;
    if (week.hits && week.arms && week.parks && week.lhp > 0 && week.lhp < 1 && inWeek(week, now)) return week;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn("Could not read the private PEL forecast.");
  }
}
