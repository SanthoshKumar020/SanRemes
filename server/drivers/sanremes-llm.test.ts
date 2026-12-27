import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import type { ProviderInstance } from "../contracts.ts";
import { selectDefaultModelSelection, type SelectableInstance } from "../default-model-selection.ts";
import { BUILT_IN_DRIVERS } from "./builtIn.ts";
import {
  probeSanRemesLlm,
  SanRemesLlmDriver,
  sanRemesLlmSetupReason,
  SANREMES_LLM_MODEL,
} from "./sanremes-llm.ts";

describe("SanRemes LLM provider", () => {
  let server: Server | undefined;
  let instances: ProviderInstance[] = [];

  afterEach(async () => {
    await Promise.all(instances.map((instance) => instance.dispose()));
    instances = [];
    server?.closeAllConnections();
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  const listen = async (healthy: boolean) => {
    server = createServer((req, res) => {
      if (req.url === "/health") {
        res.writeHead(healthy ? 200 : 500, { "content-type": "application/json" });
        res.end(JSON.stringify(healthy ? { status: "ok", model: SANREMES_LLM_MODEL } : { status: "down" }));
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("fixture address missing");
    return `http://127.0.0.1:${address.port}/v1`;
  };

  const create = async (url: string) => {
    const instance = await SanRemesLlmDriver.create({
      instanceId: "sanremesLlm", displayName: "SanRemes LLM (Free, Local)", enabled: true,
      config: SanRemesLlmDriver.decodeConfig({ url, autoStart: false }), environment: {},
    });
    instances.push(instance);
    return instance;
  };

  it("is registered as a built-in free local driver with no key", () => {
    expect(BUILT_IN_DRIVERS.some((driver) => driver.driverKind === "sanremesLlm")).toBe(true);
    expect(SanRemesLlmDriver.metadata.displayName).toContain("Free, Local");
    expect(SanRemesLlmDriver.models.default).toBe(SANREMES_LLM_MODEL);
    expect(SanRemesLlmDriver.defaultConfig().url).toBe("http://127.0.0.1:8792/v1");
  });

  it("rejects a non-local endpoint", () => {
    expect(() => SanRemesLlmDriver.decodeConfig({ url: "https://example.com/v1" })).toThrow(/this computer only/);
  });

  it("is available when the local server answers /health", async () => {
    const url = await listen(true);
    expect(await probeSanRemesLlm(url)).toBe(true);
    const instance = await create(url);
    expect(await instance.snapshot()).toMatchObject({ state: "available", authenticated: true });
  });

  it("shows an honest setup state when the server is down, never a paid fallback", async () => {
    const url = await listen(false);
    const instance = await create(url);
    const snapshot = await instance.snapshot();
    expect(snapshot.state).toBe("unavailable");
    expect(snapshot.reason).toMatch(/Python 3 with numpy|downloads Python \+ numpy \(~24 MB\) automatically/);
    expect(snapshot.reason).toContain("Copilot (free)");
    expect(snapshot.reason).toContain("Nothing was sent to a paid provider");
  });

  it("discloses the one-time automatic download in the install copy", () => {
    expect(SanRemesLlmDriver.install?.signInCommand).toContain("~24 MB");
    expect(SanRemesLlmDriver.install?.signInCommand).toContain("automatically");
    expect(SanRemesLlmDriver.install?.signInCommand).toContain("No key");
  });

  it("explains a failed automatic download honestly, with the free alternatives", () => {
    const failed = sanRemesLlmSetupReason(
      { status: "failed", reason: "could not download python 3.12.8: fetch failed", retryable: true },
      true,
    );
    expect(failed).toContain("automatic one-time download");
    expect(failed).toContain("needs internet once");
    expect(failed).toContain("Copilot (free)");
    expect(failed).toContain("Groq");
    expect(failed).toContain("Nothing was sent to a paid provider");
    expect(sanRemesLlmSetupReason({ status: "idle" }, true)).toContain("~24 MB");
    expect(sanRemesLlmSetupReason({ status: "idle" }, false)).toContain("Python 3 with numpy");
  });

  it("is the default when no provider is ready, and never displaces a connected provider", () => {
    const local: SelectableInstance = {
      instanceId: "sanremesLlm", driverKind: "sanremesLlm", access: "custom",
      snapshot: { state: "available", authenticated: true },
      models: { default: SANREMES_LLM_MODEL, options: [{ id: SANREMES_LLM_MODEL, label: "SanRemes LLM v2" }] },
    };
    const groq: SelectableInstance = {
      instanceId: "groq", driverKind: "groq", access: "api",
      snapshot: { state: "available", authenticated: true },
      models: { default: "openai/gpt-oss-120b", options: [{ id: "openai/gpt-oss-120b", label: "GPT OSS 120B" }] },
    };
    const signedOutCopilot: SelectableInstance = {
      instanceId: "githubCopilot", driverKind: "copilotAgent",
      snapshot: { state: "available", authenticated: false },
      models: { default: "copilot-default", options: [{ id: "copilot-default", label: "Copilot" }] },
    };
    expect(selectDefaultModelSelection([signedOutCopilot, local]))
      .toEqual({ instanceId: "sanremesLlm", model: SANREMES_LLM_MODEL });
    expect(selectDefaultModelSelection([local, groq]))
      .toEqual({ instanceId: "groq", model: "openai/gpt-oss-120b" });
  });
});
