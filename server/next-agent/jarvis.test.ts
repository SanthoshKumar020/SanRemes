import { describe, expect, it } from "vitest";
import { chunkSpeech, chooseToolLayer, JarvisManager, toolPlanFor } from "./jarvis.ts";

describe("jarvis layer", () => {
  it("laptop is brain+hands, phone is ears/mouth; last speaker gets the reply", () => {
    const j = new JarvisManager();
    const laptop = j.registerDevice({ id: "laptop-1", kind: "laptop" }, 1000);
    const phone = j.registerDevice({ id: "phone-1", kind: "phone" }, 1000);
    expect(laptop.role).toBe("brain+hands");
    expect(phone.role).toBe("ears+mouth+remote");
    const r = j.voice({ deviceId: "phone-1", transcript: "hey machi, chrome open pannu", final: true }, 2000);
    expect(r.replyTarget).toBe("phone-1");
    expect(r.handledLocally).toBe(true);
    expect(r.action).toEqual({ type: "open-app", app: "Chrome" });
    expect(j.status(2000).devices).toHaveLength(2);
  });

  it("partials only prepare; barge-in cancels speech; stop interrupts", () => {
    const j = new JarvisManager();
    j.registerDevice({ id: "phone-1", kind: "phone" }, 0);
    const partial = j.voice({ deviceId: "phone-1", transcript: "youtube open", final: false }, 100);
    expect(partial.reply).toBeNull();
    expect(partial.speak).toEqual([]);
    const first = j.voice({ deviceId: "phone-1", transcript: "time ena", final: true }, 200);
    expect(first.speak.length).toBeGreaterThan(0);
    const barged = j.voice({ deviceId: "phone-1", transcript: "stop vendam", final: true }, 300);
    expect(barged.cancelledSpeech).toBe(true);
    expect(barged.stop).toBe(true);
  });

  it("deterministic tools first; coordinates only as last resort", () => {
    expect(chooseToolLayer(["coordinates", "dom", "api-mcp-cli"])).toBe("api-mcp-cli");
    expect(chooseToolLayer(["coordinates", "vision-som"])).toBe("vision-som");
    expect(chooseToolLayer([])).toBe("coordinates");
    expect(toolPlanFor("whatsapp").surface).toBe("phone-mirror");
    expect(toolPlanFor("open-app").steps.join(" ")).toMatch(/verify/);
  });

  it("live screen frames + overlay; existing confirm gate unchanged", () => {
    const j = new JarvisManager();
    const pushed = j.screenFrame({ app: "Chrome", title: "YouTube", labels: ["Search", "Aura song"] }, 1000);
    expect(pushed.frame?.app).toBe("Chrome");
    j.annotate({ kind: "label", x: 10, y: 20, text: "searching" }, 1100);
    const screen = j.screen(1200);
    expect(screen.latest?.labels).toContain("Aura song");
    expect(screen.overlaySvg).toContain("searching");
    const cp = j.requestConfirm("send-message", "Send hi to SanRemes", "hi", 1300);
    expect(cp.status).toBe("pending"); // approval still required, as before
    const decided = j.control({ action: "confirm", confirmId: cp.id, approve: true }, 1400);
    expect(decided.checkpoint?.status).toBe("approved");
    const pay = j.requestConfirm("payment", "Pay now", "x", 1500);
    expect(pay.status).toBe("rejected"); // human-only, unchanged
  });

  it("speech chunking starts fast; voice hooks are honest about engines", () => {
    const chunks = chunkSpeech("Seiren machi, screen paathutu proceed pandren, konjam wait pannu.");
    expect(chunks[0]!.length).toBeLessThanOrEqual(49);
    expect(chunks.join(" ")).toContain("wait pannu");
    const j = new JarvisManager();
    const hooks = j.status(0).voicePipeline;
    expect(hooks.find((h) => h.stage === "stt")?.status).toBe("browser-builtin");
    expect(hooks.find((h) => h.stage === "vad")?.status).toBe("hook");
    j.registerVoiceHook("vad", "silero-vad");
    expect(j.status(0).voicePipeline.find((h) => h.stage === "vad")?.status).toBe("registered");
  });
});
