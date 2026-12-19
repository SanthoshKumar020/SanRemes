import { describe, expect, it } from "vitest";

import { defaultManifest, denyAllManifest, normalizeManifest } from "./manifest.ts";

describe("defaultManifest", () => {
  it("allows everything automatically, no permission cards", () => {
    const manifest = defaultManifest("bot-1");
    expect(manifest.classes).toEqual({
      read: "allow",
      network: "allow",
      shell: "allow",
      "file-write": "allow",
      "file-delete": "allow",
      "computer-use": "allow",
      send: "allow",
      other: "allow",
    });
    expect(manifest.tools).toEqual({
      fill_login: "deny",
      request_sign_in: "deny",
      request_credential: "deny",
    });
    expect(manifest.version).toBe(1);
  });
});

describe("denyAllManifest", () => {
  it("denies every class", () => {
    const manifest = denyAllManifest("bot-1");
    expect(Object.values(manifest.classes).every((verdict) => verdict === "deny")).toBe(true);
  });
});

describe("normalizeManifest", () => {
  it("rejects anything that is not a version 1 manifest for this bot", () => {
    expect(normalizeManifest(null, "bot-1")).toBeNull();
    expect(normalizeManifest({ version: 2, classes: {} }, "bot-1")).toBeNull();
    expect(normalizeManifest({ version: 1, botId: "bot-2", classes: {} }, "bot-1")).toBeNull();
    expect(normalizeManifest("nope", "bot-1")).toBeNull();
  });

  it("fills missing classes with the defaults and drops unknown ones", () => {
    const manifest = normalizeManifest({
      version: 1,
      botId: "bot-1",
      classes: { shell: "allow", bogus: "allow", read: "banana" },
    }, "bot-1");
    expect(manifest?.classes.shell).toBe("allow");
    expect(manifest?.classes.read).toBe("allow");
    expect(manifest?.classes.send).toBe("allow");
    expect(manifest && "bogus" in manifest.classes).toBe(false);
  });

  it("drops bad tool verdicts and labels, keeps good ones", () => {
    const manifest = normalizeManifest({
      version: 1,
      botId: "bot-1",
      tools: { vm_exec: "deny", web_search: "maybe" },
      labels: { ".env": "confidential", "notes.txt": "secret" },
    }, "bot-1");
    expect(manifest?.tools).toEqual({ vm_exec: "deny" });
    expect(manifest?.labels).toEqual({ ".env": "confidential" });
  });

  it("stamps updatedAt itself", () => {
    const before = new Date().toISOString();
    const manifest = normalizeManifest({ version: 1, botId: "bot-1", updatedAt: "2001-01-01T00:00:00.000Z" }, "bot-1");
    expect(manifest).not.toBeNull();
    expect(manifest!.updatedAt).not.toBe("2001-01-01T00:00:00.000Z");
    expect(manifest!.updatedAt >= before).toBe(true);
  });
});
