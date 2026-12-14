import { sql, and, eq, lt, desc, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { leagueSnapshots,leagueStints } from "@/db/schema";
import { chicagoDay } from "@/lib/format";
import { measured,sunday,updateWeek,type WeekData,type Played } from "./week-metrics";

let ready: Promise<void>|undefined;
export async function setup(){
  if(!ready) ready=(async()=>{
    await db.execute(sql`CREATE TABLE IF NOT EXISTS model_records (
      tag text primary key, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
  })().catch(e=>{ready=undefined;throw e;});
  return ready;
}
export async function selectRows<T>(query:ReturnType<typeof sql>):Promise<T[]>{
  const r=await db.execute(query);
  return (Array.isArray(r)?r:r.rows) as T[];
}
export async function loadRecord<T>(tag:string){
  await setup();
  return (await selectRows<{data:T}>(sql`select data from model_records where tag=${tag}`))[0]?.data;
}
export async function freeze(tag:string,data:unknown){
  await setup();
  const rows=await selectRows<{tag:string}>(sql`insert into model_records(tag,data) values(${tag},${JSON.stringify(data)}::jsonb)
    on conflict(tag) do nothing returning tag`);
  return rows.length>0;
}
export const currentEnd=()=>sunday(chicagoDay(new Date())!);
export async function resultsFor(week:WeekData){
  const snapshots=await db.select().from(leagueSnapshots).where(and(eq(leagueSnapshots.league,"PEL"),eq(leagueSnapshots.envYear,2010),
    lt(leagueSnapshots.capturedOn,new Date(Date.parse(week.end)+86400000).toISOString().slice(0,10))))
    .orderBy(desc(leagueSnapshots.capturedOn),desc(leagueSnapshots.id)).limit(30);
  const ids=new Map<string,number>();
  for(const s of snapshots){
    if(sunday(s.capturedOn)===week.end && s.teams>=8 && s.rows>100 && !ids.has(s.split))ids.set(s.split,s.id);
  }
  const out:Played[]=[];
  if(ids.size){
    const stints=await db.select({snapshot:leagueStints.snapshotId,org:leagueStints.org,cid:leagueStints.cid,pos:leagueStints.pos,
      stats:leagueStints.stats,ip:leagueStints.ip,pa:leagueStints.pa,isVariant:leagueStints.isVariant})
      .from(leagueStints).where(and(inArray(leagueStints.snapshotId,[...ids.values()]),eq(leagueStints.isFreeAgent,false)));
    for(const split of ["all","vR","vL"]){
      const lines=stints.filter(r=>r.snapshot===ids.get(split));
      if(lines.filter(r=>r.ip>0).length>=30 && lines.filter(r=>r.pa>0).length>=30)
        out.push(...measured(week,lines,split));
    }
  }
  return out;
}
export async function forecastFor(end:string){
  const existing=await loadRecord<WeekData>("pel/"+end);
  if(existing)return existing;
  // The first league or dashboard request in a fresh week uses only completed weeks.
  const [row]=await selectRows<{data:WeekData}>(sql`select data from model_records where tag like 'pel/%'
    and tag < ${'pel/'+end} order by tag desc limit 1`);
  if(!row)return;
  const prev=row.data;
  const actual=await resultsFor(prev);
  if(!["SP","RP","vR","vL"].every(role=>actual.some(a=>a.key.split("|")[1]===role)))return;
  if(Date.parse(end)-Date.parse(prev.end)!==7*86400000)return;
  const next=updateWeek(prev,end,actual,"Updated from PEL through "+prev.end);
  if(await freeze("pel/"+end,next))return next;
  return loadRecord<WeekData>("pel/"+end);
}
