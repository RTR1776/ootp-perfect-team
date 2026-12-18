# Challenger V5

V5 is the production default. The earlier Projection-challenger document covers the original offline experiment. To turn off V5 set NEXT_PUBLIC_OOTP_CHALLENGER_V5=0 and rebuild both the server and browser bundles. Leave the other challenger flags unset for the original model. The shell displays the V5 name when active.

The rating model starts with the calibrated era and park projection, adds the V2 curves and 35% of V3's pitcher adjustment, and blends observed results where available. V5 discounts observations as the opposing field and card pool change. Daily aggregates describe the field and do not identify individual matchups. Build shows the unblended estimate in Ratings only. Raw game ratings, projected wOBA and FIP remain separate from the V5 runs estimate.

The optimizer retains the V4 staff and fielding interaction with a tapered range premium. The projected cost of bullpen fatigue is experimental. Upgrade estimates use the same card scores, with a one-swap approximation before a full roster search. Keep the score cache version in fitVersion and event-score current when changing the engine.

Run pnpm test, pnpm typecheck and pnpm build in web. The historical replay scripts need separately prepared private data. No roster or export files are required by the production engine. A deployment does not regenerate saved rosters.
