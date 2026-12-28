// Hermes 1.1 studio logic: office floor, video direction, storyboard, 3D/Blender hooks.
// Free/local first; paid providers are optional and approval-gated. Pure logic, no I/O.
export type AgentState="working"|"waiting-approval"|"idle"|"blocked"|"done";
export interface FloorAgent{id:string;name:string;role:string;state:AgentState;task?:string}
export interface FloorZone{id:string;label:string;agents:FloorAgent[]}
export function buildOfficeFloor(agents:FloorAgent[]):FloorZone[]{
 const zones:Record<string,FloorZone>={desks:{id:"desks",label:"Desks — working",agents:[]},approval:{id:"approval",label:"Approval desk — needs you",agents:[]},lounge:{id:"lounge",label:"Lounge — idle/done",agents:[]},blocked:{id:"blocked",label:"Blocked corner",agents:[]}};
 for(const a of agents){const z=a.state==="working"?"desks":a.state==="waiting-approval"?"approval":a.state==="blocked"?"blocked":"lounge";zones[z].agents.push(a);}
 return Object.values(zones);
}
export const CAMERA_MOVES=["static","push-in","pull-out","pan-left","pan-right","tilt-up","orbit","dolly-rotate","crane","handheld-ugc"] as const;
export type CameraMove=typeof CAMERA_MOVES[number];
export interface ShotDirection{referenceImage?:string;camera:CameraMove;lens?:string;action:string;dialogue?:string;durationSec:number}
export interface StoryboardShot extends ShotDirection{id:string;title:string;consistency:string;approved:boolean}
export interface Storyboard{title:string;identityKit:string;locationLock:string;verbatimBlock:string;shots:StoryboardShot[]}
export function createStoryboard(title:string,identityKit:string,locationLock:string,shots:Omit<StoryboardShot,"approved"|"consistency">[]):Storyboard{
 if(shots.length!==6) throw new Error("Storyboard needs exactly 6 shots");
 const verbatimBlock=`IDENTITY: ${identityKit} | LOCATION: ${locationLock} | Same face, hair, wardrobe, lighting in every shot.`;
 return {title,identityKit,locationLock,verbatimBlock,shots:shots.map((s,i)=>({...s,approved:false,consistency:`${verbatimBlock} Shot ${i+1}/6. Continue pose from previous shot end frame.`}))};
}
export const HERMES_STUDIO_STORAGE_KEY="sanremes.hermesStudio.board.v1";
export function serializeStoryboard(sb:Storyboard):string{return JSON.stringify(sb);}
export function parseStoryboard(raw:string|null):Storyboard|null{
 if(!raw)return null;
 try{const v=JSON.parse(raw) as Storyboard;
  if(!v||typeof v.title!=="string"||typeof v.identityKit!=="string"||typeof v.locationLock!=="string"||!Array.isArray(v.shots)||v.shots.length!==6)return null;
  if(v.shots.some(s=>!s||typeof s.id!=="string"||typeof s.title!=="string"||typeof s.action!=="string"||typeof s.approved!=="boolean"||!(CAMERA_MOVES as readonly string[]).includes(s.camera)))return null;
  // Rebuild so consistency/verbatim block always match current rules.
  const rebuilt=createStoryboard(v.title,v.identityKit,v.locationLock,v.shots.map(({approved:_a,consistency:_c,...rest})=>rest));
  return {...rebuilt,shots:rebuilt.shots.map((s,i)=>({...s,approved:v.shots[i].approved}))};
 }catch{return null;}
}
export function approveShot(sb:Storyboard,id:string):Storyboard{return {...sb,shots:sb.shots.map(s=>s.id===id?{...s,approved:true}:s)};}
export function canRender(sb:Storyboard):{ok:boolean;reason:string}{
 const un=sb.shots.filter(s=>!s.approved);
 return un.length?{ok:false,reason:`Approve all 6 shots before render (${un.length} pending)`}:{ok:true,reason:"All shots approved — render allowed"};
}
export function shotPrompt(_sb:Storyboard,shot:StoryboardShot):string{
 return [shot.consistency,shot.referenceImage?`Reference image: ${shot.referenceImage} (face/wardrobe only)`:"",`Camera: ${shot.camera}${shot.lens?`, ${shot.lens}`:""}.`,`Action: ${shot.action}`,shot.dialogue?`Dialogue exactly: "${shot.dialogue}"`:"",`Duration ${shot.durationSec}s. No text, no watermark.`].filter(Boolean).join("\n");
}
export type ProviderKind="local-free"|"paid-optional";
export interface RenderProvider{id:string;label:string;kind:ProviderKind;requiresKey?:string}
export const RENDER_PROVIDERS:RenderProvider[]=[
 {id:"local-ffmpeg",label:"Local ffmpeg assembly (free)",kind:"local-free"},
 {id:"blender-local",label:"Blender local Eevee (free)",kind:"local-free"},
 {id:"flow-manual",label:"Google Flow manual export (free tier)",kind:"local-free"},
 {id:"paid-video-api",label:"Paid video API (optional)",kind:"paid-optional",requiresKey:"user-supplied API key"},
];
export function providerGate(p:RenderProvider,hasKey:boolean,approved:boolean):{ok:boolean;reason:string}{
 if(p.kind==="paid-optional"&&!hasKey)return{ok:false,reason:`${p.label} needs ${p.requiresKey}`};
 if(p.kind==="paid-optional"&&!approved)return{ok:false,reason:"Paid render needs founder approval"};
 return{ok:true,reason:"Allowed"};
}
// 3D viewer / rigging / Blender hooks (command plans only; execution stays approval-gated)
export interface ModelHook{action:"view"|"rig-preview"|"blender-edit";file:string;format:"glb"|"gltf"|"fbx"|"blend"|"obj";plan:string[];approvalRequired:boolean}
export function modelHook(action:ModelHook["action"],file:string):ModelHook{
 const ext=file.split(".").pop()?.toLowerCase() as ModelHook["format"];
 if(!["glb","gltf","fbx","blend","obj"].includes(ext))throw new Error("Unsupported 3D format");
 const plans={view:["Load in local Three.js/model-viewer","Orbit/zoom preview","Screenshot for approval"],
  "rig-preview":["Check armature/bones","Pose stress test","Export GLB preview"],
  "blender-edit":["Ping Blender MCP localhost:9876","get_scene_info","Screenshot viewport","Edit only after approval","Save copy, never overwrite original"]};
 return{action,file,format:ext,plan:plans[action],approvalRequired:action!=="view"};
}
