import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTOCOMPLETE_DEBOUNCE_MS,
  completionMessages,
  createDirectCompletionProvider,
  InlineCompletionEngine,
  MAX_AUTOCOMPLETE_PREFIX_CHARS,
  MAX_AUTOCOMPLETE_SUFFIX_CHARS,
  type AutocompleteProvider,
  type AutocompleteRequest,
} from "./autocomplete";
import { directTextContent } from "./directApi";

const request = (prefix: string, suffix = ""): AutocompleteRequest => ({
  prefix,
  suffix,
  filePath: "src/app.ts",
  languageId: "typescript",
});

function fakeProvider(text: string, seen: AutocompleteRequest[] = []): AutocompleteProvider & { calls: number } {
  const provider = {
    calls: 0,
    async complete(req: AutocompleteRequest, signal: AbortSignal): Promise<string | null> {
      provider.calls += 1;
      seen.push(req);
      if (signal.aborted) return null;
      return text;
    },
  };
  return provider;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("autocomplete: debounces keystrokes and returns the provider's short completion", async () => {
  const provider = fakeProvider("toString();");
  const engine = new InlineCompletionEngine(provider, { debounceMs: 10 });
  const first = engine.requestCompletion(request("foo."));
  const second = engine.requestCompletion(request("foo.to"));
  assert.deepEqual(await first, { status: "empty" });
  assert.deepEqual(await second, { status: "ok", text: "toString();" });
  assert.equal(provider.calls, 1);
});

test("autocomplete: caches by prefix — the same prefix never calls the provider twice", async () => {
  const provider = fakeProvider("bar();");
  const engine = new InlineCompletionEngine(provider, { debounceMs: 5 });
  assert.deepEqual(await engine.requestCompletion(request("foo.")), { status: "ok", text: "bar();" });
  assert.deepEqual(await engine.requestCompletion(request("foo.")), { status: "ok", text: "bar();" });
  assert.equal(provider.calls, 1);
});

test("autocomplete: never sends the whole file — prefix and suffix are capped", async () => {
  const seen: AutocompleteRequest[] = [];
  const provider = fakeProvider("x", seen);
  const engine = new InlineCompletionEngine(provider, { debounceMs: 5 });
  await engine.requestCompletion(request("a".repeat(5000), "b".repeat(5000)));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].prefix.length, MAX_AUTOCOMPLETE_PREFIX_CHARS);
  assert.equal(seen[0].suffix.length, MAX_AUTOCOMPLETE_SUFFIX_CHARS);
  assert.equal(seen[0].prefix, "a".repeat(MAX_AUTOCOMPLETE_PREFIX_CHARS));
});

test("autocomplete: aborts the in-flight request when the person keeps typing", async () => {
  let aborted = false;
  const provider: AutocompleteProvider = {
    complete(_req, signal) {
      return new Promise<string | null>((resolve) => {
        signal.addEventListener("abort", () => {
          aborted = true;
          resolve(null);
        });
        setTimeout(() => resolve("slow();"), 200);
      });
    },
  };
  const engine = new InlineCompletionEngine(provider, { debounceMs: 5 });
  const first = engine.requestCompletion(request("foo."));
  await sleep(30);
  const second = engine.requestCompletion(request("foo.b"));
  assert.equal(aborted, true);
  assert.deepEqual(await first, { status: "empty" });
  assert.deepEqual(await second, { status: "ok", text: "slow();" });
});

test("autocomplete: completions are capped to a few short lines", async () => {
  const long = ["line1();", "line2();", "line3();", "line4();", "line5();"].join("\n");
  const engine = new InlineCompletionEngine(fakeProvider(long), { debounceMs: 5 });
  const result = await engine.requestCompletion(request("foo."));
  assert.deepEqual(result, { status: "ok", text: "line1();\nline2();\nline3();" });
});

test("autocomplete: no provider means a plain unavailable answer, never a network call", async () => {
  const engine = new InlineCompletionEngine(null);
  assert.deepEqual(await engine.requestCompletion(request("foo.")), {
    status: "unavailable",
    reason: "Inline autocomplete needs a Direct provider with a key — set one up in Direct chat first, then turn autocomplete on.",
  });
});

test("autocomplete: a failing provider degrades to unavailable", async () => {
  const failing: AutocompleteProvider = {
    complete: async () => {
      throw new Error("boom");
    },
  };
  const engine = new InlineCompletionEngine(failing, { debounceMs: 5 });
  assert.deepEqual(await engine.requestCompletion(request("foo.")), {
    status: "unavailable",
    reason: "The completion provider did not answer. Check the Direct provider key and try again.",
  });
});

test("autocomplete: the Direct provider gets a completion-only prompt, not a chat prompt", () => {
  const messages = completionMessages(request("const x = ", ";"));
  assert.equal(messages[0].role, "system");
  assert.match(directTextContent(messages[0]), /only the code that continues at the cursor/);
  assert.match(directTextContent(messages[1]), /<cursor>/);
  assert.match(directTextContent(messages[1]), /const x = /);
});

test("autocomplete: a Direct completion provider can be built from a Direct config", () => {
  const provider = createDirectCompletionProvider({ provider: "groq", model: "openai/gpt-oss-20b", key: "gsk_test" });
  assert.equal(typeof provider.complete, "function");
});

test("autocomplete: dispose stops a pending request", async () => {
  const provider = fakeProvider("x");
  const engine = new InlineCompletionEngine(provider, { debounceMs: AUTOCOMPLETE_DEBOUNCE_MS });
  const pending = engine.requestCompletion(request("foo."));
  engine.dispose();
  assert.deepEqual(await pending, { status: "empty" });
  assert.equal(provider.calls, 0);
});
