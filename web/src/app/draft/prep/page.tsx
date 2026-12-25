/**
 * /draft/prep — before a pop-up draft: where any fixed cards play, how much is left at each position in each tier
 * the later rounds deal (scarcity), and each round's board along the expected
 * path. Every number is the live helper's engine (lib/draft/prep.ts); the
 * live helper then takes over on draft day with the same seeded team.
 */
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { Card, CardContent } from "@/components/ui/card";
import { makeEngine, type DraftCard } from "@/lib/draft/engine";
import { DRAFT_FORMATS } from "@/lib/draft/formats";
import { loadDraft } from "@/lib/draft/load";
import { draftPrep } from "@/lib/draft/prep";
import { TIER_COLORS } from "@/lib/tiers";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Formats this page is for: the pop-ups, newest first. */
const PREP = [DRAFT_FORMATS.jellyofthemonth, DRAFT_FORMATS.merryfishmas];

const f1 = (x: number) => x.toFixed(1);
const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;

function Name({ c }: { c: DraftCard }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: TIER_COLORS[c.tier] }} title={c.tier} />
      <span className="truncate">{c.name}</span>
      <span className="shrink-0 text-[11px] text-muted-foreground">{c.group} {c.val}{c.year ? ` ’${String(c.year).slice(2)}` : ""}{c.hand ? ` ${c.hand}` : ""}</span>
    </span>
  );
}

