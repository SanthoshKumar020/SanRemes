import assert from "node:assert/strict";
import test from "node:test";
import {
  COPILOT_INSTALL_HINT,
  CopilotError,
  listCopilotModels,
  lmAvailable,
  probeCopilot,
  sendCopilotMessage,
  type CopilotModel,
  type LanguageModelApi,
} from "./copilotChat";

function fakeModel(id: string, fragments: string[], error?: unknown): CopilotModel {
  return {
    id,
    name: `Test ${id}`,
    family: id,
    sendRequest: async () => {
      if (error) throw error;
      return {
        text: (async function* (): AsyncGenerator<string> {
          for (const fragment of fragments) yield fragment;
        })(),
      };
    },
  };
}

function fakeLm(models: CopilotModel[]): LanguageModelApi {
  return {
    selectChatModels: async (selector) => {
      assert.equal(selector?.vendor, "copilot");
      return models;
    },
  };
}

test("lmAvailable is true only when selectChatModels is a function", () => {
  assert.equal(lmAvailable({ selectChatModels: async () => [] }), true);
  assert.equal(lmAvailable({}), false);
  assert.equal(lmAvailable(undefined), false);
  assert.equal(lmAvailable(null), false);
});

test("listCopilotModels maps id, name and family", async () => {
  const lm = fakeLm([fakeModel("gpt-4.1", ["x"]), fakeModel("gpt-5", ["y"])]);
  assert.deepEqual(await listCopilotModels(lm), [
    { id: "gpt-4.1", name: "Test gpt-4.1", family: "gpt-4.1" },
    { id: "gpt-5", name: "Test gpt-5", family: "gpt-5" },
  ]);
});

test("sendCopilotMessage assembles streamed fragments in order", async () => {
  const lm = fakeLm([fakeModel("gpt-4.1", ["Hello ", "from ", "Copilot."])]);
  const reply = await sendCopilotMessage(lm, "gpt-4.1", [{ role: "user", content: "Hi" }]);
  assert.equal(reply, "Hello from Copilot.");
});

test("sendCopilotMessage picks the stored model and falls back to the first", async () => {
  const lm: LanguageModelApi = {
    selectChatModels: async () => [fakeModel("gpt-4.1", ["first"]), fakeModel("gpt-5", ["second"])],
  };
  assert.equal(await sendCopilotMessage(lm, "gpt-5", [{ role: "user", content: "Hi" }]), "second");
  assert.equal(await sendCopilotMessage(lm, "gone", [{ role: "user", content: "Hi" }]), "first");
  assert.equal(await sendCopilotMessage(lm, undefined, [{ role: "user", content: "Hi" }]), "first");
});

test("sendCopilotMessage passes the caller's messages through", async () => {
  let passed: readonly unknown[] | undefined;
  const model: CopilotModel = {
    id: "gpt-4.1",
    name: "Test",
    family: "gpt-4.1",
    sendRequest: async (messages) => {
      passed = messages;
      return { text: (async function* () { yield "ok"; })() };
    },
  };
  const messages = [{ role: "user", content: "Hi" }];
  await sendCopilotMessage(fakeLm([model]), "gpt-4.1", messages);
  assert.deepEqual(passed, messages);
});

test("sendCopilotMessage with no models throws no_models", async () => {
  const lm = fakeLm([]);
  await assert.rejects(sendCopilotMessage(lm, undefined, []), (error: unknown) => error instanceof CopilotError && error.code === "no_models");
});

test("sendCopilotMessage maps Blocked and NoPermissions", async () => {
  const blocked = Object.assign(new Error("quota"), { code: "Blocked" });
  const lmBlocked = fakeLm([fakeModel("gpt-4.1", [], blocked)]);
  await assert.rejects(sendCopilotMessage(lmBlocked, "gpt-4.1", []), (error: unknown) => error instanceof CopilotError && error.code === "blocked");
  const denied = Object.assign(new Error("consent"), { code: "NoPermissions" });
  const lmDenied = fakeLm([fakeModel("gpt-4.1", [], denied)]);
  await assert.rejects(sendCopilotMessage(lmDenied, "gpt-4.1", []), (error: unknown) => error instanceof CopilotError && error.code === "unavailable");
});

test("sendCopilotMessage maps a mid-stream failure", async () => {
  const model: CopilotModel = {
    id: "gpt-4.1",
    name: "Test",
    family: "gpt-4.1",
    sendRequest: async () => ({
      text: (async function* (): AsyncGenerator<string> {
        yield "part ";
        throw Object.assign(new Error("cut off"), { code: "Blocked" });
      })(),
    }),
  };
  await assert.rejects(sendCopilotMessage(fakeLm([model]), "gpt-4.1", []), (error: unknown) => error instanceof CopilotError && error.code === "blocked");
});

test("probeCopilot: ok with the first model, no_models when empty", async () => {
  const lm = fakeLm([fakeModel("gpt-4.1", ["OK"])]);
  const ok = await probeCopilot(lm, [{ role: "user", content: "Reply with OK" }]);
  assert.deepEqual(ok, { ok: true, model: { id: "gpt-4.1", name: "Test gpt-4.1", family: "gpt-4.1" } });
  const empty = await probeCopilot(fakeLm([]), [{ role: "user", content: "Reply with OK" }]);
  assert.equal(empty.ok, false);
  if (!empty.ok) {
    assert.equal(empty.code, "no_models");
    assert.match(empty.message, /Copilot Chat/);
  }
  assert.match(COPILOT_INSTALL_HINT, /Copilot Chat/);
});

test("sendCopilotMessage reports progress per fragment without changing the reply", async () => {
  const lm = fakeLm([fakeModel("gpt-4.1", ["Hello ", "from ", "Copilot."])]);
  const progress: Array<{ elapsedMs: number; chars: number }> = [];
  const reply = await sendCopilotMessage(lm, "gpt-4.1", [{ role: "user", content: "Hi" }], undefined, {
    onProgress: (update) => progress.push(update),
  });
  assert.equal(reply, "Hello from Copilot.");
  assert.deepEqual(
    progress.map((update) => update.chars),
    [6, 11, 19],
  );
  for (const update of progress) assert.ok(update.elapsedMs >= 0);
});

test("sendCopilotMessage without onProgress behaves exactly as before", async () => {
  const lm = fakeLm([fakeModel("gpt-4.1", ["ok"])]);
  assert.equal(await sendCopilotMessage(lm, "gpt-4.1", [{ role: "user", content: "Hi" }]), "ok");
});
