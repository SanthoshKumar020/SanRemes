// A bot takes an OmniRoute Combo name on a local gateway without the catalog check: the Combo is
// resolved by the gateway, not by SanRemes, so the name is accepted free-form. The catalog is only
// demanded when the request asks for it, and then the Combo name is refused as not offered.
import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { launchVerificationServer, type VerificationServer } from "../scripts/control-sanremes.ts";

let fixture: VerificationServer;
const owner = randomBytes(32).toString("base64url");

const api = async (method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
  const response = await fetch(`${fixture.info.url}${path}`, {
    method,
    headers: { "content-type": "application/json", "x-sanremes-desktop-owner": owner, origin: fixture.info.url },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) as any : null };
};

beforeAll(async () => {
  // The launcher's own starter rename carries no auth of its own: the owner header rides on every
  // fetch while the fixture starts, as in the login e2e test.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init = {}) => realFetch(input, {
    ...init,
    headers: { ...Object.fromEntries(new Headers(init.headers)), "x-sanremes-desktop-owner": owner },
  });
  try {
    fixture = await launchVerificationServer({ ...process.env, SANREMES_TEST_DESKTOP_OWNER_TOKEN: owner });
  } finally {
    globalThis.fetch = realFetch;
  }
}, 120_000);

afterAll(async () => {
  await fixture?.close();
});

describe("OmniRoute Combo models on a bot", () => {
  it("accepts Combo names free-form, and refuses them only when the catalog is demanded", async () => {
    const added = await api("POST", "/api/instances/openai-compat", {
      displayName: "OmniRoute", url: "http://localhost:20128/v1", key: "fixture-omniroute-key",
    });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    const instanceId = added.body.instanceId as string;
    const created: string[] = [];
    try {
      for (const model of ["auto/best-free", "free-fallback"]) {
        const bot = await api("POST", "/api/bots", {
          name: `Combo ${model}`, useDefaults: false, modelSelection: { instanceId, model },
        });
        expect(bot.status, JSON.stringify(bot.body)).toBe(201);
        expect(bot.body.bot.modelSelection).toMatchObject({ instanceId, model });
        created.push(bot.body.bot.id as string);
      }
      const gated = await api("POST", "/api/bots", {
        name: "Combo gated", useDefaults: false,
        modelSelection: { instanceId, model: "auto/best-free" }, requireAvailableModel: true,
      });
      expect(gated.status).toBe(400);
      expect(gated.body.error).toMatch(/is not offered by instance/);
    } finally {
      for (const id of created) {
        await api("POST", `/api/bots/${id}/interrupt`, {}).catch(() => undefined);
        await api("DELETE", `/api/bots/${id}`).catch(() => undefined);
      }
    }
  }, 120_000);
});
