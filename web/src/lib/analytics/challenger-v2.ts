import model from "@/data/challenger-v2.json";
import { pitchLhbShareFor } from "./pitcher-platoon";

/** Residual run values above the calibrated optimizer, learned within fields. */
export function v2Adjustment(card: {
  ratings: Record<string, number>; isPitcher: boolean; throws: string | null;
}, year: number, board: "L" | "R", share?: number) {
  const fit = card.isPitcher ? model.pit : model.bat;
  const band = year < 1946 ? 1 : year < 1977 ? 2 : year < 1994 ? 3 : year < 2010 ? 4 : 5;
  function delta(side: string) {
    let result = 0;
    for (const [i,key] of fit.names.entries()) {
      const raw = card.ratings[key + " v" + side];
      if (!(raw > 0)) return 0;
      const x = Math.min(250, Math.max(20,raw));
      const common = fit.co[0][i], era = fit.co[band][i];
      result += (common[0]+era[0])*(x-110);
      model.knots.forEach((k,j) => {
        result += (common[j+1]+era[j+1])*(Math.max(x-k,0)-Math.max(110-k,0));
      });
    }
    return 0.5 * result / 40;
  }
  if (!card.isPitcher) return delta(board);
  // The arm's R board is the combined price. Keep the existing split trust.
  const left = delta("L"), pl = share ?? pitchLhbShareFor(card.throws);
  const both = pl * left + (1-pl) * delta("R");
  return board === "R" ? both : both + .66 * (left - both);
}
