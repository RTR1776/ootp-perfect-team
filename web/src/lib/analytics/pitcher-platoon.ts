/**
 * The share of an arm's batters who hit left, by the hand he throws with.
 *
 * Lineups stack the other hand against him, so a left-hander sees fewer
 * left-handed bats than a right-hander does. Fitted on card-series lines
 * (Docs/Arm Model Audit 2026-10-31): 0.35 for LHP (90% interval 0.29-0.40)
 * and 0.50 for RHP (0.46-0.53), better held out in 20 of 20 splits on runs
 * allowed and 16 of 20 on FIP. One share for every arm (0.45) was in use
 * until 2026-11-13.
 *
 * On team wins (scripts/model-review/wins-ab.py, the 42 exports in git,
 * 3,580 team-events): whole team score r 0.4107 to 0.4113, better in 37 of 40
 * export half-samples; 40 of 40 on the 36 cap exports, 13 of 40 on the six
 * PTCS 7 Championship brackets (1971 Dodger Stadium, a right-handed field),
 * where an explicit `pitchLhbShare` is the better tool.
 */
export const PITCH_LHB_SHARE = { L: 0.35, R: 0.5, unknown: 0.45 } as const;
export function pitchLhbShareFor(throws: string | null | undefined): number {
  return throws === "L" ? PITCH_LHB_SHARE.L : throws === "R" ? PITCH_LHB_SHARE.R : PITCH_LHB_SHARE.unknown;
}
