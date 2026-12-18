/** Offline replay. No database, no writes to deployed coefficients. */
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { parseLeagueExport, type LeagueStint } from "@/lib/ingest/league";
import { wobaOf, fipOf } from "@/lib/analytics/league";
import { projectCard, projectionEnvs } from "@/lib/analytics/projections";
import { eraFor, parkFor } from "@/lib/analytics/tournament-env";
import { challengeCard, fitPrior, pitchComponents, type History, type Metric, type Sample } from "@/lib/analytics/projection-challenger";

type Event = { file: string; series: string; order: number; year: number; park: string | null; rules: string; format: string };
const fixtures = !process.argv[2];
const root = process.argv[2] ?? "../Tourney Data/Cap Exports";
const files = readdirSync(root).filter(f => /\.csv$/i.test(f));
// Historical assumptions from scripts/cap-study/teams.py. Never apply these to private archives.
const years: Record<string, number> = {
  earlyyearscap:1888, nightmarecap:1971, c4q1:1979, goldfloorcapweekly:1994,
  silveronlycapdaily:1998, goldcapdaily:1999, highsilverlowgoldcap:2007,
  bronzecapweekly:2016, bronzeonlycapdaily:2019, c4q4:2023, highironfloorgoldceilingweekly:2010,
};
function fixture(file: string): Event {
  const [,series,run] = /^(.+)_(\d+)\.csv$/.exec(file) ?? [];
  const year = series === "goldfloorcapweekly" && +run < 28 ? 2010 : years[series];
  return { file, series, order:+run, year, park:null, rules:"proxy", format:"fixture" };
}
if (!fixtures && !process.argv[3]) {
  console.log(JSON.stringify(files.sort().map(file => ({file,series:"",order:null,year:null,park:null,rules:"",format:""})),null,2));
  process.exit(0);
}
const events: Event[] = fixtures ? files.map(fixture) : JSON.parse(readFileSync(process.argv[3],"utf8"));
const unique = new Set<string>();
for (const e of events) {
  if (basename(e.file) !== e.file || !files.includes(e.file) || unique.has(e.file) ||
      !e.series?.trim() || !e.rules?.trim() || !Number.isSafeInteger(e.order) || e.order <= 0 ||
      !Number.isInteger(e.year) || !eraFor(e.year) ||
      (e.park !== null && !parkFor(e.park).row) ||
      !(fixtures ? e.format === "fixture" : ["cap","slots","cap+slots","neither"].includes(e.format))) {
    throw Error("Invalid or duplicate event metadata for " + e.file);
  }
  unique.add(e.file);
}
events.sort((a,b) => a.series.localeCompare(b.series) || a.order-b.order);

function project(s: LeagueStint, env: ReturnType<typeof projectionEnvs>) {
  const keys = s.isPitcher ? [["Stuff","STU"],["Control","CON"],["pHR","HRA"],["pBABIP","PBAB"]]
    : [["Avoid K","Kav"],["Eye","EYE"],["Power","POW"],["Gap","GAP"],["BABIP","BABr"]];
  const ratings: Record<string,number> = {};
  for (const side of [" vL"," vR"]) for (const [to,from] of keys) {
    const x = s.ratings[from+side];
    if (!(x > 0)) return null;
    ratings[to+side] = x;
  }
  return projectCard({...s,ratings},env);
}

type Result = { file: string; previous: string; format: string; year: number; metric: string; lines: number;
  weight: number; base: number; shift: number; challenger: number; components: number };
