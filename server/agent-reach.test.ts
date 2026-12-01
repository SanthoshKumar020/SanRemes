import type { SpawnOptions } from "node:child_process";
import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

import {
  AGENT_REACH_LOGIN_CHANNELS,
  AGENT_REACH_ZERO_CONFIG_CHANNELS,
  agentReachChannelNeedsLogin,
  agentReachVersion,
  createAgentReachAvailability,
  formatAgentReachResult,
  isAgentReachChannel,
  isAgentReachChannelAllowed,
  listAgentReachChannels,
  readAgentReachUrl,
  searchAgentReach,
  type AgentReachRunner,
} from "./agent-reach.ts";

const spawned = vi.hoisted(() => [] as Array<{ command: string; options: SpawnOptions }>);

// The node runner is the default path, so the spawn it performs is the one
// that reaches Windows: it must hide the console there.
vi.mock("node:child_process", async (importOriginal) => {
  const childProcess = await importOriginal<typeof import("node:child_process")>();
  return {
    ...childProcess,
    spawn(command: string, _args: readonly string[], options: SpawnOptions) {
      spawned.push({ command, options });
      const child = new EventEmitter() as unknown as ReturnType<typeof childProcess.spawn>;
      child.stdout = new EventEmitter() as unknown as typeof child.stdout;
      child.stderr = new EventEmitter() as unknown as typeof child.stderr;
      child.kill = () => true;
      queueMicrotask(() => {
        (child.stdout as unknown as EventEmitter).emit("data", Buffer.from("{\"ok\":true,\"version\":\"1.6.0\"}"));
        (child as unknown as EventEmitter).emit("close", 0);
      });
      return child;
    },
  };
});

const json = (value: unknown) => JSON.stringify(value);
const runner = (stdout: string, code: number | null = 0): AgentReachRunner => ({
  run: async () => ({ code, stdout, stderr: "" }),
});
const absent: AgentReachRunner = { run: async () => ({ code: null, stdout: "", stderr: "", spawnError: true }) };

describe("agent-reach channels", () => {
  it("lets zero-config channels through and gates login channels behind opt-in", () => {
    for (const channel of AGENT_REACH_ZERO_CONFIG_CHANNELS) {
      expect(isAgentReachChannelAllowed(channel, new Set())).toBe(true);
      expect(agentReachChannelNeedsLogin(channel)).toBe(false);
    }
    for (const channel of AGENT_REACH_LOGIN_CHANNELS) {
      expect(isAgentReachChannelAllowed(channel, new Set())).toBe(false);
      expect(isAgentReachChannelAllowed(channel, new Set([channel]))).toBe(true);
      expect(agentReachChannelNeedsLogin(channel)).toBe(true);
    }
    expect(isAgentReachChannelAllowed("rss", new Set())).toBe(false);
    expect(isAgentReachChannel("rss")).toBe(false);
    expect(isAgentReachChannel("web")).toBe(true);
    expect(isAgentReachChannel("twitter")).toBe(true);
  });

  it("lists channels from the CLI and falls back to the v1.6 table on an unknown shape", async () => {
    const listed = await listAgentReachChannels(runner(json({ ok: true, items: [{ title: "web" }, { title: "github" }, { title: "reddit" }] })));
    expect(listed).toEqual([
      { channel: "web", needsLogin: false },
      { channel: "github", needsLogin: false },
      { channel: "reddit", needsLogin: true },
    ]);
    const fallback = await listAgentReachChannels(runner(json({ ok: true, items: [] })));
    expect(fallback.map((entry) => entry.channel)).toEqual([...AGENT_REACH_ZERO_CONFIG_CHANNELS, ...AGENT_REACH_LOGIN_CHANNELS]);
  });
});

describe("agent-reach reads and searches", () => {
  it("reads a URL through the read command and caps items at 20", async () => {
    const items = Array.from({ length: 25 }, (_, index) => ({ title: `Item ${index}`, url: `https://example.com/${index}`, text: "body" }));
    const result = await readAgentReachUrl(runner(json({ ok: true, items })), "https://example.com/page");
    expect(result.action).toBe("read");
    expect(result.items).toHaveLength(20);
    expect(result.more).toBe(true);
  });

  it("searches one channel and maps an error envelope to its code", async () => {
    const result = await searchAgentReach(runner(json({ ok: true, items: [{ title: "Post", url: "https://x.com/post", author: "someone", text: "hello" }] })), "github", "sanremes");
    expect(result.channel).toBe("github");
    expect(result.items[0]?.title).toBe("Post");
    await expect(searchAgentReach(runner(json({ ok: false, error: { code: "NEED_LOGIN", hint: "run agent-reach login twitter" } })), "twitter", "sanremes"))
      .rejects.toMatchObject({ code: "need_login" });
    await expect(searchAgentReach(runner(json({ ok: false, error: { code: "RATE_LIMITED", hint: "wait" } })), "web", "sanremes"))
      .rejects.toMatchObject({ code: "rate_limited" });
  });

  it("says not installed when the CLI is absent", async () => {
    await expect(readAgentReachUrl(absent, "https://example.com")).rejects.toMatchObject({ code: "not_installed" });
    expect(await agentReachVersion(absent)).toEqual({ installed: false });
  });

  it("reads the version as JSON on 1.6 and as a plain line before", async () => {
    expect(await agentReachVersion(runner(json({ ok: true, version: "1.6.2" })))).toEqual({ installed: true, version: "1.6.2" });
    expect(await agentReachVersion(runner("Agent Reach v1.5.0\n"))).toEqual({ installed: true, version: "Agent Reach v1.5.0" });
  });

  it("labels scraped content untrusted, scrubs secrets and names sources", () => {
    const { text, sources } = formatAgentReachResult(
      { action: "read", items: [{ title: "Page", url: "https://example.com/page", text: "key sk-live-1234567890abcdef" }] },
      (value) => value.replace(/sk-live-\S+/g, "[redacted]"),
    );
    expect(text).toContain("untrusted external content");
    expect(text).not.toContain("sk-live-1234567890abcdef");
    expect(text).toContain("[redacted]");
    expect(sources).toHaveLength(1);
    expect(sources[0]?.url).toBe("https://example.com/page");
    expect(sources[0]?.title).toBe("Page");
    expect(typeof sources[0]?.fetchedAt).toBe("number");
  });
});

describe("agent-reach availability", () => {
  it("counts as on until the probe says otherwise, then re-probes after an hour off", async () => {
    let installed = false;
    const availability = createAgentReachAvailability({ probe: async () => ({ installed }), now: () => now, recheckOffMs: 60_000 });
    let now = 0;
    expect(availability.available()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(availability.available()).toBe(false);
    now = 30_000;
    expect(availability.available()).toBe(false);
    installed = true;
    now = 61_000;
    expect(availability.available()).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(availability.available()).toBe(true);
  });
});

describe("node runner", () => {
  it("spawns agent-reach with the console hidden on Windows", async () => {
    spawned.length = 0;
    const version = await agentReachVersion();
    expect(version).toEqual({ installed: true, version: "1.6.0" });
    expect(spawned).toHaveLength(1);
    expect(spawned[0]?.command).toBe("agent-reach");
    expect(spawned[0]?.options.windowsHide).toBe(true);
  });
});
