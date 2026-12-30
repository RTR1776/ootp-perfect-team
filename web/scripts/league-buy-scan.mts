/**
 * What every card would add to his ACTIVE league 26 (the newest collection's active flags), on the league model:
 * cards he doesn't own, variants of cards he does, and cards he owns but isn't playing.
 *   FAMILY=HD PARK="1987 Yankee Stadium" node --import tsx scripts/league-buy-scan.mts
 */
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { loadHitterUniverse, resolveRoster, type CardHitter } from "@/lib/league-hitters";
import { leagueLineups } from "@/lib/analytics/league-lineup";
import { parkFor } from "@/lib/analytics/tournament-env";
import { assumedVariantRatings, formRatings } from "@/lib/card-forms";
import { resolveArms, scoreArms, toStaffArm, leagueArmLines, leagueIpPerSlot } from "@/lib/league-staff";
import { addArm, staffSolve } from "@/lib/league-arms";
const FAMILY = (process.env.FAMILY ?? "HD") as "HD" | "PEL"; const park = parkFor(process.env.PARK ?? "1987 Yankee Stadium").row;
const rows = (r: any) => (Array.isArray(r) ? r : r.rows) as any[];
const px = new Map<number, any>(rows(await db.execute(sql`select distinct on (card_id) card_id, sell_order_low ask, buy_order_high bid, last10, last10_variant lv from card_snapshots s join uploads u on u.id=s.upload_id where u.kind='shop_list' order by card_id, upload_id desc`)).map((r: any) => [r.card_id, r]));
const pa = new Map<string, any>(rows(await db.execute(sql`select cid, is_variant v, sum(pa) pa, sum(ip) ip from league_stints t join league_snapshots s on s.id=t.snapshot_id where s.split='all' and s.captured_on>='2026-11-15' group by 1,2`)).map((r: any) => [`${r.cid}:${r.v}`, r]));
const u = await loadHitterUniverse(); const f1 = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}`;
const active = u.owned.filter((o: any) => o.isActive && o.cardId != null);
const batE = active.filter((o: any) => !u.shopById.get(o.cardId!)!.isPitcher).map((o: any) => `${o.name}#${o.cardId}`);
const armE = active.filter((o: any) => u.shopById.get(o.cardId!)!.isPitcher).map((o: any) => `${o.name}#${o.cardId}`);
const { hitters } = resolveRoster(batE, u); const ids = hitters.map((h) => h.id);
const ownedV = new Set(u.owned.filter((o) => o.isVariant).map((o) => o.cardId)), ownedB = new Set(u.owned.map((o) => o.cardId)), act = new Set(active.map((o: any) => o.cardId));
type C = { h: number; kind: string; price: number | null }; const cand: C[] = [];
const push = (label: string, c: any, ratings: any, kind: string, price: number | null) => { const id = hitters.length; hitters.push({ id, label, cardId: c.cardId, bats: c.bats, ratings } as CardHitter); cand.push({ h: id, kind, price }); };
for (const c of u.shop) { if (c.isPitcher || !c.ratings) continue; const p = px.get(c.cardId);
  if (!ownedB.has(c.cardId)) { if ((c.value ?? 0) >= 94) push(`${c.name} ${c.value}`, c, c.ratings, "buy", p?.ask || p?.last10 || null); }
  else { if (!act.has(c.cardId) && (c.value ?? 0) >= 90) { const o = u.owned.filter((x) => x.cardId === c.cardId).sort((a, b) => Number(b.isVariant) - Number(a.isVariant))[0]; push(`${c.name} ${c.value}${o.isVariant ? " VAR" : ""}`, c, formRatings(c.ratings as any, (o.ratings ?? null) as any, o.pos ?? c.pos), "OWNED", 0); }
    if (!ownedV.has(c.cardId) && (c.value ?? 0) >= 90) push(`${c.name} ${c.value} VAR`, c, assumedVariantRatings(c.ratings as any), "variant", p?.lv || null); } }
