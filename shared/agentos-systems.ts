// AgentOS systems: original SanRemes logic for agent-company, sales, film,
// OS/AI views, dashboard and voice-assistant planning. Pure logic, no I/O.
// Security invariant: nothing here sends, posts, pays, calls or records.
// Every external action is returned as a draft/plan with approvalRequired.
import {createStoryboard,type Storyboard} from "./hermes-studio.ts";

export interface Gate{ok:boolean;reason:string;approvalRequired:boolean}
const gate=(ok:boolean,reason:string):Gate=>({ok,reason,approvalRequired:true});

/* ---------- Catalog (for the studio UI) ---------- */
export interface AgentOsSystem{id:string;title:string;summary:string;gate:string}
export const AGENTOS_SYSTEMS:AgentOsSystem[]=[
 {id:"whatsapp-voice",title:"WhatsApp voice setup",summary:"QR pairing plan, opt-in check, test-call script, human handoff rules.",gate:"Opt-in only; founder approves before any message or call."},
 {id:"agent-company",title:"Agent company builder",summary:"Six company roles generated from one prompt, each with owned outputs.",gate:"Draft org chart; founder approves roles before they act."},
 {id:"sales-pipeline",title:"Sales pipeline",summary:"Lead stages, scoring, day 3/7/14 follow-up cadence, suppression list.",gate:"Every outreach draft waits in the approval queue."},
 {id:"sales-repos",title:"Sales repo registry",summary:"Integration candidates scored on licence, security and maintenance.",gate:"Unknown code is never imported; evaluation gate first."},
 {id:"film-shot-pack",title:"Film shot packs",summary:"Reusable shot-pack templates on top of the 6-shot storyboard.",gate:"All shots approved before any render."},
 {id:"os-views",title:"Agent OS views",summary:"Bot island, crew deck, handoff map, round table, studio stations, floor bottleneck, draft deck, inbox, task score, focus zoom.",gate:"Writer drafts, reviewer checks, owner approves external steps."},
 {id:"ai-views",title:"AI views",summary:"Provenance Q&A, search branches, memory constellations, sky library, watchlist, broadcast gate, workflow conveyor, mission control.",gate:"Answers cite sources; broadcast needs review approval."},
 {id:"agent-dashboard",title:"Agent OS dashboard",summary:"One aggregation over all agents plus never-cut-off model fallback routing.",gate:"Fallback never switches to a paid model silently."},
 {id:"voice-echo",title:"Voice assistant",summary:"Permission-first listening state machine and morning brief builder.",gate:"Mic only after explicit permission; visible stop control."},
];

/* ---------- 1. WhatsApp voice setup plan ---------- */
export interface WhatsAppVoiceConfig{businessName:string;ownerPhoneHint:string;optInConfirmed:boolean;handoffKeywords:string[]}
export interface WhatsAppVoicePlan{steps:string[];testCallScript:string[];handoffRules:string[];gate:Gate}
export function whatsappVoicePlan(cfg:WhatsAppVoiceConfig):WhatsAppVoicePlan{
 const steps=[
  "Open WhatsApp on the business phone > Linked devices > Link a device.",
  "Scan the pairing QR shown by the connector (QR expires; regenerate, never share a screenshot).",
  `Confirm the linked number matches ${cfg.ownerPhoneHint} before enabling replies.`,
  "Send yourself a test message and a test voice note; check transcription and draft reply.",
  "Enable only for contacts with recorded opt-in; everyone else gets no automated reply.",
 ];
 const testCallScript=[
  `Greeting: "Hello, this is ${cfg.businessName}. This call is assisted by AI; say 'human' anytime."`,
  "Ask one qualifying question, then stop and wait.",
  "Summarise what was heard and confirm before booking anything.",
  "Close with the next step and how to opt out (reply STOP).",
 ];
 const handoffRules=[
  `Hand to a human immediately on: ${[...cfg.handoffKeywords,"human","stop","complaint","refund"].join(", ")}.`,
  "Hand to a human on low transcription confidence, payment, OTP or password topics.",
  "Never collect payment, OTP or passwords on the call.",
 ];
 return {steps,testCallScript,handoffRules,
  gate:cfg.optInConfirmed?gate(true,"Opt-in confirmed; founder still approves first live message/call")
   :gate(false,"Blocked: no recorded opt-in — WhatsApp automation is opt-in only")};
}
export function whatsappContactGate(contact:{optedIn:boolean;optedOut:boolean}):Gate{
 if(contact.optedOut)return gate(false,"Contact opted out (STOP) — suppressed permanently");
 if(!contact.optedIn)return gate(false,"No opt-in on record — do not message");
 return gate(true,"Opted in; draft still needs founder approval before sending");
}
export function needsHumanHandoff(text:string,keywords:string[]):boolean{
 const t=text.toLowerCase();
 return [...keywords,"human","stop","complaint","refund","otp","password","payment"].some(k=>t.includes(k.toLowerCase()));
}