export default async function DraftPrepPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const e = Array.isArray(q.e) ? q.e[0] : q.e;
  const f = PREP.find((x) => x.series === e) ?? PREP[0];
  const data = f ? await loadDraft(f.series) : null;

  const header = (
    <>
      <SectionTabs section="draft" />
      <PageHeader eyebrow="Play" title="Draft prep"
        description="Before a pop-up draft: how much is left at each position in each tier, what any fixed cards cover, and each round's board." />
    </>
  );
  if (!f || !data) return <div className="flex flex-col gap-4">{header}<p className="text-sm text-muted-foreground">No pop-up draft format on file.</p></div>;

  const E = makeEngine(data.cards, data.ctx);
  const p = draftPrep(E, data.format, { rowsPerRound: 15 });
  const card = (i: number) => E.cards[i];
  const gTop = Math.max(...p.groups.flatMap((g) => p.tiers.map((t) => p.scarcity[g][t.key].top)));
  const covered = new Map<string, string>();
  p.seed.forEach((i, k) => covered.set(p.seedSpots[k], card(i).name));
  const tierOf = (key?: string) => data.format.rounds.find((r) => r.key === key)?.tier ?? "";
  const top = tierOf(p.tiers[0]?.key), bottom = tierOf(p.tiers.at(-1)?.key);
  const holder = (g: string) => {
    if (g === "SP") return `${p.seed.filter((i) => card(i).role === "SP").length} of ${data.ctx.sp} filled`;
    if (g === "RP") return `0 of ${data.ctx.rp} filled`;
    if (g === "DH") return "open (any bat)";
    const hit = [...covered.entries()].find(([spot]) => spot.startsWith(`${g} `));
    return hit ? hit[1] : "open";
  };

  return (
    <div className="flex flex-col gap-4">
      {header}

      <Card>
        <CardContent className="flex flex-col gap-2 p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {PREP.map((x) => (
              <Link key={x.series} href={`/draft/prep?e=${x.series}`}
                className={cn("rounded-md border px-3 py-1.5 text-sm font-medium", x.series === f.series ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:text-foreground")}>
                {x.short}
              </Link>
            ))}
            <Link href={`/draft/live?e=${f.series}`} className="ml-auto rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted">Draft it live →</Link>
          </div>
          <p className="text-xs text-muted-foreground">
            {f.name} · {f.envYear} run environment · {data.env.park} · {f.dh ? "DH" : "no DH"} · {f.pool ? `${f.pool}-team pools, ` : ""}{f.mode}{f.starts ? ` · ${f.starts}` : ""} ·
            {" "}{data.ctx.sp} SP / {data.ctx.rp}{data.ctx.flexRp ? "–" + (data.ctx.rp + 1) : ""} RP / {data.ctx.flexRp ? `${data.ctx.bench - 1}–` : ""}{data.ctx.bench} bench · {data.cards.length} legal cards scored
          </p>
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {f.assumed.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-2 p-4">
          <span className="label-eyebrow">Scarcity: what is left at each position, by tier</span>
          <p className="text-[11px] text-muted-foreground">
            Each cell: the best card&apos;s runs at its own position over the event&apos;s replacement there (glove and both boards in; an arm in the rotation or pen),
            then the 8th best, then the chance a 12-card mixed pack shows the position at all. A steep fall from one tier to the next is a position to take early.
            &ldquo;To this team&rdquo; is the best {top} card&apos;s gain to {p.seed.length ? "the fixed cards" : "an empty roster"} at any spot he can play.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="text-left font-normal">Pos</th>
                  {p.seed.length > 0 && <th className="text-left font-normal">Fixed cards</th>}
                  {p.tiers.map((t) => <th key={t.key} className="text-right font-normal">{t.label.replace(/ (Historical|[\d-]+)$/, "")}</th>)}
                  <th className="text-right font-normal" title={`Best ${top} minus best ${bottom}`}>{top[0]}→{bottom[0]} fall</th>
                  <th className="text-right font-normal">To this team</th>
                </tr>
              </thead>
              <tbody>
                {p.groups.map((g) => {
                  const row = p.tiers.map((t) => p.scarcity[g][t.key]);
                  const fall = row[0].top - row[row.length - 1].top;
                  return (
                    <tr key={g} className="border-t border-border/60">
                      <td className="py-1 font-mono">{g}</td>
                      {p.seed.length > 0 && <td className={cn("py-1", holder(g).startsWith("open") ? "font-medium text-warning" : "text-muted-foreground")}>{holder(g)}</td>}
                      {row.map((c, k) => (
                        <td key={k} className="py-1 text-right tabular-nums"
                          style={{ backgroundColor: `color-mix(in oklab, var(--color-primary) ${Math.round(Math.max(0, c.top) / gTop * 35)}%, transparent)` }}
                          title={c.best != null ? `Best: ${card(c.best).name} (${card(c.best).val}); ${c.n} in the pool; 3rd best ${f1(c.third)}` : undefined}>
                          <span className="font-medium">{c.top.toFixed(0)}</span>
                          <span className="text-muted-foreground"> · {c.eighth.toFixed(0)} · {Math.round(c.pShow * 100)}%</span>
                        </td>
                      ))}
                      <td className="py-1 text-right tabular-nums">{fall.toFixed(0)}</td>
                      <td className="py-1 text-right tabular-nums">{row[0].gain.toFixed(0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardContent className="flex flex-col gap-2 p-4">
            {p.seed.length > 0 ? <>
            <span className="label-eyebrow">Fixed rounds 1–2 · {f1(p.seedValue)} runs as they stand</span>
            <table className="w-full text-xs">
              <tbody>
                {p.seed.map((i, k) => (
                  <tr key={i} className="border-t border-border/60">
                    <td className="py-0.5 font-mono text-muted-foreground">R{f.seed![k]?.round}</td>
                    <td className="py-0.5"><Name c={card(i)} /></td>
                    <td className="py-0.5 text-right text-muted-foreground">{p.seedSpots[k]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[11px] text-muted-foreground">
              Still to fill: 1B, 3B{f.dh ? ", DH" : ""}, SP5, the whole pen ({data.ctx.rp}{data.ctx.flexRp ? `, maybe ${data.ctx.rp + 1}` : ""}), a backup C and the bench. Expected finished team {f1(p.finish.value)} runs.
            </p>
            </> : <p className="text-[11px] text-muted-foreground">Expected finished team {f1(p.finish.value)} runs.</p>}
            <span className="label-eyebrow mt-2">Expected path (a typical pack each round)</span>
            <ol className="text-xs">
              {p.finish.expected.map((x, k) => (
                <li key={k} className="flex items-center gap-2 border-t border-border/60 py-0.5">
                  <span className="w-8 font-mono text-muted-foreground">R{(f.firstRound ?? 1) + Math.floor(k / (f.keep ?? 1))}</span>
                  <Name c={card(x.idx)} />
                  <span className="ml-auto text-muted-foreground">+{f1(x.ev)}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        {p.rounds.map((r) => (
          <Card key={r.no}>
            <CardContent className="flex flex-col gap-1 p-4">
              <div className="flex items-baseline justify-between">
                <span className="label-eyebrow">Round {r.no} · {r.label} · keep {r.keep} of {f.packSize}</span>
                {r.before.length > 0 && <span className="text-[11px] text-muted-foreground">after {r.before.length} expected picks</span>}
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className="text-left font-normal">Card</th>
                    <th className="text-left font-normal">Plays</th>
                    <th className="text-right font-normal" title="Expected finished team with this pick, rounds left played out">Team</th>
                    <th className="text-right font-normal" title="Against the top card (the top card: its lead)">vs top</th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((x) => (
                    <tr key={x.idx} className="border-t border-border/60">
                      <td className="py-0.5"><Name c={card(x.idx)} /></td>
                      <td className="py-0.5 text-muted-foreground">{x.use}</td>
                      <td className="py-0.5 text-right tabular-nums">{f1(x.score)}</td>
                      <td className="py-0.5 text-right tabular-nums">{signed(x.delta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[11px] text-muted-foreground">
                The whole pool ranked; your pack will hold 12 of these. Later boards assume the expected picks before them, so enter the real ones on the live helper.
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">Computed in {p.ms} ms.</p>
    </div>
  );
}
