import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { createWorkspaceAccess, describeEdition, editionForMembers, editionForSettings, editionStatus, enterpriseLayerDirs, entitled, hostedWorkspaceConfiguration, hostedWorkspaceConfigured, licenseWarning, sharedWorkspaceFullAccessConfigured, loadEnterpriseLayer } from "./edition.ts";
import { SessionRegistry } from "./sessions.ts";

const dirs: string[] = [];
afterEach(async () => {
  await loadEnterpriseLayer({ licenseKey: "" });
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("open-source edition", () => {
  it("requires an explicit operator policy on a complete portal-managed non-desktop workspace", () => {
    const env = { SANREMES_ADMIN_URL: "https://admin.example.test", SANREMES_ADMIN_WORKSPACE: "acme", SANREMES_PUBLIC_URL: "https://acme.example.test",
      SANREMES_ADMIN_MEMBERSHIP: "portal", SANREMES_SHARED_WORKSPACE_FULL_ACCESS: "1" };
    expect(sharedWorkspaceFullAccessConfigured(env)).toBe(true);
    for (const patch of [
      { SANREMES_SHARED_WORKSPACE_FULL_ACCESS: undefined }, { SANREMES_SHARED_WORKSPACE_FULL_ACCESS: "true" },
      { SANREMES_DESKTOP_PARENT: "1" }, { SANREMES_ADMIN_MEMBERSHIP: "local" }, { SANREMES_ADMIN_MEMBERSHIP: undefined },
      { SANREMES_ADMIN_URL: "http://admin.example.test" }, { SANREMES_PUBLIC_URL: "" }, { SANREMES_ADMIN_WORKSPACE: "" },
    ]) expect(sharedWorkspaceFullAccessConfigured({ ...env, ...patch })).toBe(false);
    expect(sharedWorkspaceFullAccessConfigured({ SANREMES_SHARED_WORKSPACE_FULL_ACCESS: "1" })).toBe(false);
  });

  it("does not create a hosted bridge unless opted in, and marks partial configuration as hosted", () => {
    expect(hostedWorkspaceConfigured({})).toBe(false);
    expect(hostedWorkspaceConfigured({ SANREMES_PUBLIC_URL: "https://legacy.example.test" })).toBe(false);
    expect(hostedWorkspaceConfigured({ SANREMES_ADMIN_URL: "" })).toBe(true);
    expect(hostedWorkspaceConfigured({ SANREMES_ADMIN_WORKSPACE: "acme" })).toBe(true);
    expect(hostedWorkspaceConfigured({ SANREMES_ADMIN_MEMBERSHIP: "portal" })).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), "sanremes-edition-"));
    dirs.push(dir);
    const sessions = new SessionRegistry({ file: join(dir, "sessions.json") });
    expect(createWorkspaceAccess({ sessions, cookieName: "session", closeSessionStreams() {}, env: {} })).toBeNull();
    expect(createWorkspaceAccess({ sessions, cookieName: "session", closeSessionStreams() {}, env: { SANREMES_ADMIN_WORKSPACE: "acme" } })).toBeNull();
  });

  it("requires complete valid hosted configuration before opting into portal membership", () => {
    const env = { SANREMES_ADMIN_URL: "https://admin.example.test", SANREMES_ADMIN_WORKSPACE: "acme", SANREMES_PUBLIC_URL: "https://acme.example.test" };
    expect(hostedWorkspaceConfiguration(env)?.portalMembership).toBe(false);
    expect(hostedWorkspaceConfiguration({ ...env, SANREMES_ADMIN_MEMBERSHIP: "portal" })?.portalMembership).toBe(true);
    expect(hostedWorkspaceConfiguration({ ...env, SANREMES_ADMIN_MEMBERSHIP: "local" })?.portalMembership).toBe(false);
    for (const patch of [{ SANREMES_ADMIN_URL: "" }, { SANREMES_PUBLIC_URL: "http://acme.example.test" }, { SANREMES_ADMIN_WORKSPACE: "" }, { SANREMES_ADMIN_MEMBERSHIP: "PORTAL" }]) {
      expect(hostedWorkspaceConfiguration({ ...env, SANREMES_ADMIN_MEMBERSHIP: "portal", ...patch })).toBeNull();
    }
  });

  it("is the open-source edition, and says so if a key was set anyway", async () => {
    expect(await loadEnterpriseLayer({ licenseKey: undefined })).toEqual({ edition: "oss", features: [] });
    const status = await loadEnterpriseLayer({ licenseKey: "sanremes1.x.y" });
    expect(status.edition).toBe("oss");
    expect(status.notice).toContain("SANREMES_LICENSE_KEY is set but no enterprise layer exists");
    expect(entitled("whitelabel")).toBe(false);
    expect(describeEdition(status)).toContain("open-source edition (SANREMES_LICENSE_KEY is set");
    expect(editionStatus()).toEqual(status);
    expect(licenseWarning(status)).toBeNull();
    expect(editionForSettings(status)).toEqual({ edition: "oss", features: [] });
    expect(editionForMembers({ ...status, expiresInDays: 5, graceEndsAt: "2027-01-08" })).toEqual({ edition: "oss", features: [] });
  });

  it("names every place it looked when a key is set but no layer exists", async () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-layout-"));
    dirs.push(root);
    const serverRoot = join(root, "dist-server");
    expect(enterpriseLayerDirs({}, serverRoot)).toEqual([join(root, "enterprise"), join(serverRoot, "enterprise")]);
    expect(enterpriseLayerDirs({ SANREMES_ENTERPRISE_DIR: "/opt/layer" }, serverRoot)).toEqual(["/opt/layer"]);
    const none = await loadEnterpriseLayer({ env: {}, serverRoot, licenseKey: "k" });
    expect(none.notice).toBe(`SANREMES_LICENSE_KEY is set but no enterprise layer exists at ${join(root, "enterprise")} or ${join(serverRoot, "enterprise")}`);
    const explicit = join(root, "elsewhere");
    expect((await loadEnterpriseLayer({ env: { SANREMES_ENTERPRISE_DIR: explicit }, serverRoot, licenseKey: "k" })).notice)
      .toBe(`SANREMES_LICENSE_KEY is set but no enterprise layer exists at ${explicit}`);
  });

  it("grants no feature to anyone", () => {
    expect(entitled("admin")).toBe(false);
    expect(entitled("billing")).toBe(false);
    expect(describeEdition({ edition: "oss", features: [] })).toBe("sanremes open-source edition");
    expect(licenseWarning({ edition: "oss", features: [] })).toBeNull();
  });
});