/* ---------- 2. Agent company: 6 roles + one-prompt builder ---------- */
export type CompanyRoleId="ceo"|"sales"|"marketing"|"delivery"|"finance"|"support";
export interface CompanyRole{id:CompanyRoleId;title:string;owns:string[];firstTask:string;approvalFor:string[]}
export const COMPANY_ROLES:CompanyRole[]=[
 {id:"ceo",title:"CEO / Operator",owns:["priorities","weekly plan","decision log"],firstTask:"Write today's top 3 priorities",approvalFor:["spending","hiring","pricing"]},
 {id:"sales",title:"Sales",owns:["lead list","outreach drafts","follow-up cadence"],firstTask:"Score current leads and draft first touches",approvalFor:["sending outreach","quotes","discounts"]},
 {id:"marketing",title:"Marketing",owns:["content calendar","video storyboard","lead magnets"],firstTask:"Draft this week's 2 posts and 1 video storyboard",approvalFor:["publishing","ad spend"]},
 {id:"delivery",title:"Delivery / Product",owns:["build queue","QA checks","release notes"],firstTask:"List open delivery items by deadline",approvalFor:["releases","client commitments"]},
 {id:"finance",title:"Finance",owns:["invoice drafts","expense log","cash summary"],firstTask:"Summarise money in/out this week",approvalFor:["payments","invoices sent"]},
 {id:"support",title:"Support",owns:["inbox triage","reply drafts","FAQ updates"],firstTask:"Triage inbox by urgency and draft replies",approvalFor:["sending replies","refunds"]},
];
export interface CompanyBlueprint{name:string;offer:string;roles:CompanyRole[];gate:Gate}
export function buildCompanyFromPrompt(prompt:string):CompanyBlueprint{
 const clean=prompt.trim().replace(/\s+/g," ");
 if(clean.length<8)throw new Error("Describe the company in one prompt (name + offer)");
 const m=clean.match(/^(.{2,60}?)(?:\s*[-—:]\s*|\s+sells?\s+|\s+offers?\s+)(.+)$/i);
 const name=(m?m[1]:clean.slice(0,60)).trim();
 const offer=(m?m[2]:clean).trim();
 return {name,offer,roles:COMPANY_ROLES.map(r=>({...r,owns:[...r.owns],approvalFor:[...r.approvalFor]})),
  gate:gate(true,"Blueprint is a draft; founder approves roles before any agent acts externally")};
}

