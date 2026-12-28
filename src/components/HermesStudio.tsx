import {useEffect,useMemo,useState} from "react";
import {approveShot,buildOfficeFloor,canRender,createStoryboard,HERMES_STUDIO_STORAGE_KEY,parseStoryboard,serializeStoryboard,shotPrompt,type FloorAgent,type Storyboard} from "../../shared/hermes-studio.ts";
import {AGENTOS_SYSTEMS,bottleneck,buildCompanyFromPrompt,dashboardSummary,missionControlNext,queueOutreach,scoreLead,taskScore,whatsappVoicePlan} from "../../shared/agentos-systems.ts";

const DEMO_AGENTS:FloorAgent[]=[
 {id:"ceo",name:"CEO",role:"Operator",state:"working",task:"Priorities"},
 {id:"mkt",name:"Marketing",role:"Video",state:"waiting-approval",task:"Storyboard approval"},
 {id:"sales",name:"Sales",role:"Outreach",state:"idle"},
];
function demoBoard():Storyboard{
 return createStoryboard("SanRemes UGC","Beautiful presenter, striped sweater, earphones","Plain bright background",
  ["Hook","Pain","Demo","Proof","Offer","CTA"].map((t,i)=>({id:`s${i+1}`,title:t,camera:i===0?"handheld-ugc":"push-in",action:"Speaks to camera",dialogue:i===5?'Comment "AUDIT"':undefined,durationSec:8})));
}
export function HermesStudio(){
 const [board,setBoard]=useState<Storyboard>(()=>{try{return parseStoryboard(localStorage.getItem(HERMES_STUDIO_STORAGE_KEY))??demoBoard();}catch{return demoBoard();}});
 useEffect(()=>{try{localStorage.setItem(HERMES_STUDIO_STORAGE_KEY,serializeStoryboard(board));}catch{}},[board]);
 const floor=useMemo(()=>buildOfficeFloor(DEMO_AGENTS),[]);
 const gate=canRender(board);
 return <section aria-label="Hermes Studio" style={{padding:16,display:"grid",gap:16}}>
  <h2>Agent Office Floor</h2>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
   {floor.map(z=><div key={z.id} style={{border:"1px solid var(--border,#ccc)",borderRadius:12,padding:12}}><strong>{z.label}</strong>
    {z.agents.map(a=><p key={a.id}>{a.name} · {a.role}{a.task?` — ${a.task}`:""}</p>)}{!z.agents.length&&<p>Empty</p>}</div>)}
  </div>
  <h2>Storyboard — approve before render</h2>
  <p>{gate.reason} <button onClick={()=>setBoard(demoBoard())}>Reset storyboard</button></p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:12}}>
   {board.shots.map(s=><div key={s.id} style={{border:"1px solid var(--border,#ccc)",borderRadius:12,padding:12}}>
    <strong>{s.title}</strong><p>Camera: {s.camera} · {s.durationSec}s</p><pre style={{whiteSpace:"pre-wrap",fontSize:11}}>{shotPrompt(board,s)}</pre>
    <button disabled={s.approved} onClick={()=>setBoard(approveShot(board,s.id))}>{s.approved?"Approved ✓":"Approve shot"}</button></div>)}
  </div>
  <p>3D viewer, rigging preview and Blender edit hooks are approval-gated; local/free providers first, paid only with your key + approval.</p>
  <AgentOsSection/>
 </section>;
}

function AgentOsSection(){
 const company=useMemo(()=>buildCompanyFromPrompt("SanRemes AI Solutions — AI employees for clinics and real estate"),[]);
 const wa=useMemo(()=>whatsappVoicePlan({businessName:"SanRemes AI Solutions",ownerPhoneHint:"your business number",optInConfirmed:false,handoffKeywords:["price","human"]}),[]);
 const demoLead={id:"demo",name:"Demo clinic",stage:"contacted" as const,optedIn:true,signals:{fit:true,urgency:true},lastTouchDay:0};
 const leadScore=scoreLead(demoLead);
 const queued=queueOutreach(demoLead,"Demo draft — not sent",new Set());
 const stuck=bottleneck([{id:"h1",from:"Sales",to:"CEO",task:"Quote approval",waitingMinutes:95},{id:"h2",from:"Marketing",to:"CEO",task:"Storyboard",waitingMinutes:20}]);
 const dash=dashboardSummary(DEMO_AGENTS.map((a,i)=>({id:a.id,name:a.name,state:a.state,tasksDone:i+2,tasksOpen:1})));
 const next=missionControlNext([{id:"t1",title:"Approve outreach drafts",score:taskScore({impact:5,effortHours:1,dueInDays:0,blocked:false}).score,blocked:false}]);
 return <div style={{display:"grid",gap:12}}>
  <h2>AgentOS systems — plans &amp; approval gates</h2>
  <p>Demo data only. Nothing here sends, posts, pays, calls or records: every external step is a draft waiting for founder approval. WhatsApp is opt-in only; the mic needs explicit permission with a stop control.</p>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
   {AGENTOS_SYSTEMS.map(s=><div key={s.id} style={{border:"1px solid var(--border,#ccc)",borderRadius:12,padding:12}}>
    <strong>{s.title}</strong><p>{s.summary}</p><p><em>Gate:</em> {s.gate}</p></div>)}
  </div>
  <div style={{border:"1px solid var(--border,#ccc)",borderRadius:12,padding:12}}>
   <strong>{company.name}</strong> — {company.offer}
   <p>Roles: {company.roles.map(r=>r.title).join(" · ")}</p>
   <p>WhatsApp voice: {wa.gate.reason}</p>
   <p>Demo lead score {leadScore.score} ({leadScore.band}); outreach {queued.status} — {queued.reason}</p>
   <p>Bottleneck: {stuck?`${stuck.task} (${stuck.from} → ${stuck.to}, waiting ${stuck.waitingMinutes}m)`:"none"}</p>
   <p>Dashboard: {dash.total} agents, {dash.tasksDone} done, {dash.tasksOpen} open; needs founder: {dash.needsFounder.join(", ")||"nobody"}</p>
   <p>Mission control next: {next.next} — {next.reason}</p>
  </div>
 </div>;
}
