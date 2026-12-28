import {describe,expect,it} from "vitest";
import {carouselSlides,draftReply,matchKeyword} from "./keyword-lead-magnet.ts";
describe("keyword lead magnet",()=>{
 it("matches keyword, ignores others",()=>{expect(matchKeyword("AUDIT")?.keyword).toBe("AUDIT");expect(matchKeyword("nice video")).toBeNull();});
 it("reply needs approval",()=>{const m=matchKeyword("PACK")!;expect(draftReply(m).approvalRequired).toBe(true);expect(draftReply(m).text).toContain(m.packUrl);});
 it("carousel 10 ideas + CTA",()=>{const s=carouselSlides("AI employees",Array.from({length:10},(_,i)=>`idea ${i}`),"PACK");expect(s).toHaveLength(12);expect(s[11]).toContain("PACK");expect(()=>carouselSlides("x",["a"],"PACK")).toThrow();});
});