/* ---------- 3. Sales pipeline ---------- */
export const SALES_STAGES=["new","researched","contacted","replied","meeting","proposal","won","lost","suppressed"] as const;
export type SalesStage=typeof SALES_STAGES[number];
export interface Lead{id:string;name:string;stage:SalesStage;optedIn:boolean;signals:{budget?:boolean;urgency?:boolean;fit?:boolean;replied?:boolean};lastTouchDay?:number}
export function scoreLead(lead:Lead):{score:number;band:"hot"|"warm"|"cold"}{
 let score=0;
 if(lead.signals.fit)score+=30;
 if(lead.signals.budget)score+=30;
 if(lead.signals.urgency)score+=25;
 if(lead.signals.replied)score+=15;
 return {score,band:score>=70?"hot":score>=40?"warm":"cold"};
}
export const FOLLOW_UP_DAYS=[3,7,14] as const;
export function nextFollowUpDay(lead:Lead,todayDay:number):number|null{
 if(["won","lost","suppressed","replied","meeting","proposal"].includes(lead.stage))return null;
 const base=lead.lastTouchDay??todayDay;
 for(const d of FOLLOW_UP_DAYS)if(todayDay<base+d)return base+d;
 return null; // cadence exhausted: stop, do not keep chasing
}
export interface OutreachDraft{leadId:string;text:string;approvalRequired:true;status:"queued"|"blocked";reason:string}
export function queueOutreach(lead:Lead,text:string,suppression:Set<string>):OutreachDraft{
 if(suppression.has(lead.id)||lead.stage==="suppressed")
  return {leadId:lead.id,text,approvalRequired:true,status:"blocked",reason:"Lead is on the suppression list"};
 if(!lead.optedIn)
  return {leadId:lead.id,text,approvalRequired:true,status:"blocked",reason:"No opt-in on record"};
 return {leadId:lead.id,text,approvalRequired:true,status:"queued",reason:"Waiting for founder approval — never auto-sent"};
}
export function pipelineSummary(leads:Lead[]):Record<SalesStage,number>{
 const out=Object.fromEntries(SALES_STAGES.map(s=>[s,0])) as Record<SalesStage,number>;
 for(const l of leads)out[l.stage]++;
 return out;
}

/* ---------- 4. Sales-repo integration registry ---------- */
export type IntegrationCategory="crm"|"email-sequences"|"lead-enrichment"|"scheduling"|"chat-widget"|"analytics"|"voice";
export interface IntegrationCandidate{id:string;name:string;category:IntegrationCategory;licence:string;stars:number;lastReleaseMonthsAgo:number;hasSecurityPolicy:boolean;runsLocally:boolean}
export const INTEGRATION_CATEGORIES:IntegrationCategory[]=["crm","email-sequences","lead-enrichment","scheduling","chat-widget","analytics","voice"];
const PERMISSIVE=new Set(["MIT","Apache-2.0","BSD-2-Clause","BSD-3-Clause","ISC"]);
export function evaluateIntegration(c:IntegrationCandidate):{decision:"plan-allowed"|"review"|"reject";reasons:string[];gate:Gate}{
 const reasons:string[]=[];
 if(!PERMISSIVE.has(c.licence))reasons.push(`Licence ${c.licence||"unknown"} is not clearly permissive`);
 if(c.lastReleaseMonthsAgo>12)reasons.push("No release in over 12 months");
 if(!c.hasSecurityPolicy)reasons.push("No security policy published");
 if(c.stars<100)reasons.push("Very small user base (<100 stars)");
 if(!c.runsLocally)reasons.push("Hosted-only: data leaves the machine");
 const decision=reasons.length===0?"plan-allowed":reasons.length<=2?"review":"reject";
 return {decision,reasons:reasons.length?reasons:["Permissive licence, maintained, security policy present"],
  gate:gate(decision!=="reject","Evaluation only — unknown code is never imported or run without founder approval")};
}

