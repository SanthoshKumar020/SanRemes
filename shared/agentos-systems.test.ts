import {describe,expect,it} from "vitest";
import {
 AGENTOS_SYSTEMS,AI_VIEWS,buildCompanyFromPrompt,buildShotPack,bottleneck,broadcastGate,
 dashboardSummary,evaluateIntegration,INTEGRATION_CATEGORIES,inboxAction,
 inboxPriority,memoryClusters,missionControlNext,morningBrief,needsHumanHandoff,nextFollowUpDay,
 OS_VIEWS,pipelineSummary,provenanceAnswer,queueOutreach,routeModel,scoreLead,searchBranches,
 selectCrew,SHOT_PACKS,swipeDraft,taskScore,undoSwipe,voiceTransition,watchlistAlert,
 whatsappContactGate,whatsappVoicePlan,handoffEdges,
} from "./agentos-systems.ts";
import {canRender} from "./hermes-studio.ts";

describe("agentos systems",()=>{
 it("catalog covers nine systems with gates",()=>{
  expect(AGENTOS_SYSTEMS).toHaveLength(9);
  expect(AGENTOS_SYSTEMS.every(s=>s.gate.length>10)).toBe(true);
 });
 it("whatsapp plan blocks without opt-in, hands off on keywords",()=>{
  const blocked=whatsappVoicePlan({businessName:"SanRemes",ownerPhoneHint:"+91 •••0315",optInConfirmed:false,handoffKeywords:["price"]});
  expect(blocked.gate.ok).toBe(false);
  expect(blocked.steps.join(" ")).toContain("Linked devices");
  const ok=whatsappVoicePlan({businessName:"SanRemes",ownerPhoneHint:"+91 •••0315",optInConfirmed:true,handoffKeywords:["price"]});
  expect(ok.gate.ok).toBe(true);expect(ok.gate.approvalRequired).toBe(true);
  expect(whatsappContactGate({optedIn:false,optedOut:true}).ok).toBe(false);
  expect(whatsappContactGate({optedIn:true,optedOut:false}).ok).toBe(true);
  expect(needsHumanHandoff("please share OTP",["price"])).toBe(true);
  expect(needsHumanHandoff("what are timings?",["price"])).toBe(false);
 });
 it("one prompt builds six-role company",()=>{
  const c=buildCompanyFromPrompt("SanRemes AI Solutions — WhatsApp automation for clinics");
  expect(c.name).toContain("SanRemes");expect(c.offer).toContain("WhatsApp");
  expect(c.roles).toHaveLength(6);
  expect(c.roles.every(r=>r.approvalFor.length>0)).toBe(true);
  expect(()=>buildCompanyFromPrompt("x")).toThrow();
 });
 it("sales scoring, cadence day 3/7/14, suppression, approval queue",()=>{
  const lead={id:"l1",name:"Clinic",stage:"contacted" as const,optedIn:true,signals:{fit:true,budget:true,urgency:true},lastTouchDay:0};
  expect(scoreLead(lead).band).toBe("hot");
  expect(nextFollowUpDay(lead,0)).toBe(3);
  expect(nextFollowUpDay(lead,3)).toBe(7);
  expect(nextFollowUpDay(lead,7)).toBe(14);
  expect(nextFollowUpDay(lead,14)).toBeNull();
  expect(queueOutreach(lead,"hi",new Set()).status).toBe("queued");
  expect(queueOutreach(lead,"hi",new Set(["l1"])).status).toBe("blocked");
  expect(queueOutreach({...lead,optedIn:false},"hi",new Set()).status).toBe("blocked");
  expect(pipelineSummary([lead]).contacted).toBe(1);
 });
 it("integration registry gate rejects unknown/hosted/stale",()=>{
  expect(INTEGRATION_CATEGORIES).toHaveLength(7);
  const good=evaluateIntegration({id:"a",name:"CRM",category:"crm",licence:"MIT",stars:5000,lastReleaseMonthsAgo:2,hasSecurityPolicy:true,runsLocally:true});
  expect(good.decision).toBe("plan-allowed");
  const bad=evaluateIntegration({id:"b",name:"?",category:"voice",licence:"unknown",stars:3,lastReleaseMonthsAgo:40,hasSecurityPolicy:false,runsLocally:false});
  expect(bad.decision).toBe("reject");expect(bad.gate.ok).toBe(false);
 });
 it("shot packs build gated 6-shot storyboards",()=>{
  expect(SHOT_PACKS.length).toBeGreaterThanOrEqual(3);
  const sb=buildShotPack("ugc-offer","same presenter","bright room");
  expect(sb.shots).toHaveLength(6);expect(canRender(sb).ok).toBe(false);
  expect(()=>buildShotPack("nope","a","b")).toThrow();
 });
 it("os views: crew, handoff edges, bottleneck, draft deck undo, inbox, task score",()=>{
  expect(OS_VIEWS).toHaveLength(10);
  const crew=selectCrew([
   {id:"w1",name:"W",crewRole:"writer",skills:["sales"],load:1},
   {id:"r1",name:"R",crewRole:"reviewer",skills:[],load:0},
   {id:"o1",name:"O",crewRole:"owner",skills:[],load:0}],["sales"]);
  expect(crew.writer?.id).toBe("w1");expect(crew.owner?.id).toBe("o1");
  const h=[{id:"1",from:"sales",to:"ceo",task:"quote",waitingMinutes:90},{id:"2",from:"sales",to:"ceo",task:"draft",waitingMinutes:10}];
  expect(handoffEdges(h)[0]).toMatchObject({count:2,maxWaitMinutes:90});
  expect(bottleneck(h)?.id).toBe("1");expect(bottleneck([])).toBeNull();
  let deck={cards:[{id:"a",title:"A",body:""},{id:"b",title:"B",body:""}],index:0,decisions:[] as {id:string;decision:"approved"|"rejected"|"later"}[]};
  deck=swipeDraft(deck,"approved");expect(deck.index).toBe(1);
  deck=undoSwipe(deck);expect(deck.index).toBe(0);expect(deck.decisions).toHaveLength(0);
  const inbox=inboxPriority([{id:"1",subject:"s",urgency:2,ageHours:50,fromCustomer:true},{id:"2",subject:"s",urgency:5,ageHours:1,fromCustomer:false}]);
  expect(inbox[0].id).toBe("2");
  expect(inboxAction("archive","1").undoToken).toContain("undo-1");
  expect(taskScore({impact:5,effortHours:1,dueInDays:0,blocked:false}).label).toBe("Do now");
  expect(taskScore({impact:5,effortHours:1,dueInDays:0,blocked:true}).score).toBe(0);
 });
 it("ai views: provenance, branches, clusters, watchlist, broadcast, mission control",()=>{
  expect(AI_VIEWS).toHaveLength(10);
  expect(provenanceAnswer("price?",[]).gate.ok).toBe(false);
  const ans=provenanceAnswer("price?",[{title:"Pricing",url:"https://example.com",snippet:"₹399/mo."}]);
  expect(ans.answer).toContain("₹399");expect(ans.sources[0].url).toContain("example.com");
  expect(searchBranches("whatsapp automation")).toHaveLength(5);
  expect(memoryClusters([{id:"1",text:"",tags:["sales"]},{id:"2",text:"",tags:["sales","ops"]}])[0]).toMatchObject({tag:"sales"});
  expect(watchlistAlert({id:"w",topic:"Pricing",sourceUrl:"https://example.com",lastSeen:"today"},"changed").approvalRequired).toBe(true);
  expect(broadcastGate({text:"x",hasSource:false}).ok).toBe(false);
  expect(broadcastGate({text:"x",hasSource:true}).ok).toBe(false);
  expect(broadcastGate({text:"x",hasSource:true,reviewedBy:"CEO"}).ok).toBe(true);
  expect(missionControlNext([{id:"1",title:"A",score:10,blocked:false},{id:"2",title:"B",score:90,blocked:true}]).next).toBe("A");
 });
 it("dashboard aggregation and never-cut-off routing",()=>{
  const d=dashboardSummary([
   {id:"1",name:"Sales",state:"waiting-approval",tasksDone:3,tasksOpen:2},
   {id:"2",name:"CEO",state:"working",tasksDone:5,tasksOpen:1}]);
  expect(d.total).toBe(2);expect(d.needsFounder).toEqual(["Sales"]);expect(d.tasksDone).toBe(8);
  const routes=[{id:"local",label:"Local",kind:"local-free" as const,healthy:false},
   {id:"paid",label:"Paid",kind:"paid" as const,healthy:true}];
  expect(routeModel(routes,false).route).toBeNull();
  expect(routeModel(routes,false).reason).toContain("queue");
  expect(routeModel(routes,true).route?.id).toBe("paid");
 });
 it("voice state machine: permission first, stop always wins; morning brief",()=>{
  expect(voiceTransition("idle","wake")).toBe("awaiting-permission");
  expect(voiceTransition("awaiting-permission","permission-denied")).toBe("idle");
  expect(voiceTransition("awaiting-permission","permission-granted")).toBe("listening");
  expect(voiceTransition("listening","stop")).toBe("stopped");
  expect(voiceTransition("speaking","stop")).toBe("stopped");
  const brief=morningBrief({dateLabel:"Monday 28 Dec",priorities:["Leads","Video"],waitingApprovals:2,blocked:["QR pairing"]});
  expect(brief).toContain("Leads");expect(brief).toContain("2 draft");expect(brief).toContain("stop");
 });
});
