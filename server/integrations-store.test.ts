import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { IntegrationsStore, INTEGRATIONS_FILE } from "./integrations-store.ts";

describe("IntegrationsStore", () => {
  it("seals the token at rest and returns it only in-process", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-integrations-store-"));
    const store = new IntegrationsStore(dir);
    expect(store.vercelToken()).toBeNull();
    store.setVercel("vercel-token-value", { id: "u1", username: "santo" });
    expect(store.vercelToken()).toBe("vercel-token-value");
    expect(store.vercelUser()?.username).toBe("santo");
    const onDisk = readFileSync(join(dir, INTEGRATIONS_FILE));
    expect(onDisk.includes("vercel-token-value")).toBe(false);
    expect(onDisk.includes("santo")).toBe(false);
    const again = new IntegrationsStore(dir);
    expect(again.vercelToken()).toBe("vercel-token-value");
    again.clearVercel();
    expect(again.vercelToken()).toBeNull();
    expect(new IntegrationsStore(dir).vercelToken()).toBeNull();
  });

  it("keeps the GitHub PAT separate from the Vercel token", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-integrations-store-"));
    const store = new IntegrationsStore(dir);
    store.setVercel("v-token", { id: "u1", username: "santo" });
    store.setGithubPat("ghp_pat-value");
    expect(store.githubPat()).toBe("ghp_pat-value");
    expect(store.vercelToken()).toBe("v-token");
    store.clearGithubPat();
    expect(store.githubPat()).toBeNull();
    expect(store.vercelToken()).toBe("v-token");
  });
});
