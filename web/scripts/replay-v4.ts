import {readFileSync,writeFileSync} from 'node:fs';
import {rosterObjective, staffStaminaRuns} from '@/lib/roster-objective';
import {HIT_POS, type FillCard} from '@/lib/roster-fill';
type Row={series:string,id:number,cardId:number,name:string,pos:string,role:string,mode:string,score:number,y:number,value:number,stm:number,stuff:number,gb:number,rating:number,ir:number,orf:number,v:number,v2:number,v3:number};
const dir=process.argv[2] ?? '../../v4';
const groups=new Map<string, Row[]>();
for(const c of JSON.parse(readFileSync(dir+'/cards.json','utf8')) as Row[]){
 if(!groups.has(c.series))groups.set(c.series,[]);
 groups.get(c.series)!.push(c);
}
const shape={lineupPos:[...HIT_POS,'DH'],spKeys:['SP1','SP2','SP3','SP4','SP5'],rpKeys:['CL','RP1','RP2','RP3','RP4','RP5','RP6'],benchKeys:['BN1','BN2','BN3','BN4','BN5'],bats:14};
const keys=[...shape.lineupPos,...shape.spKeys,...shape.rpKeys,...shape.benchKeys];
const rows=[];
for(const [series,a] of groups){
 const pool: FillCard[]=a.map(c=>({val:c.value,year:null,baseOwned:true,variantOwned:!!c.v,cardId:c.cardId,name:c.name,role:c.role,isPitcher:['SP','RP'].includes(c.pos),variant:!!c.v,ratings:{Stamina:c.stm,Stuff:c.stuff,GB:c.gb,'OF Range':c.orf,'Infield Range':c.ir,['Pos Rating '+c.pos]:c.rating}}))
 const byId=new Map(a.map(c=>[c.cardId,c]));
 const eligible=keys.map(k=>a.filter(c=>k.startsWith('SP')?c.pos==='SP':shape.rpKeys.includes(k)?c.pos==='RP':k==='BN1'?c.pos==='C':k.startsWith('BN')||k==='DH'?HIT_POS.some(p=>p===c.pos):c.pos===k));
 if(eligible.some(x=>!x.length))continue;
 const format=a[0].mode;
 for(const version of ['v2','v3','v4','v4-neutral','v4-short','v4-long']){
  const runs=new Map(pool.map((c,i)=>[c.cardId,(version==='v2'?a[i].v2:a[i].v3)+staffStaminaRuns(c)]));
  const obj=rosterObjective(pool,{shape,challengerV4:version.startsWith('v4'),format:version==='v4-short'?'Bo5':version==='v4-long'?'Bo9':version==='v4-neutral'?'Bo7':format,runsR:runs,runsL:runs,spWeight:1.26,rpWeight:2.7/7,staminaTerm:true,catcherRest:0});
  const board:Record<string,number>={};
  const chosen=new Set<string>();
  const put=(k:string,id:number)=>{if(shape.lineupPos.includes(k)){board['R:'+k]=id;board['L:'+k]=id;}else board[k]=id;};
  const get=(k:string)=>board[shape.lineupPos.includes(k)?'R:'+k:k];
  // Reserve the second catcher before filling the flexible slots.
  const order=[...HIT_POS,'BN1',...shape.spKeys,...shape.rpKeys,'DH',...shape.benchKeys.slice(1)];
  for(let pass=0;pass<3;pass++){
   for(const k of order){
    const prev=byId.get(get(k));
    if(prev)chosen.delete(prev.name);
    let best:Row|undefined,score=-Infinity;
    const additive = !version.startsWith("v4") || k.startsWith("BN") || k==="DH";
    for(const c of eligible[keys.indexOf(k)]){
     if(chosen.has(c.name))continue;
     put(k,c.cardId);
     const val=additive ? (k==="DH" ? runs.get(c.cardId)! : shape.lineupPos.includes(k) ? obj.slotValue("R:"+k,c.cardId)+obj.slotValue("L:"+k,c.cardId) : obj.slotValue(k,c.cardId)) : obj.objective(board);
     if(val>score){score=val;best=c;}
    }
    if(best){put(k,best.cardId);chosen.add(best.name);}
   }
  }
  if(chosen.size!==26)continue;
  const lineup=keys.map(k=>byId.get(get(k))!);
  const mean=(lo:number,hi:number,glove=false)=>lineup.slice(lo,hi).reduce((s,c)=>s+(glove?c.score:c.y),0)/(hi-lo);
  const bats=(8*mean(0,8,true)+mean(8,9))/9;
  const arms=.7*mean(9,14)+.3*mean(14,21);
  rows.push({series,format,version,bats,arms,total:bats+arms,cost:lineup.reduce((s,c)=>s+c.value,0),picks:lineup.map((c,i)=>[keys[i],c.id,c.v,c.name])});
 }
}
writeFileSync(dir+'/boards.json',JSON.stringify(rows));
