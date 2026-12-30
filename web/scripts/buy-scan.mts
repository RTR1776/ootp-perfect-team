/**
 * Every card he could buy, over every event he plays: one swap into each event's newest saved roster (Card Fit),
 * for cards he doesn't own and for variants of cards he does. Plain JSON out, for a buy list across events.
 *   node --import tsx scripts/buy-scan.mts --events 551,542 --out FILE.json
 * Variants are base x1.08 (card-forms), priced at the shop list's last-10 variant sales. Gains are one swap each and
 * don't add up; confirm a pick with upgrade-confirm.
 */
import { writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { fitWorld, legalIn, placeIn, scoreFitEvent } from "@/lib/card-fit-load";
import { armWeight, batAt } from "@/lib/card-fit";
const av = process.argv; const val = (k: string) => av[av.indexOf(`--${k}`) + 1];
const ids = val("events").split(",").map(Number);
const asRows = (r: any) => (Array.isArray(r) ? r : r.rows);
const px = new Map<number, any>(asRows(await db.execute(sql`select distinct on (card_id) card_id, sell_order_low ask, last10, last10_variant lv from card_snapshots s join uploads u on u.id=s.upload_id where u.kind='shop_list' order by card_id, upload_id desc`)).map((r: any) => [r.card_id, r]));
const w = await fitWorld(ids);
const r1 = (x: number) => Math.round(x * 10) / 10;
const out: any[] = [];
for (const t of w.current.filter((t: any) => !t.isDraft)) {
  const legal = legalIn(w, t); const sc0 = scoreFitEvent(w, t, legal);
  const shop: any[] = [];
  for (const id of legal) {
    if (w.owned.base.has(id) || w.owned.variant.has(id)) continue;
    const p = px.get(id); const pl = placeIn(sc0, id); if (!pl || pl.fit.status !== "start" || pl.fit.gain < 0.5) continue;
    shop.push({ id, gain: r1(pl.fit.gain), spot: pl.fit.swaps.map((s: any) => `${s.spot}${s.board === "staff" ? "" : " v" + s.board}`).join("/") || pl.fit.spot, out: pl.fit.swaps.map((s: any) => s.out?.name).join("/"), price: p?.ask || p?.last10 || null });
  }
  const want = [...legal].filter((id) => !w.owned.variant.has(id) && (px.get(id)?.lv ?? 0) > 0);
  const variant: any[] = [];
  const sc = scoreFitEvent(w, t, legal, { assumeVariant: want });
  const spots = new Map<number, { f: any; s: [string, string][] }>();
  const add = (f: any, b: string, s: string) => { if (!f) return; const e = spots.get(f.cardId) ?? { f, s: [] }; e.s.push([b, s]); spots.set(f.cardId, e); };
  for (const b of ["R", "L"] as const) for (const [s, f] of Object.entries(sc.team[b])) add(f, b, s);
  sc.team.SP.forEach((f) => add(f, "staff", "SP")); sc.team.RP.forEach((f) => add(f, "staff", "RP"));
  for (const id of sc.assumed) sc.variantForms.add(id);
  for (const id of sc.assumed) {
    const at = spots.get(id), boosted = sc.forms.get(-id); if (!boosted) continue;
    let gain = 0, spot = "";
    if (at) {
      for (const [b, s] of at.s) {
        if (b === "staff") gain += (boosted.runsR - at.f.runsR) * armWeight(s as any, (sc.team as any)[s].length, sc.ctx);
        else { const x = batAt(boosted, s as any, b as any, sc.ctx), y = batAt(at.f, s as any, b as any, sc.ctx); if (x != null && y != null) gain += (x - y) * (b === "R" ? 1 - sc.ctx.lhp : sc.ctx.lhp); }
      }
      spot = [...new Set(at.s.map(([, s]) => s))].join("/") + " (starts now)";
    } else { const pl = placeIn(sc, id); if (!pl || pl.fit.status !== "start") continue; gain = pl.fit.gain; spot = pl.fit.swaps.map((s: any) => s.spot).join("/") + " for " + pl.fit.swaps.map((s: any) => s.out?.name).join("/"); }
    if (gain >= 0.5) variant.push({ id, gain: r1(gain), spot, price: px.get(id).lv, ownsBase: w.owned.base.has(id) });
  }
  out.push({ id: t.id, name: t.name, variantsOk: sc.rx?.variantsAllowed !== false && sc.rx?.variantCap !== 0, shop, variant });
  console.log(t.id, t.name, "shop", shop.length, "var", variant.length);
}
writeFileSync(val("out"), JSON.stringify({ events: out, cards: Object.fromEntries([...new Set(out.flatMap((e) => [...e.shop, ...e.variant].map((x: any) => x.id)))].map((id) => { const c: any = w.byId.get(id)!; return [id, { name: c.name, v: c.cardValue, title: c.title, pos: c.position }]; })) }));
process.exit(0);
