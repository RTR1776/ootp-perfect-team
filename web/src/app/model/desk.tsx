"use client";

import Link from "next/link";
import {useMemo,useState} from "react";
import {useRouter} from "next/navigation";
import {isMyOrg} from "@/lib/my-team";
import {rankField,type ModelPack,type Projection,type RunCheck} from "@/lib/week-metrics";

type Props={
 end:string; week:null|{end:string;source?:string;hits:number;arms:number;lhp:number};
 catalog:number[];records:RunCheck[];
 audit:{end:string;lines:{role:string;count:number;error:number|null}[]}[];
 archive:Pick<ModelPack,"rows"|"excluded">|null;
 fields:{tag:string;data:Projection[]}[];
};
const pct=(n:number)=>(n*100).toFixed(1)+"%";
const fmt=(n?:number)=>n==null?"—":n.toFixed(1);
const input="rounded-md border bg-background px-3 py-2 text-sm";
const card="rounded-xl border bg-card p-4 sm:p-5 space-y-3";
const table="w-full text-right text-sm tabular-nums [&_th]:font-medium [&_th]:text-muted-foreground [&_td]:py-2 [&_th]:py-2 [&_tr]:border-b [&_td]:pr-3 [&_th]:pr-3 [&_td:first-child]:text-left [&_th:first-child]:text-left";
const primary="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";
async function send(body:unknown){
 const res=await fetch("/api/model",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data) throw Error(data?.error??"Request failed ("+res.status+"). Retry unfinished formats.");
 return data;
}