/* ---------- 5. Film shot packs (extend storyboard) ---------- */
export interface ShotPackTemplate{id:string;title:string;shots:{title:string;camera:"static"|"push-in"|"pull-out"|"pan-left"|"pan-right"|"tilt-up"|"orbit"|"dolly-rotate"|"crane"|"handheld-ugc";action:string;dialogue?:string;durationSec:number}[]}
export const SHOT_PACKS:ShotPackTemplate[]=[
 {id:"ugc-offer",title:"UGC offer (presenter to camera)",shots:[
  {title:"Hook",camera:"handheld-ugc",action:"Presenter states the problem in one line",durationSec:6},
  {title:"Pain",camera:"push-in",action:"Presenter names the cost of doing nothing",durationSec:8},
  {title:"Demo",camera:"static",action:"Screen demo over shoulder",durationSec:10},
  {title:"Proof",camera:"push-in",action:"Result shown, no invented numbers",durationSec:8},
  {title:"Offer",camera:"static",action:"Offer and price stated plainly",durationSec:8},
  {title:"CTA",camera:"handheld-ugc",action:"Keyword comment call to action",dialogue:'Comment "AUDIT"',durationSec:6}]},
 {id:"product-story",title:"Product story (no presenter)",shots:[
  {title:"World",camera:"crane",action:"Establishing shot of the workplace",durationSec:8},
  {title:"Problem",camera:"pan-left",action:"Manual repetitive work shown",durationSec:8},
  {title:"Turn",camera:"push-in",action:"Agent draft appears for approval",durationSec:8},
  {title:"Approve",camera:"static",action:"Human approves with one tap",durationSec:6},
  {title:"Result",camera:"orbit",action:"Finished work, calm team",durationSec:8},
  {title:"Logo",camera:"pull-out",action:"Logo and one-line promise",durationSec:6}]},
 {id:"tutorial",title:"Tutorial (teach one thing)",shots:[
  {title:"Promise",camera:"static",action:"State what viewer will learn",durationSec:6},
  {title:"Step 1",camera:"push-in",action:"First step on screen",durationSec:10},
  {title:"Step 2",camera:"push-in",action:"Second step on screen",durationSec:10},
  {title:"Mistake",camera:"static",action:"Common mistake and fix",durationSec:8},
  {title:"Recap",camera:"pull-out",action:"Three-line recap",durationSec:8},
  {title:"CTA",camera:"static",action:"Save and follow call to action",durationSec:6}]},
];
export function buildShotPack(packId:string,identityKit:string,locationLock:string):Storyboard{
 const pack=SHOT_PACKS.find(p=>p.id===packId);
 if(!pack)throw new Error(`Unknown shot pack: ${packId}`);
 return createStoryboard(pack.title,identityKit,locationLock,
  pack.shots.map((s,i)=>({id:`${pack.id}-${i+1}`,...s})));
}

