import type { Highs } from "./roster-exact";

let once: Promise<Highs> | null = null;

/**
 * HiGHS (the open-source solver, MIT, compiled to WebAssembly), loaded once. In the browser its
 * .wasm comes from /highs.wasm, which scripts/copy-highs.mjs puts in public/ before dev and build;
 * in Node the package finds its own.
 */
export function highs(): Promise<Highs> {
  return (once ??= import("highs").then((m) => {
    const load = m.default as unknown as (o?: { locateFile: (f: string) => string }) => Promise<Highs>;
    return typeof process !== "undefined" && process.versions?.node ? load() : load({ locateFile: (f) => new URL(`/${f}`, self.location.origin).href });
  }));
}