export function ModelDesk({end,week,catalog,records,audit,archive,fields}:Props){
 const router=useRouter();
 const [message,say]=useState(""),[busy,setBusy]=useState(false);
 const [checks,setChecks]=useState(records);
 const [file,setFile]=useState<File|null>(null),[action,setAction]=useState(archive?"field":"opening");
 const [source,changeSource]=useState("archive"),[event,setEvent]=useState(""),[q,setQ]=useState("");
 const [sort,setSort]=useState("rank"),[limit,more]=useState(40);
 const rows=useMemo(()=>source==="archive"?archive?.rows:fields.find(f=>f.tag===source)?.data,[archive,source,fields]);
 const ranked=useMemo(()=>rankField(rows??[]),[rows]);
 const labels=[...new Set(ranked.map(r=>r.label))];
 const field=ranked.filter(r=>(!event||r.label===event)&&r.club.toLowerCase().includes(q.trim().toLowerCase()));
 const results=field.filter(r=>r.w!=null);
 const kc=field.filter(r=>isMyOrg(r.club)), expected=kc.reduce((s,r)=>s+r.prob,0);
 const brier=results.length?results.reduce((s,r)=>s+(Number(r.w!>=5)-r.prob)**2,0)/results.length:null;
 const win=(r:Projection)=>(r.w??0)/Math.max(1,(r.w??0)+(r.l??0));
 field.sort((a,b)=>sort==="win"?win(b)-win(a):sort==="gap"?((b.rs??0)-(b.ra??0))-((a.rs??0)-(a.ra??0)):sort==="team"?a.club.localeCompare(b.club):a.rank-b.rank);
 const todo=catalog.filter(id=>!checks.some(r=>r.id===id&&r.status!=="Review"));
 async function upload(){
   if(!file)return;
   setBusy(true);say("Checking the file…");
   try{
     await send({action,payload:JSON.parse(await file.text())});
     say("Saved. Reloading results…");router.refresh();setFile(null);
     if(action==="opening")setAction("field");
   }catch(e){say(e instanceof Error?e.message:"Upload failed");}finally{setBusy(false);}
 }
 async function rebuild(){
   setBusy(true);
   const all=new Map(checks.map(c=>[c.id,c]));
   try{
     for(let i=0;i<todo.length;i+=4){
       say("Checking formats "+(i+1)+"–"+Math.min(i+4,todo.length)+" of "+todo.length);
       const batch=todo.slice(i,i+4);
       const run=async(ids:number[])=>{
         const d=await send({action:"search",ids});
         for(const record of d.records as RunCheck[])all.set(record.id,record);
         setChecks([...all.values()]);
       };
       try{await run(batch);}catch{for(const id of batch)await run([id]);}
     }
     say("Search complete. Saved verified improvements and legal replacements for invalid boards.");
   }catch(e){say(e instanceof Error?e.message:"Search interrupted.");}finally{setBusy(false);router.refresh();}
 }
 const improved=checks.filter(c=>c.status==="Improved"||c.status==="Rebuilt").length;
 const review=checks.filter(c=>c.status==="Review").length;
 return <div className="min-w-0 space-y-5">
   <section className={card}>
     <div className="flex flex-wrap items-center justify-between gap-3">
       <div><div className="text-xs font-semibold tracking-wider text-muted-foreground">WEEK ENDING {end}</div>
       <h2 className="text-xl font-semibold">{week?"PEL weekly model active":"PEL base model active"}</h2></div>
       <Link href="/league-card" className="text-sm font-medium text-primary">Open league lineup →</Link>
     </div>
     {week?<><p className="text-sm">{week.source} · 2010 environment · {pct(week.lhp)} LHP</p>
       <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[[week.hits,"Batting splits"],[week.arms,"Pitching roles"],[checks.length+" / "+catalog.length,"Formats checked"],[improved,"New recommendations"]].map(([n,title])=><div className="rounded-lg bg-muted p-3" key={title}><div className="text-xl font-semibold tabular-nums">{n}</div><div className="text-xs text-muted-foreground">{title}</div></div>)}</div></>:<p className="text-sm">No current snapshot. The league model uses its base estimates until a complete PEL week or a new forecast arrives.</p>}
     {audit.map(a=><div key={a.end} className="text-sm"><b>{a.end} · Mean absolute error</b>
       <p className="text-muted-foreground">{a.lines.some(x=>x.count)?a.lines.map(l=>l.role+" "+(l.error==null?"pending":l.error.toFixed(3)+" ("+l.count+")")).join(" · "):"Awaiting qualifying PEL results."}</p></div>)}
     <details className="text-sm text-muted-foreground"><summary>How weekly results work</summary><p className="mt-2">Matched base cards only. Batting uses runs per 700 opportunities by split, minimum 600. Pitching uses runs saved per nine against the selection estimate, minimum 150 starter innings or 60 relief innings. The next week updates matched estimates when all three PEL files are available. New faces use base ratings.</p></details>
   </section>
   <section className={card}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Tournament recommendations</h2>
    <button className={primary} disabled={busy||!todo.length} onClick={rebuild}>{busy?"Working…":todo.length?"Optimize "+todo.length+" formats":"All formats checked"}</button></div>
    <p className="text-sm text-muted-foreground">Searches from saved recommendations with the current collection. Keeps prior saves. Compare scores within each format. The first subsequent result matched by slot and title appears after import.</p>
    <div role="status" className="text-sm font-medium">{message}</div>
    {!!checks.length&&<details open={review>0}><summary className="text-sm">{improved} new · {checks.length-improved-review} kept · {review} to review</summary>
    <div className="max-h-80 overflow-auto"><table className={table}><thead><tr><th>Format</th><th>Before</th><th>Saved</th><th>Status</th><th>Finish</th></tr></thead>
    <tbody>{checks.slice().sort((a,b)=>a.status.localeCompare(b.status)).map(c=><tr key={c.id}><td><Link className="text-primary" href={"/build?t="+c.id}>{c.name}</Link>{c.status==="Review"&&<div className="text-xs">{c.detail}</div>}</td><td>{fmt(c.before)}</td><td>{fmt(c.score)}</td><td>{c.status}</td><td>{c.finish?c.finish+"/"+c.fieldSize:"—"}</td></tr>)}</tbody></table></div></details>}
   </section>
   <section className={card}>
    <h2 className="text-lg font-semibold">Team projections and results</h2>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Field" className={input} value={source} onChange={e=>{changeSource(e.target.value);setEvent("");more(40);}}><option value="archive">PTCS 9 replay</option>{fields.map(f=><option key={f.tag} value={f.tag}>{f.tag}</option>)}</select>
      <select className={input} aria-label="Bracket" value={event} onChange={e=>{setEvent(e.target.value);more(40);}}><option value="">All brackets</option>{labels.map(l=><option key={l}>{l}</option>)}</select>
      <input className={input+" min-w-0"} type="search" placeholder="Find a team" aria-label="Team name" value={q} onChange={e=>{setQ(e.target.value);more(40);}}/>
      <button className={input} onClick={()=>setQ(q?"":"Kansas City Torrent")}>{q?"Clear search":"KC only"}</button>
      <select className={input} aria-label="Sort results" value={sort} onChange={e=>setSort(e.target.value)}><option value="rank">Model rank</option><option value="win">Win percentage</option><option value="gap">Run difference</option><option value="team">Club name</option></select>
    </div>
    {ranked.length>0?<><p className="text-sm font-medium">{field.length} teams {brier!=null&&" · Brier "+brier.toFixed(4)+" (50/50 = 0.2500)"} {kc.length>0&&" · KC expected "+expected.toFixed(2)+" R1 wins"+(results.length?" · Actual "+kc.filter(r=>r.w!>=5).length:"")}</p>
    <div className="overflow-auto max-h-[32rem]"><table className={table}><thead className="sticky top-0 bg-card"><tr><th>Team</th><th>Bracket</th><th>Rank</th><th>Score</th><th>Win R1</th><th>W–L</th><th>Runs ±</th><th>Series won</th></tr></thead>
    <tbody>{field.slice(0,limit).map(r=><tr className={isMyOrg(r.club)?"bg-primary/10":""} key={JSON.stringify([r.label,r.club])}><td className="min-w-48">{r.club}</td><td>{r.label}</td><td>{r.rank}/{r.size}</td><td>{r.model_score.toFixed(2)}</td><td>{pct(r.prob)}</td><td>{r.w!=null?r.w+"–"+r.l:"—"}</td><td>{r.rs!=null?r.rs-r.ra!:"—"}</td><td>{r.w!=null?Math.floor(r.w/5):"—"}</td></tr>)}</tbody></table></div>
    {field.length>limit&&<button className={input} onClick={()=>more(field.length)}>Show all {field.length}</button>}</>:<p className="text-sm">Import a scored field to compare its teams.</p>}
    <p className="text-xs text-muted-foreground">Best-of-nine first-round probabilities use the PTCS 7 rank curve, reduced after reviewing PTCS 9. Scores in the replay include actual playing time. Only fields frozen before results are prospective. Lower Brier scores are better.</p>
    {source==="archive"&&archive&&<details><summary className="text-sm">{archive.excluded.length} unranked teams · excluded from calibration</summary>
    {archive.excluded.map(([l,n,w,loss],i)=><p key={i} className="text-sm">{l} · {n} · {w}–{loss}</p>)}</details>}
   </section>
   <section className={card}>
    <h2 className="font-semibold">Record a forecast or result</h2>
    <p className="text-sm">Load a private JSON file. Existing records stay frozen.</p>
    <div className="flex flex-wrap gap-2"><select aria-label="Import type" className={input} value={action} onChange={e=>setAction(e.target.value)}><option value="opening">Weekly package</option><option value="field">Freeze best-of-nine field</option><option value="finish">Record final results</option></select>
    <input aria-label="Select model file" type="file" accept=".json" className={input+" max-w-full"} onChange={e=>setFile(e.target.files?.[0]??null)}/>
    <button className={primary} disabled={busy||!file} onClick={upload}>Import file</button></div>
    <details className="text-sm text-muted-foreground"><summary>Field file columns</summary>Include an event name and rows with label, club and model_score for every team. To grade it, use the same event, label and club values with w, l, rs and ra. The original score stays fixed.</details>
   </section>
 </div>;
}
