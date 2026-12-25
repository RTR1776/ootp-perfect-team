/**
 * The checks every tournament roster must show before it goes to L.J.
 * (2026-10-04: "you can't keep making these lineup mistakes ... you have to
 * know the era, how many RP, how many SP, what are others using, what is pitch
 * count, backups"). Not a legality check (validateRoster is that): these are
 * the baseball calls the optimiser's objective does not price.
 *
 *   - staff: at most MAX_ARMS arms and MAX_RP relievers, beside what the
 *     series' best quarter actually carried (field-construction.json)
 *   - stamina: every starter can go a starter's distance for the era, and the
 *     pen has a long man
 *   - backups: every fielding position has a card off the field (bench, DH or
 *     the other hand's platoon) who can play it at
 *     L.J.'s floor, so no regular has to play every inning (Banks, 10-04)
 */
import { MAX_ARMS, MAX_RP, MAX_SP } from "./roster-fill";
import { posFloorAt, type PosFloor } from "./pos-floor";

export interface AuditCard { cardId: number; name: string; isPitcher: boolean; ratings: Record<string, number> }
export interface FieldShape { sp: number; rp: number; bats: number; label: string }
export interface AuditLine {
  ok: boolean;
  text: string;
  /** A few words for the passing summary on /build ("staff 5/7/14", "C backup"). */
  short: string;
}

/** /build's compact form: every passing line in one row, each failing line in full. */
export function auditSummary(lines: readonly AuditLine[]): { passed: string; failed: AuditLine[] } {
  const ok = lines.filter((l) => l.ok);
  const backups = ok.filter((l) => / backup$/.test(l.short));
  const allBackups = backups.length > 0 && !lines.some((l) => !l.ok && / backup$/.test(l.short));
  const parts = [...ok.filter((l) => !/ backup$/.test(l.short)).map((l) => l.short), ...(allBackups ? ["a backup everywhere"] : backups.map((l) => l.short))];
  return { passed: parts.join(" · "), failed: lines.filter((l) => !l.ok) };
}

/** Stamina points under the era floor a starter may be and still pass the check. */
export const STAMINA_SLACK = 5;

/** A starter's minimum stamina by run environment: older eras ask starters to go deeper. */
export function starterStaminaFloor(envYear: number | null | undefined): number {
  if (envYear == null || envYear >= 1980) return 50;
  if (envYear >= 1950) return 60;
  if (envYear >= 1920) return 70;
  return 80;
}
export const LONG_MAN_STAMINA = 45;