const results: Result[] = [];
type Arm = { base:number; components:number; actual:number };
const ranking = [];
function concordance(arms: Arm[]) {
  let pairs = 0, base = 0, components = 0;
  for (let i = 0; i < arms.length; i++) for (let j = 0; j < i; j++) {
    const a = arms[i], b = arms[j];
    const diff = a.actual - b.actual;
    if (Math.abs(diff) < 1e-9) continue;
    const credit = (delta:number) => Math.abs(delta)<1e-9 ? 0.5 : Number(diff*delta>0);
    pairs++;
    base += credit(a.base-b.base);
    components += credit(a.components-b.components);
  }
  return {pairs, base: pairs ? base/pairs : null, components: pairs ? components/pairs : null};
}
let prior: History = {}, last: Event | undefined;
for (const e of events) {
  if (last?.series === e.series && last.order >= e.order) throw Error("Ambiguous order for " + e.file);
  if (last?.series !== e.series || last.year !== e.year || last.park !== e.park ||
      last.rules !== e.rules || last.format !== e.format) prior = {};
  const env = projectionEnvs(eraFor(e.year)!.row.rates,parkFor(e.park).row);
  const source = readFileSync(join(root,e.file),"utf8");
  const headers = new Set(source.split("\n",1)[0].trim().replaceAll('"','').split(","));
  const required = ["CID","POS","ORG","BF","IP","BB_1","HP_1","K_1","HR_1","PA","AB","BB","IBB","HP","SF","HR","1B_1","2B_1","3B_1"];
  const { stints,stats } = parseLeagueExport(source,e.file);
  if (stats.truncated || !stints.length || required.some(k=>!headers.has(k))) {
    console.error("Skipped incomplete export",e.file);
    prior = {};
    last = e;
    continue;
  }
  const groups = new Map<string, LeagueStint[]>();
  for (const s of stints) {
    if (s.isFreeAgent || !s.cid || !(s.isPitcher ? s.stats.BF : s.pa)) continue;
    // Patch changes and variants can produce different played splits for one ID.
    const keys = s.isPitcher ? ["STU","CON","PBAB","HRA"] : ["Kav","BABr","GAP","POW","EYE"];
    const splits = keys.flatMap(k => [s.ratings[k+" vL"],s.ratings[k+" vR"]]);
    const id = [s.cid,s.isPitcher,s.isVariant,s.ratings.VLvl ?? 0,s.bats,s.throws,...splits].join("/");
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push(s);
  }
  const arms: Arm[] = [];
  const samples: Partial<Record<Metric,Sample[]>> = {};
  const scores = new Map<string,Result>();
  for (const rows of groups.values()) {
    const pit = rows[0].isPitcher;
    const metric = pit ? "fip" : "woba";
    const sum = (k:string) => rows.reduce((v,r) => v+(r.stats[k] ?? 0),0);
    const weight = pit ? rows.reduce((v,r) => v+r.ip,0) : sum("AB")+sum("BB")-sum("IBB")+sum("SF")+sum("HP");
    if (!(weight > 0)) continue;
    const card = project(rows[0],env);
    if (!card) continue;
    const actual = pit ? fipOf(rows) : wobaOf(rows);
    const prediction = challengeCard(card,prior);
    if (prior[metric] && weight >= (pit ? 33 : 100)) {
      const score = scores.get(metric) ?? { file:e.file,previous:last!.file,year:e.year,format:e.format,metric,
        lines:0,weight:0,base:0,shift:0,challenger:0,components:0 };
      score.lines++;
      score.weight += weight;
      for (const key of ["base","shift","challenger"] as const) score[key] += weight*Math.abs(prediction[key]-actual);
      const component = "componentFip" in prediction ? Number(prediction.componentFip) : prediction.challenger;
      if (pit) arms.push({actual,base:card.all,components:component});
      score.components += weight*Math.abs(component-actual);
      scores.set(metric,score);
    }
    (samples[metric] ??= []).push({weight,actual,projected:card.all});
    if (pit) {
      const rates = pitchComponents(card);
      for (const [key,counter] of [["k9","Ka"],["bb9","BBa"],["hr9","HRa"],["hp9","HPa"]] as const) {
        (samples[key] ??= []).push({weight,actual:9*sum(counter)/weight,projected:rates[key]});
      }
    }
  }
  // Only after every prediction is scored may this export become history.
  prior = {};
  for (const k of Object.keys(samples) as Metric[]) prior[k] = fitPrior(samples[k]!,k);
  if (!prior.fip || !prior.woba) console.error("Insufficient qualified history",e.file);
  last = e;
  if (arms.length > 1) ranking.push({file:e.file,format:e.format,...concordance(arms)});
  results.push(...scores.values());
}
function summary(rows: Result[]) {
  const weight = rows.reduce((v,r) => v+r.weight,0);
  const mean = (key:"base"|"shift"|"challenger"|"components") => rows.reduce((v,r) => v+r[key],0)/weight;
  return {events:rows.length,lines:rows.reduce((v,r)=>v+r.lines,0),weight,base:mean("base"),shift:mean("shift"),
    challenger:mean("challenger"),components:mean("components"),improved:rows.filter(r=>r.challenger<r.base).length,
    componentImproved:rows.filter(r=>r.components<r.base).length};
}
const totals = Object.fromEntries([...new Set(results.map(r=>r.format+"/"+r.metric))].map(key =>
  [key, summary(results.filter(r=>r.format+"/"+r.metric===key))]));
console.log(JSON.stringify({files:files.length,included:events.length,totals,ranking,
  results:results.map(r=>({...r,...summary([r])}))},null,2));
if (!results.length) process.exitCode = 1;
