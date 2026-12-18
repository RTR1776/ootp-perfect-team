import test from "node:test";
import assert from "node:assert/strict";
import { challengeCard, estimate, fitPrior, fipFromRates } from "./projection-challenger";
import { projectCard, projectionEnvs } from "./projections";
import { eraTable } from "./tournament-env";

const samples = Array.from({length:12},(_,i) => ({
  weight: 40, projected: 4 + (i-5.5)/10, actual: 3 + 1.5*(i-5.5)/10,
}));

test("no prior or too few qualified forms preserves baseline", () => {
  assert.equal(fitPrior(samples.slice(0,9),"fip"),undefined);
  assert.equal(fitPrior(samples,"woba"),undefined);
  assert.deepEqual(estimate(4),{base:4,shift:4,challenger:4});
});
test("weighted fit corrects both field mean and spread", () => {
  const fit = fitPrior(samples,"fip")!;
  assert.ok(Math.abs(estimate(5,fit).challenger-4.5)<1e-9);
  assert.equal(estimate(5,fit).shift,4);
  const bigger = fitPrior([...samples,{weight:480,projected:6,actual:6}],"fip")!;
  assert.equal(bigger.center,5);
  assert.equal(bigger.target,4.5);
});
test("hitter spread, degenerate predictors and outlier slopes are constrained", () => {
  assert.equal(fitPrior(samples.map(r=>({...r,weight:120})),"woba")!.slope,1);
  assert.equal(fitPrior(samples.map(r=>({...r,projected:4})),"fip")!.slope,1);
  assert.equal(fitPrior(samples.map(r=>({...r,actual:10*r.actual})),"fip")!.slope,2.5);
});
test("component FIP reproduces current card with no history and leaves it intact", () => {
  const ratings: Record<string,number> = {};
  for (const k of ["Stuff","Control","pHR","pBABIP"]) {
    ratings[k+" vL"]=100;
    ratings[k+" vR"]=140;
  }
  const p = projectCard({isPitcher:true,throws:"L",ratings},projectionEnvs(eraTable["0"].rates,null))!;
  const before = structuredClone(p);
  const result = challengeCard(p);
  assert.ok("componentFip" in result && Math.abs(Number(result.componentFip)-p.all)<1e-9);
  const changed = challengeCard(p,{k9:fitPrior(samples,"k9")});
  assert.ok("rates" in changed && "componentFip" in changed);
  assert.equal(changed.componentFip,fipFromRates(changed.rates as Parameters<typeof fipFromRates>[0]));
  assert.deepEqual(p,before);
});
