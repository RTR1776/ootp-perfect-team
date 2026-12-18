import {readFileSync,writeFileSync} from 'node:fs';
import {penPlan} from '@/lib/analytics/challenger-v4';
import {penTilt} from '@/lib/roster-objective';
import field from '@/data/field-construction.json';
const dir=process.argv[2] ?? '../../v4';
const formats=JSON.parse(readFileSync(dir+'/formats.json','utf8'));
const shares=penTilt(7,false), tilt=penTilt(7);
const weights=field.series as Record<string,{spWeight?:number|null,rpWeight?:number|null}>;
const rows=[];
for(const series of new Set<string>(JSON.parse(readFileSync(dir+'/cards.json','utf8')).map((x:{series:string})=>x.series))){
 const sp=5*(weights[series]?.spWeight ?? 1.26),rp=7*(weights[series]?.rpWeight ?? 2.7/7);
 const pitches=Math.min(85,Math.max(28,150*rp/(sp+rp)));
 for(const [k,mode] of Object.entries({actual:formats[series]??'Bo7',short:'Bo5',long:'Bo9'})){
  const plan=penPlan(mode,shares,tilt.map((v,i)=>v/shares[i]),pitches);
  rows.push({series,k,pitches,tilt,weights:plan.tilt,costs:plan.cost.map(cost=>Array.from({length:150},(_,i)=>cost(i)))});
 }
}
writeFileSync(dir+'/pen.json',JSON.stringify(rows));
