/// <reference lib="webworker" />
/**
 * /build's board search, off the main thread: Optimise (mode "quick") and
 * Search longer (mode "deep") both run here, so the page stays responsive and
 * Stop (terminating this worker) works in both. The search itself, its starts,
 * settings and time budget, is lib/roster-search.ts; the budget is checked
 * here, with this worker's own clock.
 */
import { highs } from "./highs-load";
import { runExact, runSearch, type SearchMessage, type SearchRequest } from "./roster-search";

self.onmessage = async (e: MessageEvent<SearchRequest>) => {
  const post = (m: SearchMessage) => postMessage(m);
  try {
    if (runExact(e.data, await highs(), post)) return;
  } catch (err) {
    // The solver didn't load or gave up: the climb still answers.
    console.warn("exact search failed, climbing instead", err);
  }
  runSearch(e.data, post, () => performance.now());
};
