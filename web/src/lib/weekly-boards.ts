import { eq,desc } from "drizzle-orm";
import { db } from "@/db/client";
import { rosters, rosterSlots } from "@/db/schema";
import { fitWorld, legalIn, scoreFitEvent, fitRules } from "@/lib/card-fit-load";
import { isBlocked } from "@/lib/blocked-cards";
import { bothRoles,cardIdOf,formIdForSlot,playersOn } from "@/lib/two-way";
import { rosterObjective,staffStaminaRuns,RP_WEIGHT_DEFAULT } from "@/lib/roster-objective";
import { BENCH_TIDY,optimizeRoster } from "@/lib/roster-optimize";
import { solveRoster } from "@/lib/roster-exact";
import { highs } from "@/lib/highs-load";
import { starterStaminaFloor,orderStaff } from "@/lib/roster-audit";
import { HIT_POS, type FillCard } from "@/lib/roster-fill";
import { rosterSize, type RosterSlot,validateRoster } from "@/lib/roster-rules";
import { parsePosFloor } from "@/lib/pos-floor";
import { claudePickFloors } from "@/lib/event-roster-args";
import type { ModelPack,RunCheck } from "./week-metrics";

export async function propose(ids:number[],end:string,seeds:ModelPack["seeds"],save:(id:number,slots:RosterSlot[],name:string)=>Promise<number>){
  const world=await fitWorld(ids);
  const results:RunCheck[]=[];
  for(const t of world.current){
    const state:RunCheck={id:t.id,name:t.name,status:"Review",at:new Date().toISOString()};
    results.push(state);
    try {
      if(t.retired||t.isDraft){state.detail="Retired or draft";continue;}
      const {rules,envYear}=fitRules(t);
      const [saved]=await db.select().from(rosters).where(eq(rosters.tournamentId,t.id)).orderBy(desc(rosters.updatedAt),desc(rosters.id)).then(list=>list.filter(r=>/^claude pick/i.test(r.name)));
      const slots=saved ? await db.select().from(rosterSlots).where(eq(rosterSlots.rosterId,saved.id)) : [];
      if(saved){
        world.newest.set(t.id,saved);
        world.slotRows=world.slotRows.filter(s=>s.rosterId!==saved.id).concat(slots);
      }
      const {mine,ctx,forms}=scoreFitEvent(world,t,legalIn(world,t));
      const pool:FillCard[]=[];
      const runsR=new Map<number,number>(),runsL=new Map<number,number>();
      for(const f of mine){
        const c=world.byId.get(f.cardId)!;
        const ratings=(f.variant?world.variantRatings.get(f.cardId):c.ratings)??{};
        const item={cardId:f.id,name:c.name,player:c.brefId,ratings,variant:f.variant,val:f.val,isPitcher:f.isPitcher,role:f.role,
          year:c.year,cardType:c.cardType,le:c.cardSubType==="LE",baseOwned:world.owned.base.has(f.cardId),variantOwned:world.owned.variant.has(f.cardId)};
        pool.push(item);
        const pen=f.role==="RP"?staffStaminaRuns(item):0;
        runsR.set(f.id,f.runsR+pen);runsL.set(f.id,f.runsL+pen);
      }
      const byId=new Map(pool.map(c=>[c.cardId,c]));
      const incumbent:Record<string,number>={};
      for(const s of slots){
        const sign=s.useVariant?-1:1;
        const k=s.versusHand==="R"||s.versusHand==="L"?s.versusHand+":"+s.slot:s.slot;
        incumbent[k]=sign*formIdForSlot(s.cardId,s.slot,id=>forms.get(sign*id));
      }
      const checks=(s:Record<string,number>)=>{
        const serial=Object.entries(s).map(([k,id])=>({cardId:cardIdOf(id),useVariant:id<0,slot:k.includes(":")?k.slice(2):k,versusHand:k.includes(":")?k[0]:"both",lineupOrder:null}));
        const cards=[...new Map(Object.values(s).map(id=>{
          const v=byId.get(id)!;const cardId=cardIdOf(id);
          return [cardId,{...v,cardId,isPitcher:world.byId.get(cardId)?.isPitcher??false,role:world.byId.get(cardId)?.pitcherRole??null}];
        })).values()];
        return {serial,valid:validateRoster(serial,cards,rules)};
      };
      const alternate:Record<string,number>={};
      for(const [key,id] of Object.entries(seeds?.[t.id]??{})){
        const sign=Math.sign(id);
        alternate[key]=sign*formIdForSlot(Math.abs(id),key,n=>forms.get(sign*n));
      }
      const size=rosterSize(rules)??26;
      const lineupPos=rules.dh?[...HIT_POS,"DH"]:[...HIT_POS];
      const eligible=(s:Record<string,number>)=>playersOn(s)===size &&
        Object.values(s).every(id=>byId.has(id)) &&
        lineupPos.every(p=>s["R:"+p]&&s["L:"+p]) && checks(s).valid.ready;
      const original=eligible(incumbent);
      const board=original?incumbent:alternate;
      if(!original&&!eligible(board)){state.detail="No legal starting roster in the current collection";continue;}
      const keys=Object.keys(board);
      const keysFor=(p:RegExp)=>keys.filter(k=>p.test(k)).sort((a,b)=>a.localeCompare(b,"en",{numeric:true}));
      const shape={lineupPos:rules.dh?[...HIT_POS,"DH"]:[...HIT_POS],spKeys:keysFor(/^SP/),rpKeys:keysFor(/^(CL|RP)/),benchKeys:keysFor(/^BN/),
        bats:new Set(Object.values(board).filter(id=>!byId.get(id)?.isPitcher)).size};
      const obj=rosterObjective(pool,{challengerV4:ctx.challengerV4,format:ctx.format,shape,runsR,runsL,eraYear:ctx.eraYear,lhpShare:ctx.lhp,gloveScale:ctx.glove,framingWeight:ctx.frm,staminaTerm:true,
        spWeight:(ctx.spWeight??1)*(ctx.pitSp??1),rpWeight:(ctx.rpWeight??RP_WEIGHT_DEFAULT)*(ctx.pitRp??1),fieldSp:ctx.fieldSp,fieldRp:ctx.fieldRp});
      const before=obj.objective(board);
      state.rosterId=saved?.id;
      if(original){state.before=before;state.score=before;}
      const sameShape=keys.length===Object.keys(alternate).length&&keys.every(k=>alternate[k]);
      const start=original&&sameShape&&eligible(alternate)&&obj.objective(alternate)>before?alternate:board;
const posFloor=parsePosFloor(claudePickFloors(t.id))!;
      const need={minDefShare:.6,posFloor,minCatchers:2,minShortstops:2,minLongMen:2,backups:true};
      // The exact search (roster-exact.ts) from the pool itself; the climb from the saved board only when it has no answer.
      const both=bothRoles(start);
      // A card L.J. blocked (lib/blocked-cards.ts) is never picked; the climb may only drop one its start already carries.
      const allowed=(c:FillCard)=>!isBlocked(c.cardId), carried=new Set(Object.values(start));
      const exact=both.length>1?null:solveRoster(await highs(),pool.filter(allowed),rules,shape,obj,{...need,dual:both[0],starterStamina:starterStaminaFloor(envYear),timeLimit:Math.max(6,45/ids.length)});
      const improved=optimizeRoster(exact?.slots??start,pool.filter(c=>allowed(c)||carried.has(c.cardId)),rules,shape,{objective:obj.objective,slotValue:obj.slotValue,...need,
        ...(exact?{maxPasses:0,benchTidy:BENCH_TIDY}:{maxPasses:12,candidateLimit:15}),pairMoves:{aTop:4,bCheapest:4,rank:obj.rank}});
      const ordered=orderStaff(improved.slots,id=>runsR.get(id)??0,id=>(runsR.get(id)??0)-staffStaminaRuns(byId.get(id)));
      const score=obj.objective(ordered);
      const candidate=checks(ordered);
      const good=improved.legal && candidate.valid.ready && playersOn(ordered)===size && !improved.missingBackups.length &&
        shape.spKeys.every(k=>(byId.get(ordered[k])?.ratings.Stamina??0)>=starterStaminaFloor(envYear));
      if(good&&Number.isFinite(score)&&(!original||score>before+.05)){
        const name="Claude pick "+end+" weekly";
        state.rosterId=await save(t.id,candidate.serial,name);
        state.status=original?"Improved":"Rebuilt";state.score=score;
      }else if(!original){state.detail="Check the proposed staff or backups in Build";}
      else{state.status="Kept";state.detail=good?"No higher score":"No stronger verified replacement";}
    } catch(e){console.error("Board check",t.id,e instanceof Error?e.name:"error");state.detail="Could not complete search";}
  }
  return results;
}