const m = leagueLineups(hitters, { family: FAMILY, year: 2010, park });
const base = { vR: m.solve(ids, "vR"), vL: m.solve(ids, "vL") };
console.log(`${FAMILY}, vs-LHP share ${(m.lhp * 100).toFixed(0)}%, ${m.rpw.toFixed(1)} runs a win`);
for (const h of hitters.slice(0, ids.length)) { const r = m.runs.get(h.id)!; console.log(`  ${h.label.padEnd(26)} vR ${f1(r.vR!)} vL ${f1(r.vL!)}`); }
for (const b of ["vR", "vL"] as const) console.log(b, f1(base[b]!.total), base[b]!.lineup.map((x) => `${x.slot} ${x.label} ${f1(x.runs)}`).join(" · "));
const res = cand.map((c) => { const h = hitters[c.h] as CardHitter; const rid = ids.filter((i) => hitters[i].cardId !== h.cardId); const a = m.add(rid, c.h, base); return { ...c, h, a, r: m.runs.get(c.h)! }; }).filter((x) => x.a.season > 0.8).sort((a, b) => b.a.season - a.a.season);
for (const k of ["OWNED", "buy", "variant"]) { console.log(`\n== bats ${k}`); for (const x of res.filter((r) => r.kind === k).slice(0, 34)) { const at = (b: "vR" | "vL") => (x.a as any)[b]?.lineup.find((s: any) => s.id === x.h.id)?.slot ?? "-"; const p = pa.get(`${x.h.cardId}:${k === "variant" || x.h.label.endsWith("VAR")}`); console.log(`${f1(x.a.season).padStart(6)} ${x.h.label.padEnd(28)} #${x.h.cardId} vR ${f1(x.r.vR!)} ${at("vR")} vL ${f1(x.r.vL!)} ${at("vL")} | ${x.price ?? "no price"} bid ${px.get(x.h.cardId!)?.bid ?? 0} | PA ${p?.pa ?? 0}`); } }
// arms
const lines = await leagueArmLines(FAMILY), ip = await leagueIpPerSlot(FAMILY);
const armCand = u.shop.filter((c) => c.isPitcher && (c.value ?? 0) >= 92 && !act.has(c.cardId));
const { arms } = resolveArms([...armE, ...armCand.map((c) => `${c.name}#${c.cardId}`)], u);
const sc = scoreArms(arms, lines); const mine = arms.filter((a) => armE.includes(a.entry)).map((a) => toStaffArm(a, sc.get(a.entry)!));
const st = staffSolve(mine, ip); console.log(`\nstaff ${st.total.toFixed(1)}: ${[...st.rotation, ...st.bullpen].map((x) => `${x.slot} ${x.label} ${x.edge9.toFixed(2)}`).join(" · ")}`);
const ar = arms.filter((a) => !armE.includes(a.entry)).map((a) => ({ a, s: sc.get(a.entry)!, x: addArm(mine, toStaffArm(a, sc.get(a.entry)!), ip) })).filter((r) => r.x.season > 0.5).sort((p, q) => q.x.season - p.x.season);
for (const k of ["OWNED", "buy"]) { console.log(`\n== arms ${k}`); for (const r of ar.filter((r) => (ownedB.has(r.a.cardId) ? "OWNED" : "buy") === k).slice(0, 22)) { const p = px.get(r.a.cardId); console.log(`${f1(r.x.season).padStart(6)} ${r.a.label.padEnd(28)} #${r.a.cardId} SP ${r.s.sp?.toFixed(2)} RP ${r.s.rp?.toFixed(2)} ${r.x.slot?.slot} for ${r.x.sits.join("/")} | ask ${p?.ask || "-"} l10 ${p?.last10 || "-"} bid ${p?.bid || 0} | IP ${Math.round(r.s.spIp)}/${Math.round(r.s.rpIp)} ${r.s.spSource}/${r.s.rpSource}`); } }
process.exit(0);
