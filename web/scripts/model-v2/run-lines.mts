/**
 * Every card's line in every single run of every archived series, beside the ratings price in that event's environment.
 * What a card did in earlier runs can then be set against what it did next (record-test.py): on runs allowed, not FIP.
 *   run-lines.mts OUT.json      MV2_TOURDIR=Archive/Completed on the Mac reads the whole archive
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs"; import { isCompetitiveDumpFile } from "@/lib/analytics/dump-files"; import { parseDump } from "@/lib/analytics/dumps"; import { chicagoDay } from "@/lib/format";
import { sql } from "drizzle-orm"; import { db } from "@/db/client"; import { cards } from "@/db/schema";
import { referenceFits } from "@/lib/analytics/env-fit"; import { eraFor, parkFor } from "@/lib/analytics/tournament-env";
import { parseLeagueExport } from "@/lib/ingest/league"; import { scanForJimBeaters } from "@/lib/ingest/jim";
const dir = `../${process.env.MV2_TOURDIR ?? "Tourney Data/Cap Exports"}`;
const runDay = new Map<number, string>();
for (const d of ["../Tourney Data", "../Archive/dumps"]) if (existsSync(d)) for (const f of readdirSync(d).filter(isCompetitiveDumpFile)) for (const e of parseDump(readFileSync(`${d}/${f}`, "utf8"))?.events ?? []) if (e.start > 0) runDay.set(Number(e.id), chicagoDay(new Date(e.start * 1000)) ?? "");
const rowsOf = (r: any): any[] => (Array.isArray(r) ? r : r.rows ?? []);
const tours = rowsOf(await db.execute(sql`select series, slot, env_year y, stadium, restrictions->'previousFormat' prev, restrictions->>'formatSince' since from tournaments where series is not null`));
const by = new Map<string, any[]>(); for (const t of tours) by.set(t.series, [...(by.get(t.series) ?? []), t]);
const all = new Map((await db.select({ id: cards.cardId, p: cards.isPitcher, b: cards.bats, t: cards.throws, r: cards.ratings, role: cards.pitcherRole }).from(cards)).map((c) => [c.id, c]));
const files = new Map<string, [number, string][]>();
for (const f of readdirSync(dir)) { const m = /^(.+)_(\d+)\.csv$/i.exec(f); if (m && (by.get(m[1])?.length ?? 0) === 1) files.set(m[1], [...(files.get(m[1]) ?? []), [Number(m[2]), f]]); }
const out: any[] = [];
for (const [slug, fs0] of files) for (const old of [true, false]) {
  const t0 = by.get(slug)![0], day = (n: number) => (t0.slot != null ? runDay.get(t0.slot * 10000 + n) ?? null : null);
  // A run before the format change plays the event's old rules; an undated run of a changed event is left out.
  const fs = fs0.filter(([n]) => (t0.since ? (day(n) == null ? false : (day(n)! < t0.since) === old) : !old)); if (fs.length < 2) continue;
  if (old && !t0.prev) continue; const t = old ? { y: t0.prev.envYear ?? null, stadium: t0.prev.stadium ?? null, since: null } : t0, series = old ? `${slug}-pre` : slug; fs.sort((a, b) => a[0] - b[0]);
  const runs = fs.map(([run, f]) => {
    let st = parseLeagueExport(readFileSync(`${dir}/${f}`, "utf8"), f).stints; const jim = new Set<string | null>(scanForJimBeaters(st).flagged.map((x) => x.org)); st = st.filter((s) => !s.org || !jim.has(s.org));
    const L = new Map<number, any>();
    for (const s of st) { if (s.cid == null || s.isVariant || (s.pa <= 0 && s.ip <= 0)) continue; const c = all.get(s.cid); if (!c || c.p !== s.isPitcher) continue; const l = L.get(s.cid) ?? { id: s.cid, p: s.isPitcher ? 1 : 0, ip: 0, pa: 0, c: {} as Record<string, number> }; l.ip += s.ip; l.pa += s.pa; for (const k of ["BF", "Ra", "ER", "Ka", "BBa", "HRa", "HPa", "GS_p", "G_p", "AB", "H", "b1", "b2", "b3", "HR", "BB", "HP", "SF", "IBB", "K", "R", "SB", "CS", "ZR"]) if (s.stats[k]) l.c[k] = (l.c[k] ?? 0) + s.stats[k]; L.set(s.cid, l); }
    return { run, L: [...L.values()] };
  });
  const ids = new Set(runs.flatMap((r) => r.L.map((l) => l.id)));
  const pool = [...ids].map((id) => { const c = all.get(id)!; return { cardId: id, isPitcher: c.p, bats: c.b, throws: c.t, role: c.role, ratings: c.r as any }; });
  const era = eraFor(t.y ?? 2010), park = parkFor(t.stadium);
  const fit = referenceFits(pool as any, { era: era!.row.rates, park: park.row, eraYear: Number(t.y ?? 2010), roleTrust: 0.25, leagueLhbShare: 0.35 } as any);
  out.push({ s: series, y: Number(t.y ?? 2010), since: t.since, runs, price: Object.fromEntries([...ids].map((id) => { const c = all.get(id)!, r = c.r as any; return [id, [fit.runsR.get(id), fit.runsL.get(id), r["pBABIP vL"], r["pBABIP vR"], c.role]]; })) });
  console.log(series, fs.length, "runs", ids.size, "cards");
}
writeFileSync(process.argv[2], JSON.stringify(out)); process.exit(0);