/* ---------- 6. OS views logic ---------- */
export const OS_VIEWS=["bot-island","crew-deck","handoff-map","round-table","studio-stations","floor-bottleneck","draft-deck","inbox","task-score","focus-zoom"] as const;
export type CrewRole="writer"|"reviewer"|"owner";
export interface CrewMember{id:string;name:string;crewRole:CrewRole;skills:string[];load:number}
export function selectCrew(members:CrewMember[],neededSkills:string[]):Record<CrewRole,CrewMember|null>{
 const pick=(role:CrewRole)=>members.filter(m=>m.crewRole===role)
  .sort((a,b)=>(neededSkills.filter(s=>b.skills.includes(s)).length-neededSkills.filter(s=>a.skills.includes(s)).length)||a.load-b.load)[0]??null;
 return {writer:pick("writer"),reviewer:pick("reviewer"),owner:pick("owner")};
}
export interface Handoff{id:string;from:string;to:string;task:string;waitingMinutes:number}
export function handoffEdges(handoffs:Handoff[]):{from:string;to:string;count:number;maxWaitMinutes:number}[]{
 const map=new Map<string,{from:string;to:string;count:number;maxWaitMinutes:number}>();
 for(const h of handoffs){const k=`${h.from}->${h.to}`;const e=map.get(k)??{from:h.from,to:h.to,count:0,maxWaitMinutes:0};
  e.count++;e.maxWaitMinutes=Math.max(e.maxWaitMinutes,h.waitingMinutes);map.set(k,e);}
 return [...map.values()].sort((a,b)=>b.maxWaitMinutes-a.maxWaitMinutes);
}
export function bottleneck(handoffs:Handoff[]):Handoff|null{
 return handoffs.length?[...handoffs].sort((a,b)=>b.waitingMinutes-a.waitingMinutes)[0]:null;
}
export interface DraftCard{id:string;title:string;body:string}
export interface DraftDeck{cards:DraftCard[];index:number;decisions:{id:string;decision:"approved"|"rejected"|"later"}[]}
export function swipeDraft(deck:DraftDeck,decision:"approved"|"rejected"|"later"):DraftDeck{
 const card=deck.cards[deck.index];
 if(!card)return deck;
 return {...deck,index:deck.index+1,decisions:[...deck.decisions,{id:card.id,decision}]};
}
export function undoSwipe(deck:DraftDeck):DraftDeck{
 if(!deck.decisions.length)return deck;
 return {...deck,index:Math.max(0,deck.index-1),decisions:deck.decisions.slice(0,-1)};
}
export interface InboxItem{id:string;subject:string;urgency:1|2|3|4|5;ageHours:number;fromCustomer:boolean}
export function inboxPriority(items:InboxItem[]):InboxItem[]{
 return [...items].sort((a,b)=>(b.urgency-a.urgency)||(Number(b.fromCustomer)-Number(a.fromCustomer))||(b.ageHours-a.ageHours));
}
export interface InboxAction{action:"archive"|"snooze"|"draft-reply";itemId:string;undoToken:string;approvalRequired:boolean}
export function inboxAction(action:InboxAction["action"],itemId:string):InboxAction{
 return {action,itemId,undoToken:`undo-${itemId}-${action}`,approvalRequired:action==="draft-reply"};
}
export function taskScore(task:{impact:1|2|3|4|5;effortHours:number;dueInDays:number;blocked:boolean}):{score:number;label:string}{
 if(task.blocked)return {score:0,label:"Blocked — unblock first"};
 const urgency=task.dueInDays<=0?30:task.dueInDays<=1?20:task.dueInDays<=7?10:0;
 const score=Math.round(task.impact*14+urgency-Math.min(20,task.effortHours*2));
 return {score,label:score>=70?"Do now":score>=45?"Schedule":"Later"};
}

/* ---------- 7. AI views logic ---------- */
export const AI_VIEWS=["provenance-qa","wake-voice","project-deep-dive","search-map","memory-constellations","sky-library","watchlist","broadcast-gate","workflow-conveyor","mission-control"] as const;
export interface SourceCard{title:string;url:string;snippet:string}
export function provenanceAnswer(question:string,sources:SourceCard[]):{answer:string;sources:SourceCard[];gate:Gate}{
 if(!sources.length)return {answer:`No source found for "${question}" — not guessing.`,sources:[],gate:gate(false,"No sources: answer withheld rather than invented")};
 return {answer:`Based on ${sources.length} source(s): ${sources.map(s=>s.snippet).join(" ")}`,sources,
  gate:gate(true,"Answer carries its sources; founder approves before sharing externally")};
}
export function searchBranches(query:string):{branch:string;query:string}[]{
 const q=query.trim();
 return [{branch:"definition",query:`what is ${q}`},{branch:"how-to",query:`how to ${q} step by step`},
  {branch:"cost",query:`${q} pricing cost`},{branch:"risks",query:`${q} risks problems`},
  {branch:"alternatives",query:`${q} alternatives comparison`}];
}
export interface MemoryNote{id:string;text:string;tags:string[]}
export function memoryClusters(notes:MemoryNote[]):{tag:string;noteIds:string[]}[]{
 const map=new Map<string,string[]>();
 for(const n of notes)for(const t of n.tags){const a=map.get(t)??[];a.push(n.id);map.set(t,a);}
 return [...map.entries()].map(([tag,noteIds])=>({tag,noteIds})).sort((a,b)=>b.noteIds.length-a.noteIds.length);
}
export interface WatchItem{id:string;topic:string;sourceUrl:string;lastSeen:string}
export function watchlistAlert(item:WatchItem,change:string):{text:string;sourceUrl:string;approvalRequired:true}{
 return {text:`Watchlist: ${item.topic} changed — ${change}`,sourceUrl:item.sourceUrl,approvalRequired:true};
}
export function broadcastGate(draft:{text:string;reviewedBy?:string;hasSource:boolean}):Gate{
 if(!draft.hasSource)return gate(false,"Broadcast blocked: no source link");
 if(!draft.reviewedBy)return gate(false,"Broadcast blocked: reviewer has not checked it");
 return gate(true,"Reviewed with source; founder gives final broadcast approval");
}
export function missionControlNext(tasks:{id:string;title:string;score:number;blocked:boolean}[]):{next:string;reason:string}{
 const open=tasks.filter(t=>!t.blocked).sort((a,b)=>b.score-a.score);
 if(!open.length)return {next:"Unblock or add a task",reason:"Everything is blocked or done"};
 return {next:open[0].title,reason:`Highest task score (${open[0].score}) among unblocked work`};
}

