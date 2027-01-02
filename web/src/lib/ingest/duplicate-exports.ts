/**
 * One run filed twice. Eighteen of the archive's exports sat under an old name for their event as well as its own
 * (liveplusdaily_171.csv and liveplus_171.csv, byte for byte the same), and Time Travelers #118 is a copy of #117: each was
 * counted as play of its own (found 2027-01-02). The importer reads one copy of each.
 */
export const exportSlug = (file: string) => file.replace(/_\d+\.csv$/i, "");
const runOf = (file: string) => Number(/_(\d+)\.csv$/i.exec(file)?.[1] ?? 0);

/**
 * The files to leave out, each with the copy that is read instead. Of the same contents under two names, the one kept is filed
 * under an event's own series, then under the name with the most files, then the lowest run.
 */
/** A one-series import also reads the series its copies belong to: which name keeps a run is settled for both at once. */
export function withCopySeries(scope: ReadonlySet<string>, files: readonly { name: string; sha256: string }[]): Set<string> {
  const out = new Set(scope), names = new Map<string, string[]>();
  for (const f of files) names.set(f.sha256, [...(names.get(f.sha256) ?? []), exportSlug(f.name)]);
  for (let n = -1; n !== out.size;) { n = out.size; for (const v of names.values()) if (v.some((s) => out.has(s))) v.forEach((s) => out.add(s)); }
  return out;
}

export function duplicateExports(files: readonly { name: string; sha256: string }[], events: ReadonlySet<string>, filesIn: (slug: string) => number): Map<string, string> {
  const same = new Map<string, string[]>(), out = new Map<string, string>();
  for (const f of files) same.set(f.sha256, [...(same.get(f.sha256) ?? []), f.name]);
  for (const names of same.values()) {
    if (names.length < 2) continue;
    const [keep, ...rest] = [...names].sort((a, b) => {
      const x = exportSlug(a), y = exportSlug(b);
      return Number(events.has(y)) - Number(events.has(x)) || filesIn(y) - filesIn(x) || x.localeCompare(y) || runOf(a) - runOf(b);
    });
    for (const r of rest) out.set(r, keep);
  }
  return out;
}
