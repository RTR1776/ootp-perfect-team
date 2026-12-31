// Wednesday Around the Gold draft scorer: around-gold-draft.mts YEAR "PARK|none" "picked ids,|" ROUNDKEY "Name 85;Name 84|id..."  (empty pack = round pool, top 14)
import { loadDraftFormat } from "@/lib/draft/load"; import { makeEngine, advise, teamPlan } from "@/lib/draft/engine"; import { ALL_GROUPS, keepFor } from "@/lib/draft/formats";
const [Y,P,picks,key,pack]=process.argv.slice(2);
const at=(g:string,n=1,also:string[]=[])=>({key:`G-${g}`,label:`Gold ${g}`,tier:"Gold",groups:[g,...also],count:n,pack:"fixed"});
const bats=["C","1B","2B","3B","SS","LF","CF","RF","DH"];
const order=[["G-C",2],["G-1B",1],["G-2B",1],["G-3B",1],["G-SS",1],["G-LF",1],["G-CF",1],["G-RF",1],["S-bat",3],["S-SP",5],["S-RP",5],["B",2],["I",2]] as [string,number][];
const f:any={series:"wednesdayaroundgold",eventId:0,name:"Wednesday Around the Gold",short:"ATG",cards:26,envYear:+Y,dh:true,teams:128,mode:"Bo7",ordered:true,stadium:P==="none"?undefined:P,packSize:12,confirmed:[],assumed:[],
 floor:{default:60,SS:85,CF:90,"2B":85,RF:75},
 rounds:[at("C",2),at("1B",1,["DH"]),at("2B"),at("3B"),at("SS"),at("LF"),at("CF"),at("RF"),
 {key:"S-bat",label:"Silver hitter",tier:"Silver",groups:bats,count:3,pack:"mixed"},{key:"S-SP",label:"Silver SP",tier:"Silver",groups:["SP"],count:5,pack:"fixed"},{key:"S-RP",label:"Silver RP",tier:"Silver",groups:["RP"],count:5,pack:"fixed"},
 {key:"B",label:"Bronze",tier:"Bronze",groups:ALL_GROUPS,count:2,pack:"mixed"},{key:"I",label:"Iron",tier:"Iron",groups:ALL_GROUPS,count:2,pack:"mixed"}],
 screens:order.map(([round,keep])=>({round,keep}))};
const d:any=await loadDraftFormat(f,{custom:{stadium:P==="none"?null:P}}); const E:any=makeEngine(d.cards,d.ctx);
const team=picks.split(",").filter(Boolean).map(id=>E.cards.findIndex((c:any)=>c.id===+id)); if(team.includes(-1)) throw "bad pick";
const rem:any=Object.fromEntries(f.rounds.map((r:any)=>[r.key,r.count])); for(const i of team){const c=E.cards[i];const r=f.rounds.find((r:any)=>r.tier===c.tier&&r.groups.includes(c.group)&&rem[r.key]>0);rem[r.key]--;}
const norm=(s:string)=>s.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g,"").trim();
const n=d.cards.length; const idx:number[]=[];
for(const q of (pack??"").split(";").map(s=>s.trim()).filter(Boolean)){ const m=/^(.*?)(?: (\d+))?$/.exec(q)!; const h=/^\d+$/.test(q)?[E.cards.findIndex((c:any)=>c.id===+q)]:E.cards.slice(0,n).flatMap((c:any,i:number)=>norm(c.name).endsWith(norm(m[1]))&&(!m[2]||c.val===+m[2])?[i]:[]); if(h.length!==1) console.log("?? ",q,h.map((i:number)=>`${E.cards[i].id} ${E.cards[i].name} ${E.cards[i].val} ${E.cards[i].year} ${E.cards[i].group}`).join(" | ")||"NOT FOUND"); idx.push(...h); }
const round=f.rounds.find((r:any)=>r.key===key); const a=advise(E,{format:f,team,rem,round,pack:idx,play:{packSize:12,screenSize:12} as any});
console.log(`${Y} @ ${d.env.park} | typical ${a.typical?E.cards[a.typical.idx].name+" "+a.typical.score.toFixed(1):""} | cards ${n}`);
const g=(c:any)=>Object.entries(c.pos).map(([k,v])=>k+v).join(" ");
const base=teamPlan(E,team).value;
a.rows.slice(0,idx.length||14).forEach((r:any)=>{const c=E.cards[r.idx];console.log(`${(r.delta>=0?"+":"")+r.delta.toFixed(1)}`.padStart(7),String(c.id),`${c.name} ${c.val} ${c.year}`.padEnd(30),c.hand,`vR ${c.runsR.toFixed(0)} vL ${c.runsL.toFixed(0)}`.padEnd(14),c.isPitcher?`stm${c.stamina}`:`${g(c)}${c.frame&&c.pos.C?` fr${c.frame}`:""}`,`| now +${(teamPlan(E,[...team,r.idx]).value-base).toFixed(1)} |`,r.use,c.other?`| other role ${c.other.role??"bat"} vR ${c.other.runsR.toFixed(1)} vL ${c.other.runsL.toFixed(1)} stm ${c.other.stamina??c.stamina}`:"");});
if(+(process.env.PLAN||0)){const i=E.cards.findIndex((c:any)=>c.id===+process.env.PLAN!);const p=advise(E,{format:f,team,rem,round,pack:[i],play:{packSize:12,screenSize:12} as any}).baseline.plan;const sp=E.cards.slice(0,n).filter((c:any)=>c.tier==="Silver"&&c.role==="SP").map((c:any)=>c.runsR).sort((a:number,b:number)=>b-a);console.log("plan SP",p.rotation.map((i:number)=>E.cards[i]?.name+" "+E.cards[i]?.runsR.toFixed(1)).join(", "),"| silver SP quantiles",[.1,.25,.4,.5].map(q=>sp[Math.floor(q*sp.length)].toFixed(1)).join(" / "));}
if(team.length>10){const p=teamPlan(E,team);const nm=(i:number)=>i<0?"-":E.cards[i].name;console.log("R",p.R.map(nm).join(", "),"\nL",p.L.map(nm).join(", "),"\nSP",p.rotation.map(nm).join(", "),"\nRP",p.pen.map(nm).join(", "),"\nBN",p.bench.map(nm).join(", "));}
// TRI=k: the best k-card sets from the pack for the team as it stands
if(process.env.TRI){const res:any[]=[];const K=+process.env.TRI!;const go=(st:number,cur:number[])=>{if(cur.length===K){res.push([teamPlan(E,[...team,...cur]).value,cur]);return;}for(let k=st;k<idx.length;k++)go(k+1,[...cur,idx[k]]);};go(0,[]);res.sort((a,b)=>b[0]-a[0]);for(const [v,c] of res.slice(0,12))console.log((v-res[0][0]).toFixed(1),c.map((i:number)=>E.cards[i].name).join(" + "));const p=teamPlan(E,[...team,...res[0][1]]);const nm=(i:number)=>i<0?"-":E.cards[i].name;console.log("R",Array.from(p.R).map(nm).join(", "),"\nL",Array.from(p.L).map(nm).join(", "),"\nBN",p.bench.map(nm).join(", "));}
process.exit(0);
