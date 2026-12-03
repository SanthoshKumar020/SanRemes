import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { context, dataFolder } from "../../testing/doctor-folders.ts";
import { providerCheck } from "./provider.ts";

const config = (data: string, value: unknown) => writeFileSync(join(data, "config.json"), JSON.stringify(value));
/** The environment the check sees, empty unless the test says otherwise: a key in the runner's shell must not leak in. */
const check = (env: NodeJS.ProcessEnv = {}) => providerCheck({ env });

describe("provider check", () => {
  it("is ok with no settings yet, and with a saved default model", () => {
    const data = dataFolder();
    expect(check().check(context(data))).toMatchObject({ status: "ok", summary: "Not there yet." });
    config(data, { defaultModelSelection: { instanceId: "groq", model: "llama-3.3-70b" } });
    const finding = check().check(context(data));
    expect(finding).toMatchObject({ status: "ok" });
    expect(finding.summary).toContain("groq / llama-3.3-70b");
  });

  it("is ok with the new-bot default when no app default is saved", () => {
    const data = dataFolder();
    config(data, { newBotDefaults: { profile: { modelSelection: { instanceId: "copilotAgent", model: "gpt-5" } } } });
    expect(check().check(context(data))).toMatchObject({ status: "ok" });
  });

  it("is ok with a provider key and no saved default, never quoting the key", () => {
    const data = dataFolder();
    config(data, { groq: { key: "gsk-test-key" } });
    const finding = check().check(context(data));
    expect(finding).toMatchObject({ status: "ok" });
    expect(JSON.stringify(finding)).not.toContain("gsk-test-key");
  });

  it("is ok with a key from the environment, never quoting it", () => {
    const data = dataFolder();
    config(data, {});
    const finding = check({ SANREMES_GROQ_API_KEY: "gsk-test-key" }).check(context(data));
    expect(finding).toMatchObject({ status: "ok" });
    expect(JSON.stringify(finding)).not.toContain("gsk-test-key");
  });

  it("is ok with an OpenCode provider key, a custom endpoint, and an instance with driver configuration", () => {
    const data = dataFolder();
    config(data, { opencodeGo: { providerKeys: { ANTHROPIC_API_KEY: "sk-ant-test" } } });
    expect(check().check(context(data))).toMatchObject({ status: "ok" });
    config(data, { instances: { local: { access: "custom" } } });
    expect(check().check(context(data))).toMatchObject({ status: "ok" });
    config(data, { instances: { claude: { config: { cli: "/usr/local/bin/claude" } } } });
    expect(check().check(context(data))).toMatchObject({ status: "ok" });
  });

  it("fails with no provider at all, and points at Connect an AI", () => {
    const data = dataFolder();
    config(data, {});
    const finding = check().check(context(data));
    expect(finding).toMatchObject({ status: "problem" });
    expect(finding.fixable).toBeFalsy();
    expect(finding.instruction).toContain("Connect an AI in Settings → AI models → Providers");
  });

  it("fails when the saved default names an instance that is hidden or switched off", () => {
    const data = dataFolder();
    config(data, { defaultModelSelection: { instanceId: "groq", model: "llama-3.3-70b" }, instances: { groq: { hidden: true } } });
    expect(check().check(context(data))).toMatchObject({ status: "problem" });
    config(data, { defaultModelSelection: { instanceId: "groq", model: "llama-3.3-70b" }, instances: { groq: { enabled: false } } });
    expect(check().check(context(data))).toMatchObject({ status: "problem" });
  });

  it("is ok when a key is set even though the saved default is switched off", () => {
    const data = dataFolder();
    config(data, { defaultModelSelection: { instanceId: "groq", model: "llama-3.3-70b" }, instances: { groq: { enabled: false } }, anthropic: { key: "sk-ant-test" } });
    expect(check().check(context(data))).toMatchObject({ status: "ok" });
  });

  it("does not count a bare on/off switch or an empty driver configuration as configured", () => {
    const data = dataFolder();
    config(data, { instances: { groq: { enabled: true }, claude: { config: {} } } });
    expect(check().check(context(data))).toMatchObject({ status: "problem" });
  });

  it("fails when the settings cannot be read, and never quotes the key", () => {
    const data = dataFolder();
    writeFileSync(join(data, "config.json"), "{\"groq\":{\"key\":\"gsk-test\"");
    const invalid = check().check(context(data));
    expect(invalid).toMatchObject({ status: "problem" });
    expect(invalid.instruction).toContain("Settings file check");
    expect(JSON.stringify(invalid)).not.toContain("gsk-test");
  });
});
