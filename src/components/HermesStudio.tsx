import {useEffect,useMemo,useState} from "react";
import {approveShot,buildOfficeFloor,canRender,createStoryboard,HERMES_STUDIO_STORAGE_KEY,parseStoryboard,serializeStoryboard,shotPrompt,type FloorAgent,type Storyboard} from "../../shared/hermes-studio.ts";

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
 </section>;
}
