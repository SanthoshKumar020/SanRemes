import {describe,expect,it} from "vitest";
import {approveShot,buildOfficeFloor,canRender,createStoryboard,modelHook,parseStoryboard,providerGate,RENDER_PROVIDERS,serializeStoryboard,shotPrompt} from "./hermes-studio.ts";
const shots=Array.from({length:6},(_,i)=>({id:`s${i+1}`,title:`Shot ${i+1}`,camera:"push-in" as const,action:"speaks",durationSec:8,referenceImage:"ref.jpg"}));
describe("hermes studio",()=>{
 it("floor zones by state",()=>{const z=buildOfficeFloor([{id:"1",name:"A",role:"CEO",state:"waiting-approval"}]);expect(z[1].agents).toHaveLength(1);});
 it("storyboard 6 shots, render gated until approved",()=>{let sb=createStoryboard("Ad","same presenter","office",shots);expect(canRender(sb).ok).toBe(false);for(const s of shots)sb=approveShot(sb,s.id);expect(canRender(sb).ok).toBe(true);expect(shotPrompt(sb,sb.shots[0])).toContain("Reference image");});
 it("persistence round-trips approvals, rejects junk",()=>{let sb=createStoryboard("Ad","same","office",shots);sb=approveShot(sb,"s1");const back=parseStoryboard(serializeStoryboard(sb));expect(back?.shots[0].approved).toBe(true);expect(back?.shots[1].approved).toBe(false);expect(parseStoryboard("junk")).toBeNull();expect(parseStoryboard(null)).toBeNull();expect(parseStoryboard('{"title":"x","shots":[]}')).toBeNull();});
 it("rejects non-6",()=>{expect(()=>createStoryboard("x","y","z",shots.slice(0,3))).toThrow();});
 it("paid provider needs key+approval, local free",()=>{expect(providerGate(RENDER_PROVIDERS[0],false,false).ok).toBe(true);expect(providerGate(RENDER_PROVIDERS[3],false,true).ok).toBe(false);expect(providerGate(RENDER_PROVIDERS[3],true,false).ok).toBe(false);});
 it("blender hook approval, view free",()=>{expect(modelHook("view","a.glb").approvalRequired).toBe(false);expect(modelHook("blender-edit","a.blend").approvalRequired).toBe(true);expect(()=>modelHook("view","a.txt")).toThrow();});
});
