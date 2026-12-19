import { describe, expect, it } from "vitest";
import { enrollVoice, hudStatus, instantLocalPath, redactSecrets, routeModel, validateUiaAction, voiceMatchScore, wakeConfig, wakeDetected } from "./openultron.ts";

describe("openultron-inspired", () => {
  it("redacts secrets", () => {
    expect(redactSecrets("key sk-abcdefgh1234 otp 123456 password=hunter2")).not.toMatch(/abcdefgh|123456|hunter2/);
  });
  it("voice profile + match", () => {
    expect(enrollVoice("machi", [1, 0, 0]).label).toBe("machi");
    expect(voiceMatchScore([1, 0], [1, 0])).toBeCloseTo(1);
    expect(voiceMatchScore([1, 0], [0, 1])).toBeCloseTo(0);
  });
  it("offline wake strips keyword", () => {
    expect(wakeDetected("Hey Machi youtube open pannu", wakeConfig())).toEqual({ detected: true, command: "youtube open pannu" });
    expect(wakeDetected("youtube open", wakeConfig()).detected).toBe(false);
  });
  it("validates UIA actions, redacts typed secrets", () => {
    expect(validateUiaAction({ type: "click", target: "Send" }).ok).toBe(true);
    expect(validateUiaAction({ type: "wait", ms: 99999 }).ok).toBe(false);
    expect(JSON.stringify(validateUiaAction({ type: "type", target: "x", text: "password=abc123" }))).not.toContain("abc123");
  });
  it("instant local path: edit video, stop, gated send/pay", () => {
    expect(instantLocalPath("edit this video into a reel").intent).toBe("edit-video");
    expect(instantLocalPath("machi stop").intent).toBe("stop");
    expect(instantLocalPath("send hi to Arun").gate?.decision).toBe("notify");
    expect(instantLocalPath("pay 500").gate?.decision).toBe("human-only");
    expect(instantLocalPath("quantum physics explain").handled).toBe(false);
  });
  it("free routing fallback + HUD redacted", () => {
    expect(routeModel(["gemini"], false)?.provider).toBe("gemini");
    expect(routeModel([], false)).toBeNull();
    expect(hudStatus({ state: "ready", killed: false, plans: 1, skills: 2, lastAction: "otp 999999" }).lastAction).not.toContain("999999");
  });
});
