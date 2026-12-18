export const V5 = process.env.NEXT_PUBLIC_OOTP_CHALLENGER_V5 !== "0";

export type History = { id:number; pitcher:boolean; days: [number,number,number][] };
type Field = { n:number; sum:number; usage:Map<number,number> };
const field = ():Field => ({n:0,sum:0,usage:new Map()});
function add(f:Field,id:number,w:number,value:number) {
  f.n+=w; f.sum+=value*w; f.usage.set(id,(f.usage.get(id)??0)+w);
}
function shift(a:Field,b:Field) {
  if (!a.n || !b.n) return {delta:0,churn:0};
  let common=0;
  for (const [id,n] of a.usage) common+=Math.min(n/a.n,(b.usage.get(id)??0)/b.n);
  return {delta:a.sum/a.n-b.sum/b.n,churn:Math.max(0,1-common)};
}

/** Daily outcomes already subtract the day's field. Translate back onto its own
 * ratings level. Downweight results against dissimilar opposing pools instead
 * of adding a second bonus for the same opposition. */
export function fieldHistory(rows:History[],model:(id:number)=>number|null|undefined,today:number,halfLife=30) {
  const days=new Map<number,Field[]>(), recent=[field(),field()];
  let latest=-Infinity;
  for(const row of rows) {
    const value=model(row.id);
    if(value==null || !Number.isFinite(value)) continue;
    for(const [day,n] of row.days){
      if(day>today || !(n>0)) continue;
      if(!days.has(day))days.set(day,[field(),field()]);
      add(days.get(day)![+row.pitcher],row.id,n,value);
      latest=Math.max(day,latest);
    }
  }
  for(const [day,pair] of days) if(day>=latest-13) pair.forEach((f,i)=>{
    if(!f.n)return;
    for(const [id,n] of f.usage)add(recent[i],id,n,f.sum/f.n);
  });
  const factors=new Map<number,number[]>();
  for(const [day,pair] of days) factors.set(day,pair.map((_,i)=>{
    const opp=shift(pair[1-i],recent[1-i]), own=shift(pair[i],recent[i]);
    const mismatch=Math.abs(opp.delta)/12 + .55*opp.churn + .35*own.churn;
    return 2**((day-today)/halfLife) / (1+Math.min(2,mismatch));
  }));
  const out=new Map<number,{runs:number;n:number}>();
  for(const row of rows){
    const i=+row.pitcher;
    for(const [day,n,dev] of row.days){
      const f=days.get(day)?.[i], weight=factors.get(day)?.[i];
      if(!f?.n || !weight || !(n>0))continue;
      const x=out.get(row.id)??{runs:0,n:0};
      x.runs+=weight*(700*dev+n*f.sum/f.n);
      x.n+=weight*n;
      out.set(row.id,x);
    }
  }
  for(const x of out.values()) x.runs/=x.n;
  return out;
}

// Spend less offense on elite range already rewarded by position grade.
// Preserve the full CF premium and give more protection below the range floor.
export function rangePremium(pos:string,extra:number) {
  const priority:Record<string,number>={CF:1,SS:.55,LF:.35,"3B":.35,RF:.25,"2B":.3,"1B":.25};
  const rate=priority[pos]??0;
  return extra<0 ? extra*Math.sqrt(rate) : rate*(Math.min(2,extra)+.25*Math.max(0,extra-2));
}