/* ---------- 8. Dashboard aggregation + model fallback ---------- */
export interface AgentStatus{id:string;name:string;state:"working"|"waiting-approval"|"idle"|"blocked"|"done";tasksDone:number;tasksOpen:number}
export function dashboardSummary(agents:AgentStatus[]):{total:number;byState:Record<AgentStatus["state"],number>;tasksDone:number;tasksOpen:number;needsFounder:string[]}{
 const byState:Record<AgentStatus["state"],number>={working:0,"waiting-approval":0,idle:0,blocked:0,done:0};
 for(const a of agents)byState[a.state]++;
 return {total:agents.length,byState,
  tasksDone:agents.reduce((n,a)=>n+a.tasksDone,0),tasksOpen:agents.reduce((n,a)=>n+a.tasksOpen,0),
  needsFounder:agents.filter(a=>a.state==="waiting-approval"||a.state==="blocked").map(a=>a.name)};
}
export interface ModelRoute{id:string;label:string;kind:"local-free"|"free-cloud"|"paid";healthy:boolean}
export function routeModel(routes:ModelRoute[],paidApproved:boolean):{route:ModelRoute|null;reason:string}{
 for(const r of routes){
  if(!r.healthy)continue;
  if(r.kind==="paid"&&!paidApproved)continue; // never cut over to paid silently
  return {route:r,reason:`Using ${r.label}`};
 }
 return {route:null,reason:"All routes unavailable or paid-only without approval — queue the task, do not drop it (never-cut-off)"};
}

/* ---------- 9. Voice echo state machine + morning brief ---------- */
export type VoiceState="idle"|"awaiting-permission"|"listening"|"processing"|"speaking"|"stopped";
export type VoiceEvent="wake"|"permission-granted"|"permission-denied"|"speech-end"|"reply-ready"|"stop";
export function voiceTransition(state:VoiceState,event:VoiceEvent):VoiceState{
 if(event==="stop")return "stopped"; // stop always wins, from any state
 const table:Partial<Record<VoiceState,Partial<Record<VoiceEvent,VoiceState>>>>={
  idle:{wake:"awaiting-permission"},
  stopped:{wake:"awaiting-permission"},
  "awaiting-permission":{"permission-granted":"listening","permission-denied":"idle"},
  listening:{"speech-end":"processing"},
  processing:{"reply-ready":"speaking"},
  speaking:{"speech-end":"idle"},
 };
 return table[state]?.[event]??state;
}
export interface MorningBriefInput{dateLabel:string;priorities:string[];waitingApprovals:number;blocked:string[];firstMeeting?:string}
export function morningBrief(input:MorningBriefInput):string{
 const lines=[`Good morning. ${input.dateLabel}.`];
 lines.push(input.priorities.length?`Top priorities: ${input.priorities.slice(0,3).join("; ")}.`:"No priorities set yet.");
 if(input.waitingApprovals)lines.push(`${input.waitingApprovals} draft(s) waiting for your approval.`);
 if(input.blocked.length)lines.push(`Blocked: ${input.blocked.join("; ")}.`);
 if(input.firstMeeting)lines.push(`First meeting: ${input.firstMeeting}.`);
 lines.push("Say stop anytime.");
 return lines.join(" ");
}
