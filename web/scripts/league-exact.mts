/**
 * The best 26 for the league out of everything owned: 14 hitters and both lineups solved exactly
 * (league-exact.ts), 12 arms by staffSolve, against the roster active in the newest collection
 * upload. Names the moves and what each is worth. Writes nothing.
 *
 *   pnpm league:exact [--family HD] [--year 2010]
 *     [--park "1987 Yankee Stadium"] [--add 87607,85414] [--try 87607,85414] [--bats 14] [--arms 12] [--min 90] [--starter-stamina 60]
 *
 * --add: cards bought since the upload. --try: cards he might buy, each priced on its own on top of that.
 */
import { loadHitterUniverse, normName, resolveRoster } from "@/lib/league-hitters";
import { leagueLineups } from "@/lib/analytics/league-lineup";
import { bestLeagueBats } from "@/lib/league-exact";
import { highs } from "@/lib/highs-load";
import { parkFor } from "@/lib/analytics/tournament-env";
import { leagueArmLines, leagueIpPerSlot, resolveArms, scoreArms, toStaffArm } from "@/lib/league-staff";
import { staffSolve } from "@/lib/league-arms";
import type { LeagueFamily } from "@/lib/analytics/league-model";

const argv = process.argv.slice(2);
const val = (k: string, d: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const ids = (k: string) => val(k, "").split(",").map(Number).filter(Boolean);
const family = val("family", "HD") as LeagueFamily, year = Number(val("year", "2010")), parkName = val("park", "1987 Yankee Stadium");
const NB = Number(val("bats", "14")), NA = Number(val("arms", "12")), MIN = Number(val("min", "90")), ADD = ids("add"), TRY = ids("try");

const u = await loadHitterUniverse(), park = parkFor(parkName).row, solver = await highs();
const isArm = (id: number) => !!u.shopById.get(id)?.isPitcher;
const mine = [...new Set(u.owned.filter((o) => o.cardId != null && ((u.shopById.get(o.cardId)?.value ?? 0) >= MIN || o.isActive)).map((o) => o.cardId!))];
const active = new Set(u.owned.filter((o) => o.isActive && o.cardId != null).map((o) => o.cardId!));
const entry = (id: number) => `${u.shopById.get(id)!.name}#${id}`;
const signed = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`;

/* hitters */
const batIds = [...new Set([...mine, ...ADD, ...TRY])].filter((id) => u.shopById.has(id) && !isArm(id));
const { hitters } = resolveRoster(batIds.map(entry), u, false);
const m = leagueLineups(hitters, { family, year, park });
const label = new Map(hitters.map((h) => [h.id, h.label]));
const solve = (pool: typeof hitters, keep: number[] = []) => bestLeagueBats(solver, pool.map((h) => ({ id: h.id, player: normName(u.shopById.get(h.cardId)!.name), ratings: h.ratings })), m.slots, m.lhp, m.cell, { size: NB, keep });
const now = hitters.filter((h) => active.has(h.cardId)), have = hitters.filter((h) => !TRY.includes(h.cardId) || active.has(h.cardId));
const runs = (list: number[]) => { const a = m.solve(list, "vR"), b = m.solve(list, "vL"); return a && b ? (1 - m.lhp) * a.total + m.lhp * b.total : NaN; };
const before = runs(now.map((h) => h.id)), best = solve(have);
console.log(`${family} · ${year} · ${parkName} · ${Math.round(m.lhp * 100)}% left-handed pitching · collection of ${u.collectionOn}`);
console.log(`\nhitters: ${now.length} active, ${before.toFixed(1)} runs a season over average`);
if (best) {
  const was = new Set(now.map((h) => h.id)), on = new Set(best.ids);
  console.log(`  best ${NB} of ${have.length} owned at ${MIN}+: ${best.runs.toFixed(1)} (${signed(best.runs - before)})`);
  console.log(`  in  ${best.ids.filter((i) => !was.has(i)).map((i) => label.get(i)).join(", ") || "nobody"}\n  out ${[...was].filter((i) => !on.has(i)).map((i) => label.get(i)).join(", ") || "nobody"}`);
  for (const h of ["vR", "vL"] as const) console.log(`  ${h === "vR" ? "vs RHP" : "vs LHP"}: ${m.solve(best.ids, h)!.lineup.map((x) => `${x.slot} ${x.label} ${signed(x.runs)}`).join(" · ")}`);
  for (const t of TRY.filter((id) => !isArm(id))) {
    const r = solve([...have, ...hitters.filter((h) => h.cardId === t && !have.includes(h))]);
    if (!r) continue;
    const gone = best.ids.filter((i) => !r.ids.includes(i)).map((i) => label.get(i)), got = r.ids.filter((i) => !on.has(i)).map((i) => label.get(i));
    console.log(`  with ${u.shopById.get(t)!.name} ${u.shopById.get(t)!.value}: ${signed(r.runs - best.runs)}${got.length ? ` (in ${got.join(", ")}; out ${gone.join(", ")})` : " (not used)"}`);
  }
  if (TRY.filter((id) => !isArm(id)).length > 1) { const r = solve(hitters); if (r) console.log(`  with all of them: ${signed(r.runs - best.runs)}`); }
}

/* arms */
const armIds = [...new Set([...mine, ...ADD, ...TRY])].filter((id) => u.shopById.has(id) && isArm(id));
const { arms } = resolveArms(armIds.map(entry), u);
const [lines, ip] = await Promise.all([leagueArmLines(family), leagueIpPerSlot(family)]);
const scored = scoreArms(arms, lines, undefined, undefined, parkName);
/**
 * Every rotation spot is priced at the same innings, so a short arm would look like a starter. Under this he only
 * relieves: in the HD exports (28,442 arm-weeks, 12-31) no regular starter is under 60, and at 60-69 a start is
 * 5.0 innings against 6.0 at 90.
 */
const FLOOR = Number(val("starter-stamina", "60"));
const staff = arms.filter((a) => scored.has(a.entry)).map((a) => {
  const arm = toStaffArm(a, scored.get(a.entry)!);
  return { id: a.cardId!, name: normName(u.shopById.get(a.cardId!)!.name), arm: (arm.stamina ?? 99) < FLOOR ? { ...arm, sp: null } : arm };
});
/** One card a player: his best. */
const oneEach = (l: typeof staff) => { const by = new Map<string, (typeof staff)[number]>(); for (const x of l) { const o = by.get(x.name), v = Math.max(x.arm.sp ?? -99, x.arm.rp ?? -99); if (!o || v > Math.max(o.arm.sp ?? -99, o.arm.rp ?? -99)) by.set(x.name, x); } return [...by.values()].map((x) => x.arm); };
const nowArms = staff.filter((a) => active.has(a.id)).map((a) => a.arm), haveArms = oneEach(staff.filter((a) => !TRY.includes(a.id) || active.has(a.id)));
const s0 = staffSolve(nowArms, ip), s1 = staffSolve(haveArms, ip, {}, NA);
const names = (s: typeof s0) => [...s.rotation, ...s.bullpen].map((x) => x.label);
console.log(`\narms: ${nowArms.length} active, ${s0.total.toFixed(1)} runs; best ${NA} of ${haveArms.length} owned: ${s1.total.toFixed(1)} (${signed(s1.total - s0.total)})`);
console.log(`  in  ${names(s1).filter((x) => !names(s0).includes(x)).join(", ") || "nobody"}\n  out ${names(s0).filter((x) => !names(s1).includes(x)).join(", ") || "nobody"}`);
console.log(`  ${[...s1.rotation, ...s1.bullpen].map((x) => `${x.slot} ${x.label} ${signed(x.runs)}`).join(" · ")}`);
for (const t of TRY.filter(isArm)) {
  const s = staffSolve(oneEach(staff.filter((a) => !TRY.includes(a.id) || active.has(a.id) || a.id === t)), ip, {}, NA);
  console.log(`  with ${u.shopById.get(t)!.name} ${u.shopById.get(t)!.value}: ${signed(s.total - s1.total)}`);
}
process.exit(0);
