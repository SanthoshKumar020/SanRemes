/** The air-gapped profile: local providers pass, everything that leaves the machine is blocked with a plain message. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  AIRGAP_FLAG,
  AIRGAP_LOCAL_PROVIDERS,
  airgapAllowedProviders,
  airgapAllowsProvider,
  airgapBlockReason,
  airgapFlag,
  isLocalEndpoint,
  isLocalProvider,
  localEndpointError,
  parseAirgapProfile,
} from "./airgap";

describe("air-gap profile", () => {
  test("off allows every provider; on allows only the local ones", () => {
    const off = { enabled: false };
    const on = { enabled: true };
    for (const provider of ["groq", "gemini", "openai", "anthropic", "deepseek", "xai", "mistral", "copilot", "bot"]) {
      assert.equal(airgapAllowsProvider(off, provider), true);
      assert.equal(airgapAllowsProvider(on, provider), false);
    }
    for (const provider of AIRGAP_LOCAL_PROVIDERS) {
      assert.equal(isLocalProvider(provider), true);
      assert.equal(airgapAllowsProvider(on, provider), true);
      assert.equal(airgapBlockReason(on, provider), null);
    }
    assert.equal(isLocalProvider("groq"), false);
  });

  test("blocked providers get a plain message naming where the work would go", () => {
    const on = { enabled: true };
    assert.ok(airgapBlockReason(on, "groq")!.includes("groq"));
    assert.ok(airgapBlockReason(on, "bot")!.includes("Bot API mode"));
    assert.ok(airgapBlockReason(on, "copilot")!.includes("GitHub"));
    assert.ok(airgapBlockReason(on, "groq")!.includes("Ollama"));
    assert.equal(airgapBlockReason({ enabled: false }, "groq"), null);
  });

  test("filtering keeps the order and the flag shows only when air-gap is on", () => {
    const providers = [{ id: "groq" }, { id: "ollama" }, { id: "copilot" }, { id: "lmstudio" }];
    assert.deepEqual(airgapAllowedProviders({ enabled: true }, providers), [{ id: "ollama" }, { id: "lmstudio" }]);
    assert.deepEqual(airgapAllowedProviders({ enabled: false }, providers), providers);
    assert.equal(airgapFlag({ enabled: true }), AIRGAP_FLAG);
    assert.equal(airgapFlag({ enabled: true }), "Local only — nothing leaves this machine");
    assert.equal(airgapFlag({ enabled: false }), null);
  });

  test("a stored setting that is not a boolean fails closed to off", () => {
    assert.deepEqual(parseAirgapProfile(true), { enabled: true });
    assert.deepEqual(parseAirgapProfile("yes"), { enabled: false });
    assert.deepEqual(parseAirgapProfile(undefined), { enabled: false });
  });

  test("a local endpoint must point at this machine", () => {
    for (const url of ["http://127.0.0.1:11434", "http://localhost:1234", "https://localhost:8080", "http://app.localhost:11434", "http://[::1]:11434"]) {
      assert.equal(isLocalEndpoint(url), true, url);
      assert.equal(localEndpointError(url), null, url);
    }
    for (const url of ["http://192.168.1.5:11434", "https://ollama.example.com", "http://example.com:11434"]) {
      assert.equal(isLocalEndpoint(url), false, url);
      assert.ok(localEndpointError(url)!.includes("this machine"), url);
    }
    assert.equal(isLocalEndpoint("not a url"), false);
    assert.ok(localEndpointError("not a url")!.includes("not a URL"));
    assert.ok(localEndpointError("")!.includes("needs a URL"));
    assert.ok(localEndpointError("ftp://localhost")!.includes("http or https"));
  });
});