export function auditRoster(o: {
  slots: Record<string, number>;
  cards: Map<number, AuditCard>;
  lineupPos: readonly string[];
  envYear: number | null | undefined;
  posFloor: PosFloor | null | undefined;
  field?: FieldShape | null;
  /** Cap events: the glove a backup needs, when lower than the starter's floor (roster-optimize CAP_BACKUP_FLOOR). */
  backupFloorCap?: number | null;
  /**
   * The positions the event's pool can cover twice at the backup floor
   * (roster-optimize backupPositions, the list the search itself holds a
   * roster to). A position missing from it passes: no roster he can build
   * has a backup there, so it is stated, not failed. Daily Live Iron,
   * 2026-11-13: one Live card at 59 or under has an 85 glove at short, and
   * the check failed every build. Omit to hold every position to the floor.
   */
  coverable?: ReadonlySet<string> | null;
}): AuditLine[] {
  const out: AuditLine[] = [];
  const get = (id: number | undefined) => (id == null ? undefined : o.cards.get(id));
  const ids = [...new Set(Object.values(o.slots))];
  const members = ids.map((id) => get(id)).filter((c): c is AuditCard => c != null);
  const sp = Object.entries(o.slots).filter(([k]) => /^SP\d/.test(k)).map(([, id]) => get(id)!).filter(Boolean);
  const rp = Object.entries(o.slots).filter(([k]) => k === "CL" || /^RP\d/.test(k)).map(([, id]) => get(id)!).filter(Boolean);
  const bats = members.filter((c) => !c.isPitcher);
  const arms = sp.length + rp.length;
  const f = o.field ? ` · ${o.field.label}: ${o.field.sp.toFixed(1)} SP / ${o.field.rp.toFixed(1)} RP / ${o.field.bats.toFixed(1)} bats` : "";
  out.push({ ok: arms <= MAX_ARMS && rp.length <= MAX_RP && sp.length <= MAX_SP, text: `staff ${sp.length} SP / ${rp.length} RP / ${bats.length} bats (caps: ${MAX_SP} SP, ${MAX_RP} RP, ${MAX_ARMS} arms)${f}`, short: `staff ${sp.length}/${rp.length}/${bats.length}` });

  const floor = starterStaminaFloor(o.envYear);
  // The floor is a rule of thumb, so a starter a few points under it (McDonald's 59 at a floor of 60) passes, named.
  const short = sp.filter((c) => (c.ratings.Stamina ?? 0) < floor - STAMINA_SLACK);
  const close = sp.filter((c) => (c.ratings.Stamina ?? 0) < floor && (c.ratings.Stamina ?? 0) >= floor - STAMINA_SLACK);
  out.push({ ok: short.length === 0, text: `starters' stamina ${sp.map((c) => `${c.name} ${c.ratings.Stamina ?? "?"}`).join(", ")} (era floor ${floor})${short.length ? ` — SHORT: ${short.map((c) => c.name).join(", ")}` : ""}${close.length ? ` — just under: ${close.map((c) => c.name).join(", ")}` : ""}`, short: "starters' stamina" });
  const long = rp.filter((c) => (c.ratings.Stamina ?? 0) >= LONG_MAN_STAMINA);
  out.push({ ok: long.length >= 2, text: long.length ? `stamina guys in the pen (${LONG_MAN_STAMINA}+): ${long.map((c) => `${c.name} ${c.ratings.Stamina}`).join(", ")}${long.length < 2 ? " — need 2" : ""}` : `no long man: every reliever under stamina ${LONG_MAN_STAMINA}`, short: `${long.length} long men` });

  // A true backup: a hitter who doesn't start in the field against that hand (roster-optimize missingBackups).
  const fieldPos = o.lineupPos.filter((p) => p !== "DH");
  const fielding = (hand: "R" | "L") => new Set(fieldPos.map((p) => o.slots[`${hand}:${p}`]).filter((x) => x != null));
  const inField = { R: fielding("R"), L: fielding("L") };
  const floorAt = (pos: string) => Math.min(Math.max(1, posFloorAt(o.posFloor, pos)), o.backupFloorCap ?? Infinity);
  /** The spot a starter slides over from to cover `pos`, the DH taking his (roster-optimize backupHitters); null when he can't. */
  const slidesFrom = (hand: "R" | "L", id: number, pos: string): string | null => {
    const from = fieldPos.find((p) => o.slots[`${hand}:${p}`] === id);
    const dh = get(o.slots[`${hand}:DH`]);
    if (!from || from === pos || !dh || dh.isPitcher || inField[hand].has(o.slots[`${hand}:DH`])) return null;
    return (dh.ratings[`Pos Rating ${from}`] ?? 0) >= floorAt(from) ? from : null;
  };
  for (const pos of fieldPos) {
    const fl = Math.min(Math.max(1, posFloorAt(o.posFloor, pos)), o.backupFloorCap ?? Infinity);
    const can = bats.filter((c) => (c.ratings[`Pos Rating ${pos}`] ?? 0) >= fl);
    const bench = (hand: "R" | "L") => {
      const off = can.filter((c) => !inField[hand].has(c.cardId));
      return off.length ? off : can.filter((c) => slidesFrom(hand, c.cardId, pos));
    };
    const r = bench("R"), l = bench("L");
    const named = (cs: typeof can, hand?: "R" | "L") => cs.map((c) => {
      const from = hand && inField[hand].has(c.cardId) ? slidesFrom(hand, c.cardId, pos) : null;
      return `${c.name} ${c.ratings[`Pos Rating ${pos}`]}${from ? ` (from ${from}, the DH takes ${from})` : ""}`;
    }).join(", ");
    if (!(r.length > 0 && l.length > 0) && o.coverable && !o.coverable.has(pos)) {
      // Nobody to add: say who is nearest among the bats already here.
      const near = bats.filter((c) => !can.includes(c)).sort((a, b) => (b.ratings[`Pos Rating ${pos}`] ?? 0) - (a.ratings[`Pos Rating ${pos}`] ?? 0))[0];
      out.push({ ok: true, text: `${pos.padEnd(2)} backup: the pool has no second card at the floor (${fl})${near && (near.ratings[`Pos Rating ${pos}`] ?? 0) > 0 ? `; nearest here: ${named([near])}` : ""}`, short: `${pos} backup` });
      continue;
    }
    const ok = r.length > 0 && l.length > 0;
    const same = r.length === l.length && r.every((c) => l.includes(c) && !inField.R.has(c.cardId) && !inField.L.has(c.cardId));
    const text = ok
      ? same ? named(r) : `vs RHP ${named(r, "R")} · vs LHP ${named(l, "L")}`
      : `NONE on the bench${r.length ? " vs LHP" : l.length ? " vs RHP" : ""} — ${can.length ? `only ${can.map((c) => c.name).join(", ")}, who start` : "nobody"} (floor ${fl})${r.length ? ` · vs RHP ${named(r)}` : l.length ? ` · vs LHP ${named(l)}` : ""}`;
    out.push({ ok, text: `${pos.padEnd(2)} backup: ${text}`, short: `${pos} backup` });
  }
  return out;
}

/**
 * The game uses the slot ORDER: SP1 starts the most games and the closer
 * closes. The optimiser treats the rotation and pen slots as interchangeable,
 * so it can hand the CL slot to its worst reliever (Axford, 10-04). Reorder
 * both best-first by `value` (runs saved); every card keeps its role.
 * `penValue` orders the pen when it differs (roster-objective staminaTerm: a
 * reliever is ranked on the batters he faces, not the staff-stamina term).
 */
export function orderStaff(slots: Record<string, number>, value: (id: number) => number, penValue: (id: number) => number = value): Record<string, number> {
  const out = { ...slots };
  const sp = Object.keys(slots).filter((k) => /^SP\d+$/.test(k)).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
  const pen = ["CL", ...Object.keys(slots).filter((k) => /^RP\d+$/.test(k)).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))].filter((k) => k in slots);
  for (const [keys, v] of [[sp, value], [pen, penValue]] as const) {
    const ids = keys.map((k) => slots[k]).sort((a, b) => v(b) - v(a));
    keys.forEach((k, i) => { out[k] = ids[i]; });
  }
  return out;
}
