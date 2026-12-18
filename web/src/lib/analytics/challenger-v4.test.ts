import {test} from "node:test";
import assert from "node:assert/strict";
import {contactProfile, rangeRuns, stretches, readiness, penPlan} from "./challenger-v4";
import {rosterObjective} from "../roster-objective";
import {envFitMaps} from "./env-fit";
import {eraTable} from "./tournament-env";

test("V4 favors range up the middle and tolerates lower RF, 2B and 1B range", () => {
  function gain(pos:string) {
    const at = (n:number) => rangeRuns(pos,{"Infield Range":n,"OF Range":n,["Pos Rating "+pos]:100});
    return at(105)-at(85);
  }
  for (const p of ["RF","2B","1B"]) assert.ok(gain(p)<gain("SS") && gain(p)<gain("CF"));
  assert.equal(rangeRuns("CF",{"OF Range":120}),0);
});
test("V4 consecutive workload affects readiness and leverage stays normalized", () => {
  assert.deepEqual(stretches("Bo5 Finals Bo7"),[5,7]);
  assert.deepEqual(stretches("Quadruple round robin, 16-team pools, top 8 to a best-of-9 bracket"),[15,9]);
  assert.equal(readiness([],30),100);
  assert.ok(readiness([30,30],20)<readiness([30],20));
  assert.ok(readiness([30],20)<readiness([30],65));
  const plans=["Bo5","BO9"].map(mode=>penPlan(mode,[1,1,1],[1.6,1,.7],60));
  assert.ok(plans[0].tilt[0]>plans[1].tilt[0]);
  for(const p of plans) assert.ok(Math.abs(p.tilt.reduce((x,y)=>x+y,0)-3)<1e-8);
});
test("the V4 roster values the same SS range more behind ground ball pitchers",()=>{
  const run=(gb:number,range:number)=>{
    const pool=[1,2].map(cardId=>({cardId,name:String(cardId),year:null,val:100,isPitcher:cardId===2,role:null,baseOwned:true,variantOwned:false,variant:false,ratings:{"Infield Range":range,"Pos Rating SS":100,GB:gb}}));
    const obj=rosterObjective(pool,{challengerV4:true,shape:{lineupPos:["SS"],spKeys:["SP1"],rpKeys:[],benchKeys:[],bats:1},runsR:new Map(),runsL:new Map()});
    return obj.objective({"R:SS":1,"L:SS":1,SP1:2});
  };
  assert.ok(run(0,120)-run(0,90)>run(4,120)-run(4,90));
  assert.ok(contactProfile({GB:4}).out>contactProfile({GB:0}).out);
});
test("history can be removed exactly for the ratings-only column",()=>{
  const ratings:Record<string,number>={};
  for(const k of ["Stuff","Control","pHR","pBABIP"])for(const side of [""," vL"," vR"])ratings[k+side]=120;
  const pool=[{cardId:1,ratings,bats:null,throws:"R",role:"SP",isPitcher:true}];
  const opts={challengerV4:true,park:null,eraYear:2010,era:eraTable["0"].rates};
  const raw=envFitMaps(pool,opts);
  const blended=envFitMaps(pool,{...opts,observed:new Map([[1,{n:8000,runs:25}]])});
  for(const k of ["runsR","runsL"] as const)assert.ok(Math.abs(raw[k].get(1)!-blended[k].get(1)!+blended.shifts!.get(1)!)<1e-8);
});
