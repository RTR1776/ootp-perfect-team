import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { SESSION_COOKIE,verifySessionToken } from "@/lib/auth";
import { currentEnd,forecastFor,freeze,loadRecord,selectRows,setup } from "@/lib/week-store";
import { validSeeds,validField,type Projection,type ModelPack,type RunCheck } from "@/lib/week-metrics";
import { propose } from "@/lib/weekly-boards";
import { POST as saveRoster } from "../rosters/route";

export const maxDuration=60;
const fail=(error:string,status=400)=>Response.json({error},{status});
const mapOk=(m:Record<string,number>)=>m&&typeof m==="object"&&!Array.isArray(m)&&Object.entries(m).every(([k,v])=>k.length<160&&Number.isFinite(v)&&Math.abs(v)<1000);
export async function POST(req:Request){
  if(!await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value))return fail("Sign in",401);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return fail("Expected JSON");
  if(Number(req.headers.get("content-length"))>3500000)return fail("File too large");
  const b=await req.json().catch(()=>null);
  if(!b)return fail("Invalid JSON");
  const end=currentEnd();
  await setup();
  if(b.action==="opening"){
    const q=b.payload as ModelPack,w=q?.week;
    if(!w||end!==w.end||!mapOk(w.hits)||!mapOk(w.arms)||!w.parks||!Object.values(w.parks).every(mapOk)||
       !Array.isArray(w.baseKeys)||!w.baseKeys.length||!w.baseKeys.every(k=>typeof k==="string"&&(Object.hasOwn(w.hits,k)||Object.hasOwn(w.arms,k)))||
       !(w.lhp>0&&w.lhp<1)||!validField(q.rows,true)||!Array.isArray(q.excluded)||
       !q.excluded.every(a=>Array.isArray(a)&&a.length===6&&a.slice(0,2).every(x=>typeof x==="string")&&a.slice(2).every(Number.isFinite))||
       !Array.isArray(q.ids)||q.ids.length>250||!q.ids.every(Number.isSafeInteger)||!validSeeds(q.seeds,q.ids))return fail("Check the forecast date and file format.");
    await selectRows(sql`insert into model_records(tag,data) values
      (${"pel/"+end},${JSON.stringify(w)}::jsonb),
      ('replay/ptcs9',${JSON.stringify({rows:q.rows,excluded:q.excluded})}::jsonb),
      (${"seeds/"+end},${JSON.stringify(q.seeds??{})}::jsonb),
      (${"catalog/"+end},${JSON.stringify([...new Set(q.ids)])}::jsonb)
      on conflict(tag) do nothing returning tag`);
    return Response.json({ok:true});
  }
  if(b.action==="field" || b.action==="finish"){
    const name=b.payload?.event;
    if(typeof name!=="string"||!name.trim()||name.length>90)return fail("Give the tournament a unique event name.");
    const rows=b.payload.rows as Projection[];
    const done=b.action==="finish";
    if(!Array.isArray(rows))return fail("Include the field rows.");
    const prior=await loadRecord<Projection[]>("field/"+name);
    const key=(r:Projection)=>JSON.stringify([r.label,r.club]);
    if(done){
      if(!prior)return fail("Freeze this field before loading its results.");
      const byKey=new Map(prior.map(r=>[key(r),r.model_score]));
      if(rows.length!==prior.length || rows.some(r=>!r||!byKey.has(key(r))))return fail("Club or bracket names differ from the frozen field.");
      for(const r of rows) r.model_score=byKey.get(key(r))!;
    }
    if(!validField(rows,done))return fail("Use unique teams and valid scores. Outcomes must be submitted separately.");
    const ok=await freeze((done?"finish/":"field/")+name,rows);
    return ok?Response.json({ok}):fail("Already recorded. The original remains frozen.",409);
  }
  if(b.action==="search"){
    const ids=b.ids;
    if(!Array.isArray(ids)||!ids.length||ids.length>5||!ids.every(Number.isSafeInteger))return fail("Choose up to five events.");
    const {ids:allowed}=await catalogue(end);
    const pending:number[]=[];
    const records:RunCheck[]=[];
    for(const id of new Set<number>(ids)){
      if(!allowed.includes(id))return fail("Unknown format.");
      const prior=await loadRecord<RunCheck>("board/"+end+"/"+id);
      if(prior)records.push(prior);else pending.push(id);
    }
    if(pending.length){
      const seeds=await loadRecord<ModelPack["seeds"]>("seeds/"+end);
      const checked=await propose(pending,end,seeds,async(id,slots,name)=>{
        const saved=await saveRoster(new Request(new URL("/api/rosters",req.url),{method:"POST",body:JSON.stringify({tournamentId:id,name,slots,requireReady:true})}));
        const report=await saved.json();
        if(!saved.ok||!report.validation?.ready)throw Error("Rejected board");
        return report.rosterId;
      });
      for(const r of checked){
        if(r.status!=="Review")await freeze("board/"+end+"/"+r.id,r);
        records.push(r);
      }
    }
    return Response.json({records});
  }
  if(b.action==="refresh")return Response.json({week:(await forecastFor(end))?.end??null});
  return fail("Unknown request.");
}
async function catalogue(end:string){
  const ids=await loadRecord<number[]>("catalog/"+end);
  if(ids)return {ids};
  const list=await selectRows<{id:number}>(sql`select distinct t.id from tournaments t join rosters r on r.tournament_id=t.id
    where not t.retired and not t.is_draft and r.name ilike 'claude pick%'`);
  return {ids:list.map(x=>x.id)};
}
