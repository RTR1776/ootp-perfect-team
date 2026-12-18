import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {fieldHistory,type History} from '@/lib/analytics/challenger-v5';
const dir=process.argv[2]??'../../v5';
const today=Date.parse('2026-10-31')/86400000;
type Line=History & {v2:number;v3:number};
const fields:Record<string,Line[]>=JSON.parse(gunzipSync(readFileSync(dir+'/daily.json.gz')).toString());
const pool=new Map<number, {date:string;v2:number;v3:number}>(JSON.parse(readFileSync(dir+'/series/cards.json','utf8')).map((x:{cardId:number})=>[x.cardId,x]));
const output=[];
for(const field of Object.values(fields)){
 const prior=new Map(field.map(x=>[x.id,.65*x.v2+.35*x.v3]));
 const adjusted=fieldHistory(field,id=>prior.get(id),today);
 for(const pitcher of [true,false]){
  const same=field.filter(x=>x.pitcher===pitcher);
  const k=pitcher?900:1300;
  const history=same.map(x=>{
   let n=0,r=0,post=0,actual=0;
   for(const [day,w,y] of x.days){
    if(day<=today){const f=2**((day-today)/30);n+=w*f;r+=y*f;}
    else{post+=w;actual+=y;}
   }
   return {x,n,r,post,actual};
  });
  const total=history.reduce((a,h)=>a+h.n,0)||1;
  const level=(key:'v2'|'v3')=>history.reduce((a,h)=>a+h.n*h.x[key],0)/total;
  const a=level('v2'),b=level('v3');
  for(const {x,n,r,post,actual} of history){
   const c=pool.get(x.id);
   if(!c||post<150||c.date>='2026-11-01')continue;
   const blend=(prior:number,avg:number)=>(prior*k+700*r+n*avg)/(k+n);
   const z=adjusted.get(x.id),raw=prior.get(x.id)!;
   const v5=z?(raw*k+z.runs*z.n)/(k+z.n):raw;
   output.push({...c,v2:blend(x.v2,a),v3:blend(x.v3,b),v5,unadjusted:blend(raw,.65*a+.35*b),post,y:actual*700/post,score:actual*700/post});
  }
 }
}
writeFileSync(dir+'/forward/cards.json',JSON.stringify(output));
