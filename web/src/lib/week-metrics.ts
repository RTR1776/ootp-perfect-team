export type Projection = {
  club: string; label: string; model_score: number; w?: number; l?: number; rs?: number; ra?: number;
};
export type FieldRow = Projection & { rank: number; size: number; prob: number };
export type RunCheck = { id:number; name:string; before?:number; score?:number; rosterId?:number; status:string; at?:string; detail?:string; finish?:number; fieldSize?:number; points?:number };
export type WeekData = { baseKeys?:string[]; end:string; hits: Record<string,number>; arms: Record<string,number>; parks:Record<string, Record<string,number>>; lhp:number; source?:string; updated?:number };
export type ModelPack = { seeds?:Record<number,Record<string,number>>; week: WeekData; rows: Projection[]; excluded: [string,string,number,number,number,number][]; ids:number[] };
export function sunday(day:string) {
  const date=new Date(day+"T12:00:00Z");
  date.setUTCDate(date.getUTCDate()+(7-date.getUTCDay())%7);
  return date.toISOString().slice(0,10);
}
// PTCS 7 best-of-nine fit, at half slope after PTCS 9. Equal scores share a percentile.
export function rankField(rows:Projection[]):FieldRow[]{
  const groups=new Map<string,Projection[]>();
  for (const r of rows) { if (!groups.has(r.label)) groups.set(r.label,[]); groups.get(r.label)!.push(r); }
  const out:FieldRow[]=[];
  for (const g of groups.values()){
    const size=g.length;
    if (size<2 || new Set(g.map(x=>x.club)).size!==size) throw Error("Incomplete or duplicate field");
    g.sort((a,b)=>b.model_score-a.model_score);
    for(let i=0;i<size;){
      let j=i+1;
      while(j<size&&g[j].model_score===g[i].model_score) j++;
      const prob=1/(1+Math.exp(-0.9836241143075255*(.5-(i+j)/(2*size))));
      for(let k=i;k<j;k++) out.push({...g[k],rank:i+1,size,prob});
      i=j;
    }
  }
  return out;
}
export function validField(rows:Projection[],complete:boolean){
  if(!Array.isArray(rows)||rows.length<2||rows.length>10000)return false;
  if(!rows.every(r=>r&&[r.club,r.label].every(x=>typeof x==="string"&&x.trim().length>0&&x.length<=180)&&Number.isFinite(r.model_score)&&
    (complete ? [r.w,r.l,r.rs,r.ra].every(v=>Number.isSafeInteger(v)&&v!>=0) && (r.w!+r.l!>0) : [r.w,r.l,r.rs,r.ra].every(v=>v==null))))return false;
  try { rankField(rows);return true; }catch{return false;}
}

type StatRow={cid:number|null;isVariant:boolean;pos:string;ip:number;pa:number;stats:Record<string,number>;org:string};
export type Played={key:string; n:number; observed:number; forecast:number};
export function measured(week:WeekData,rows:StatRow[],side:string):Played[]{
  const pitch=side==="all", src=pitch?week.arms:week.hits;
  const byCard=new Map<string,{key:string;forecast:number}>();
  const base=new Set(week.baseKeys??[]);
  for(const [key,forecast] of Object.entries(src)){
    const [cid,split]=key.split("|");
    if(base.has(key) && (pitch||side===split))byCard.set(cid+"|"+split,{key,forecast});
  }
  const totals=new Map<string,{value:number;weight:number}>();
  let value=0,weight=0;
  for(const r of rows){
    const s=r.stats;
    const role=pitch?((s.G_p? (s.GS_p||0)>=s.G_p*.5:r.pos==="SP")?"SP":"RP"):side;
    const n=pitch?r.ip:(s.AB||0)+(s.BB||0)-(s.IBB||0)+(s.HP||0)+(s.SF||0);
    if(!(n>0))continue;
    const v=pitch?9*(s.Ra||0):560*(.69*((s.BB||0)-(s.IBB||0))+.72*(s.HP||0)+.888*(s.b1||0)+1.271*(s.b2||0)+1.616*(s.b3||0)+2.101*(s.HR||0));
    value+=v;weight+=n;
    if(r.isVariant || !r.cid) continue;
    const id=r.cid+"|"+role, t=totals.get(id)??{value:0,weight:0};
    t.value+=v;t.weight+=n;totals.set(id,t);
  }
  if(!weight||!value)return [];
  const out:Played[]=[];
  for(const [id,t] of totals){
    const a=byCard.get(id);if(!a)continue;
    out.push({...a,n:t.weight,observed:(pitch?-1:1)*(t.value/t.weight-value/weight)});
  }
  return out;
}
export function updateWeek(prev:WeekData, end:string, data:Played[], source:string):WeekData {
  const next={...prev,hits:{...prev.hits},arms:{...prev.arms},end,source,updated:data.length};
  for(const {key,n,observed,forecast} of data){
    const arm=key.includes("|SP|")||key.includes("|RP|");
    const prior=arm?2000:30000;
    (arm?next.arms:next.hits)[key]=forecast+(observed-forecast)*n/(n+prior);
  }
  return next;
}

export function validSeeds(seeds: ModelPack["seeds"], ids:number[]){
  if(seeds==null)return true;
  return typeof seeds==="object" && !Array.isArray(seeds) && Object.entries(seeds).every(([id,board])=>
    ids.includes(Number(id))&&board&&typeof board==="object"&&!Array.isArray(board)&&Object.keys(board).length<=60&&
    Object.entries(board).every(([slot,cid])=>/^(?:[RL]:(?:C|[123]B|SS|[LCR]F|DH)|CL|(?:RP|SP|BN)[1-9]\d?)$/.test(slot)&&
      Number.isSafeInteger(cid)&&Math.abs(cid)>0&&Math.abs(cid)<1e8));
}
