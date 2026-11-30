import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { removeTempDir } from "../testing/cleanup.ts";
import { PREBUILT_SYSTEMS } from "./prebuilt.ts";
import { SystemsStore } from "./store.ts";

const scratch: string[] = [];
afterEach(async () => {
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

function store() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-systems-"));
  scratch.push(dataDir);
  return new SystemsStore({ dataDir, now: () => 1_700_000_000_000 });
}

const draft = {
  name: "Draft",
  description: "",
  objective: "Test.",
  instructions: "Do the test thing.",
  contextSources: [],
  outputFormat: { kind: "text" },
  allowedTools: [],
};

describe("SystemsStore", () => {
  it("seeds the prebuilt Systems on first open", () => {
    const systems = store().list();
    expect(systems).toHaveLength(PREBUILT_SYSTEMS.length);
    expect(systems.map((system) => system.id)).toEqual(PREBUILT_SYSTEMS.map((system) => system.id));
    expect(systems.every((system) => system.builtin && system.version === 1)).toBe(true);
  });

  it("seeds the six openmausbot-teams playbooks as Systems", () => {
    const systems = store().list();
    const teams: Array<[string, string]> = [
      ["system-seo-growth", "SEO Growth"],
      ["system-engineering-team", "Engineering Team"],
      ["system-100x-marketing", "100x Marketing"],
      ["system-reddit-lead-miner", "Reddit Lead Miner"],
      ["system-competitor-watch", "Competitor Watch"],
      ["system-inbox-follow-up", "Inbox Follow-up"],
    ];
    for (const [id, name] of teams) {
      const system = systems.find((candidate) => candidate.id === id);
      expect(system?.name).toBe(name);
      expect(system?.objective.length).toBeGreaterThan(0);
      expect(system?.instructions).toContain("Chief of Staff");
      expect(system?.instructions).toContain("Routine:");
    }
    expect(new Set(systems.map((system) => system.id)).size).toBe(systems.length);
  });

  it("seeds the Local Video system for HyperFrames renders", () => {
    const systems = store().list();
    const system = systems.find((candidate) => candidate.id === "system-local-video");
    expect(system?.name).toBe("Local Video");
    expect(system?.builtin).toBe(true);
    expect(system?.instructions).toContain("HyperFrames");
    expect(system?.instructions).toContain("1080x1920");
    expect(system?.instructions).toContain("ffmpeg");
  });

  it("creates, updates with a version bump, and removes a System", () => {
    const shop = store();
    const created = shop.create(draft);
    expect(created?.version).toBe(1);
    const updated = shop.updateSystem(created!.id, { ...draft, name: "Draft 2" });
    expect(updated?.name).toBe("Draft 2");
    expect(updated?.version).toBe(2);
    expect(shop.remove(created!.id)).toBe(true);
    expect(shop.get(created!.id)).toBeUndefined();
  });

  it("rejects a create without a name and a create past the cap", () => {
    const shop = store();
    expect(shop.create({ ...draft, name: "" })).toBeUndefined();
    expect(shop.create(null)).toBeUndefined();
  });

  it("duplicates a System under a new id with the builtin flag cleared", () => {
    const shop = store();
    const copy = shop.duplicate("system-job-application");
    expect(copy?.name).toBe("Job Application copy");
    expect(copy?.id).not.toBe("system-job-application");
    expect(copy?.builtin).toBeUndefined();
    expect(copy?.version).toBe(1);
  });

  it("resolves a thread attachment over a bot default", () => {
    const shop = store();
    expect(shop.setBotDefault("bot-1", "system-job-application")).toBe(true);
    expect(shop.resolve("bot-1", "thread-1")?.id).toBe("system-job-application");
    expect(shop.attachThread("thread-1", "system-code-review")).toBe(true);
    expect(shop.resolve("bot-1", "thread-1")?.id).toBe("system-code-review");
    expect(shop.attachThread("thread-1", null)).toBe(true);
    expect(shop.resolve("bot-1", "thread-1")?.id).toBe("system-job-application");
    expect(shop.setBotDefault("bot-1", null)).toBe(true);
    expect(shop.resolve("bot-1", "thread-1")).toBeUndefined();
  });

  it("refuses a default or attachment naming a System that does not exist", () => {
    const shop = store();
    expect(shop.setBotDefault("bot-1", "missing")).toBe(false);
    expect(shop.attachThread("thread-1", "missing")).toBe(false);
  });

  it("removing a System clears the defaults and attachments that used it", () => {
    const shop = store();
    shop.setBotDefault("bot-1", "system-job-application");
    shop.attachThread("thread-1", "system-job-application");
    shop.remove("system-job-application");
    expect(shop.resolve("bot-1", "thread-1")).toBeUndefined();
    expect(shop.usage("system-job-application")).toEqual({ botDefaults: [], threadAttachments: [] });
  });

  it("reports where a System is used", () => {
    const shop = store();
    shop.setBotDefault("bot-1", "system-tamil-reel-script");
    shop.setBotDefault("bot-2", "system-tamil-reel-script");
    shop.attachThread("thread-9", "system-tamil-reel-script");
    expect(shop.usage("system-tamil-reel-script")).toEqual({
      botDefaults: ["bot-1", "bot-2"],
      threadAttachments: ["thread-9"],
    });
  });
});
