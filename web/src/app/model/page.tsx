import {sql} from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { currentEnd,forecastFor,loadRecord,resultsFor,selectRows,setup } from "@/lib/week-store";
import type { ModelPack, Projection, RunCheck, WeekData } from "@/lib/week-metrics";
import { ModelDesk } from "./desk";

export const dynamic="force-dynamic";
export const maxDuration=60;

export default async function ModelPage(){
  const end=currentEnd();
  await setup();
  const [week,archive,ids,checked,history,fields]=await Promise.all([
    forecastFor(end),loadRecord<Pick<ModelPack,"rows"|"excluded">>("replay/ptcs9"),
    loadRecord<number[]>("catalog/"+end),
    selectRows<{data:RunCheck;finish:number|null;points:number|null;field_size:number|null}>(sql`
     select r.data,g.finish,g.points,g.field_size from model_records r
     join tournaments t on t.id::text=(r.data->>'id')
     left join lateral (select finish,points,field_size from my_results m where m.source='tournaments'
       and m.start_at>r.created_at and m.start_at<(${end}::date+1)::timestamp at time zone 'America/Chicago'
       and left(m.event_id,3)=t.slot::text and lower(trim(m.name))=lower(trim(t.name)) order by start_at limit 1) g on true
     where r.tag like ${"board/"+end+"/%"} order by r.created_at`),
    selectRows<{tag:string;created:string}>(sql`select tag,created_at::text as created from model_records where tag like 'pel/%' order by tag desc limit 2`),
    selectRows<{tag:string;data:Projection[]}>(sql`select tag,data from model_records where tag like 'field/%' or tag like 'finish/%' order by created_at desc limit 20`)
  ]);
  const catalog=ids??(await selectRows<{id:number}>(sql`select distinct t.id from tournaments t join rosters r on r.tournament_id=t.id where not t.retired and not t.is_draft and r.name ilike 'claude pick%'`)).map(r=>r.id);
  const previous=history.find(v=>v.tag!=="pel/"+end);
  const last=previous?await loadRecord<WeekData>(previous.tag):undefined;
  const audit=await Promise.all([week,last].filter((w):w is WeekData=>!!w).map(async w=>{
    const actual=await resultsFor(w);
    return {end:w.end,lines:["vR","vL","SP","RP"].map(role=>{
      const data=actual.filter(a=>a.key.split("|")[1]===role&&a.n>=(role==="SP"?150:role==="RP"?60:600));
      const n=data.reduce((s,a)=>s+a.n,0);
      return {role,count:data.length,error:n?data.reduce((s,a)=>s+a.n*Math.abs(a.observed-a.forecast),0)/n:null};
    })};
  }));
  const records=checked.map(r=>({...r.data,finish:r.finish??undefined,points:r.points??undefined,fieldSize:r.field_size??undefined}));
  return <div className="space-y-5">
    <PageHeader eyebrow="Performance" title="Model results" description="Compare the forecasts saved before play with the results that came in."/>
    <SectionTabs section="ptcs"/>
    <ModelDesk end={end} week={week?{end:week.end,source:week.source,hits:Object.keys(week.hits).length,arms:Object.keys(week.arms).length,lhp:week.lhp}:null}
      catalog={catalog} records={records} audit={audit} archive={archive??null} fields={fields}/>
  </div>;
}
