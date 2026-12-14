import { test } from "node:test";
import assert from "node:assert/strict";
import { validSeeds, measured, rankField, sunday, updateWeek, validField, type WeekData } from "./week-metrics";

const clubs = ["A","B","C","D"].map((club,i)=>({club,label:"a",model_score:[8,5,5,3][i]}));
test("R1 odds use only within-field scores with equal odds for ties",()=>{
  const grades=rankField([...clubs,...clubs.map(r=>({...r,label:"b",model_score:2}))]);
  assert.deepEqual(grades.map(r=>r.rank),[1,2,2,4,1,1,1,1]);
  assert.ok(grades[0].prob>.5 && grades[0].prob<.6);
  assert.equal(grades[0].prob+grades[3].prob,1);
  assert.equal(grades[1].prob,.5);
  assert.ok(grades.slice(4).every(r=>r.prob===.5));
});
test("field snapshots and outcomes cannot be combined, duplicated or partially graded",()=>{
  assert.ok(validField(clubs,false));
  assert.ok(!validField(clubs,true));
  assert.ok(!validField([...clubs,clubs[0]],false));
  const grades=clubs.map(r=>({...r,w:4,l:5,rs:37,ra:29}));
  assert.ok(validField(grades,true));
  assert.ok(!validField(grades,false));
  assert.ok(!validField([{...grades[0],l:-1},...grades.slice(1)],true));
});
test("a new PEL week updates only matched base signatures and preserves the frozen source",()=>{
  const key="1|vL|R|100", arm="1|SP|87";
  const week:WeekData={end:"2026-12-13",hits:{[key]:2,"1|vL|R|112":7},arms:{[arm]:.25},baseKeys:[key,arm],parks:{},lhp:.4};
  const first={org:"A",pos:"SP",cid:1,ip:100,pa:500,isVariant:false,stats:{Ra:30,AB:500,b1:150}};
  const rows=[first,{...first,isVariant:true,stats:{Ra:70,AB:500,b1:90}}];
  const hits=measured(week,rows,"vL"), arms=measured(week,rows,"all");
  assert.equal(hits.length,1);
  assert.equal(hits[0].key,key);
  assert.equal(hits[0].n,500);
  assert.equal(measured(week,rows,"vR").length,0);
  assert.ok(Math.abs(arms[0].observed-1.8)<1e-6);
  const next=updateWeek(week,sunday("2026-12-14"),[...hits,...arms],"test");
  assert.equal(next.end,"2026-12-20");
  assert.equal(week.hits[key],2);
  assert.equal(next.hits["1|vL|R|112"],7);
  assert.ok(next.arms[arm]>.25 && next.arms[arm]<1.8);
  assert.ok(next.hits[key]>2 && next.hits[key]<hits[0].observed);
});

test("candidate rosters preserve signed variants and reject cross-event and unknown slots",()=>{
  const seeds={42:{"R:C":-5,"L:SS":10,CL:4,BN2:7,SP1:39}};
  assert.ok(validSeeds(seeds,[42]));
  assert.ok(!validSeeds(seeds,[43]));
  assert.ok(!validSeeds({42:{SP0:7}},[42]));
  assert.ok(!validSeeds({42:{SP1:0}},[42]));
});
