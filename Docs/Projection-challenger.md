# Projection challenger

This offline experiment leaves the live model and optimizer unchanged. From web/ with dependencies installed, run:

```sh
node --import tsx scripts/projection-challenger.ts > /tmp/comparison.json
```

The runner calls projectCard on the played split ratings, then challengeCard with the previous matching event's fit. History stays in memory. Only completed earlier exports inform the added correction. The baseline uses today's checked-in curves, which may incorporate the test games. This measures retrospective calibration and ranking accuracy. A prospective test still requires frozen pre-event coefficients.

## Results on 5f7100a

36 cap fixtures produced 24 repeat comparisons in eight series. The historical years come from scripts/cap-study/teams.py, parks are neutral, and run numbers stand in for dates. Gold Floor run 28 starts a new history. These are approximate settings.

| Weighted mean absolute error | Current | Mean shift | Challenger | Component version |
| --- | ---: | ---: | ---: | ---: |
| FIP, 1,542 lines | 0.54685 | 0.42052 | 0.40534 | 0.40481 |
| wOBA, 2,450 lines | 0.03125 | 0.02979 | 0.02979 | same |

FIP improved in 22 of 24 events. The component approach beat the direct challenger in nine events. Its average within-event pairwise ranking accuracy was 68.37% versus 68.35% for current projections, improving in eight events. The direct challenger preserves order. Retain existing roster prices. Test the direct correction for forecast accuracy on unseen, rules-verified tournaments before promotion.

## Method

Pool only identical card ID, side, hands, variant, level and played split ratings. This stricter grouping changes one qualified pitcher line relative to the initial audit. Weight by innings or wOBA denominator. Require 33 innings or 100 denominator opportunities to score a form. All usable lines contribute to the prior field means. At least ten qualified forms are required to fit a correction.

The challenger adds the prior observed mean to the difference between current projection and prior projected mean, multiplied by the prior weighted regression slope. Slopes are bounded to 0.5–2.5 for pitching. Hitters and HBP use a slope of one. The component alternative separately adjusts K, BB, HR and HBP per nine and recomputes FIP. Pairwise accuracy compares qualified pitchers within events, omits actual ties and credits predicted ties halfway. It gives each event equal weight in the reported average. Pair counts are dependent.

## Private archive

Keep CSV files outside version control. With just the folder argument the runner generates a blank metadata inventory. With a second argument it replays the verified subset listed in that JSON array.

```sh
node --import tsx scripts/projection-challenger.ts ../Archive/Completed > /tmp/inventory.json
node --import tsx scripts/projection-challenger.ts ../Archive/Completed /tmp/verified.json > /tmp/full-comparison.json
```

Example metadata shape with illustrative values:

```json
[{"file":"example_12.csv","series":"example","order":12,"year":1994,"park":null,"rules":"version-2","format":"cap"}]
```

Use a verified increasing integer order within series, the run environment year, a recognized stadium name or null for confirmed neutral, and a rules version that changes at every format boundary. Formats are cap, slots, cap+slots or neither. Omit unresolved events and change the rules version across any gap with uncertain continuity. Compare summaries by format. Unknown parks, duplicate filenames and ambiguous order fail validation. Incomplete exports break history. Check stderr for skipped files. Never use the inferred fixture years to label the private archive automatically.
