import {test} from "node:test";
import assert from "node:assert/strict";
import {fieldHistory,rangePremium,type History} from "./challenger-v5";

const rows:History[]=[
 {id:1,pitcher:false,days:[[5,100,1],[25,100,1]]},
 {id:2,pitcher:true,days:[[5,100,-1]]},
 {id:3,pitcher:true,days:[[25,100,-1]]}
];
test("V5 reduces exposure when opponents change without awarding phantom runs",()=>{
 const scores=[0,10,-12,12];
 const read=fieldHistory(rows,id=>scores[id],25);
 assert.ok(read.get(1)!.n>100 && read.get(1)!.n<125);
 assert.ok(Math.abs(read.get(1)!.runs-17)<1e-8);
 assert.equal(read.get(3)!.runs,5);
});
test("V5 ignores future games and restores daily levels before pooling",()=>{
 const extra:History={id:4,pitcher:false,days:[[5,100,0],[35,400,90]]};
 const result=fieldHistory([...rows,extra],id=>id===4?20:10,5);
 assert.equal(result.get(1)!.runs,22);
 assert.equal(result.get(4)!.n,100);
 assert.equal(result.has(3),false);
});
test("V5 prices CF range above corner range and tapers elite premiums",()=>{
 assert.equal(rangePremium("CF",2),2);
 assert.ok(rangePremium("CF",4)<4);
 assert.ok(rangePremium("SS",2)>rangePremium("RF",2));
 assert.ok(rangePremium("SS",-2)<-rangePremium("SS",2));
});
