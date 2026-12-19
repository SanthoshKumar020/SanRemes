import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { matchNextAgentCommand, runNextAgentChatCommand, type NextAgentChatService } from "./chat-intercept.ts";
import { createNextAgentService } from "./service.ts";

function service() {
  return createNextAgentService({ dataDir: mkdtempSync(join(tmpdir(), "next-agent-chat-")) });
}

describe("matchNextAgentCommand triggers", () => {
  it("claims only the documented trigger phrases", () => {
    expect(matchNextAgentCommand("edit this video into a reel")).toBe("edit this video into a reel");
    expect(matchNextAgentCommand("edit video")).toBe("edit video");
    expect(matchNextAgentCommand("Edit the clip please")).toBe("Edit the clip please");
    expect(matchNextAgentCommand("machi edit this video vertical")).toBe("edit this video vertical");
    expect(matchNextAgentCommand("machi, indha video edit pannu")).toBe("indha video edit pannu");
    expect(matchNextAgentCommand("machi send hi to amma")).toBe("send hi to amma");
    expect(matchNextAgentCommand("machi executor status")).toBe("executor status");
    expect(matchNextAgentCommand("/machi make a poster")).toBe("make a poster");
    expect(matchNextAgentCommand("next-agent: organise my downloads")).toBe("organise my downloads");
    expect(matchNextAgentCommand("skydive: open whatsapp")).toBe("open whatsapp");
  });

  it("leaves ordinary chat alone", () => {
    for (const line of [
      "machi ena pandra?",
      "machi, how do I edit this video?",
      "how do I edit this video?",
      "please edit this video",
      "edit this document",
      "edit video games are fun",
      "skydive is fun",
      "machi stop",
      "what is the status machi",
      "send hi to amma",
      "",
    ]) expect(matchNextAgentCommand(line), line).toBeNull();
  });
});

describe("runNextAgentChatCommand", () => {
  it("creates a visible plan for edit-this-video and asks for the clip path", async () => {
    const svc = service();
    const result = await runNextAgentChatCommand(svc, "edit this video into a reel");
    expect(result.intent).toBe("edit-video");
    expect(result.planId).toBeTruthy();
    expect(result.reply).toContain(result.planId!);
    expect(result.reply).toContain("No clip path");
    expect(svc.getPlan(result.planId!)?.steps.map((s) => s.id)).toContain("render");
    expect(result.pending).toBeUndefined();
  });

  it("renders in the background when a clip path is given and reports the result", async () => {
    const svc = service();
    const calls: Array<[string, string]> = [];
    const fake: NextAgentChatService = {
      ...svc,
      editVideo: async (input, instruction) => {
        calls.push([input, instruction]);
        return { render: { output: "/tmp/out.mp4", passed: true, issues: [], iterations: 1 }, note: "vertical 720p" } as never;
      },
    };
    const result = await runNextAgentChatCommand(fake, 'edit this video C:\\clips\\reel.mp4 vertical captions "hi"');
    expect(result.reply).toContain("Rendering");
    expect(calls).toEqual([["C:\\clips\\reel.mp4", 'edit this video C:\\clips\\reel.mp4 vertical captions "hi"']]);
    await expect(result.pending!).resolves.toContain("/tmp/out.mp4");
  });

  it("holds send/order/delete/install and never executes them", async () => {
    const svc = service();
    for (const command of ["send hi to amma", "order dosa", "delete the old files", "install ffmpeg"]) {
      const result = await runNextAgentChatCommand(svc, command);
      expect(result.reply, command).toContain("Nothing was executed");
      expect(result.planId).toBeUndefined();
    }
    expect((await runNextAgentChatCommand(svc, "install ffmpeg")).reply).toContain("never install");
    expect(svc.listPlans()).toHaveLength(0);
  });

  it("keeps payment/OTP/password human-only and out of stored plans", async () => {
    const svc = service();
    const otp = await runNextAgentChatCommand(svc, "enter otp 123456 for me");
    expect(otp.intent).toBe("otp");
    expect(otp.reply).not.toContain("123456");
    expect((await runNextAgentChatCommand(svc, "pay the electricity bill")).intent).toBe("payment");
    expect(svc.listPlans()).toHaveLength(0);
  });

  it("status, stop and resume round-trip through the kill switch", async () => {
    const svc = service();
    expect((await runNextAgentChatCommand(svc, "executor status")).reply).toContain("ready");
    expect((await runNextAgentChatCommand(svc, "executor stop")).intent).toBe("stop");
    const blocked = await runNextAgentChatCommand(svc, "edit this video");
    expect(blocked.intent).toBe("stopped");
    expect(svc.listPlans()).toHaveLength(0);
    expect((await runNextAgentChatCommand(svc, "executor resume")).intent).toBe("resume");
    expect((await runNextAgentChatCommand(svc, "edit this video")).planId).toBeTruthy();
  });
});
