import { describe, expect, it } from "vitest";

import { withCacheBreakpoints } from "./openai-compat.ts";

const text = (text: string) => ({ type: "text", text });
const image = { type: "image_url", image_url: { url: "data:image/png;base64,aaa" } };

describe("withCacheBreakpoints", () => {
  it("marks the system prompt and the last stable text block, leaving the screenshot uncached", () => {
    const messages = [
      { role: "system", content: "Be helpful." },
      { role: "user", content: "Open the settings page." },
      { role: "assistant", content: null, tool_calls: [] },
      { role: "tool", tool_call_id: "c1", content: JSON.stringify({ ok: true, result: "Clicked." }) },
      { role: "user", content: [text("Screenshot result from tool call c1:"), image] },
    ];
    const marked = withCacheBreakpoints(messages) as Array<{ content: unknown }>;
    expect(marked[0]?.content).toEqual([{ ...text("Be helpful."), cache_control: { type: "ephemeral" } }]);
    expect(marked[3]?.content).toEqual([{ ...text(JSON.stringify({ ok: true, result: "Clicked." })), cache_control: { type: "ephemeral" } }]);
    expect(marked[4]?.content).toEqual([text("Screenshot result from tool call c1:"), image]);
  });

  it("marks the query itself when no screenshot follows it", () => {
    const messages = [
      { role: "system", content: "Be helpful." },
      { role: "user", content: "What is on the page?" },
    ];
    const marked = withCacheBreakpoints(messages) as Array<{ content: unknown }>;
    expect(marked[1]?.content).toEqual([{ ...text("What is on the page?"), cache_control: { type: "ephemeral" } }]);
  });

  it("marks the last text part of a text-only array message", () => {
    const messages = [
      { role: "system", content: "Be helpful." },
      { role: "user", content: [text("Part one."), text("Part two.")] },
    ];
    const marked = withCacheBreakpoints(messages) as Array<{ content: unknown }>;
    expect(marked[1]?.content).toEqual([text("Part one."), { ...text("Part two."), cache_control: { type: "ephemeral" } }]);
  });

  it("never marks a text part inside an image-bearing message, or the image would cache too", () => {
    const messages = [
      { role: "system", content: "Be helpful." },
      { role: "user", content: [text("Look at this:"), image, text("What is it?")] },
    ];
    const marked = withCacheBreakpoints(messages) as Array<{ content: unknown }>;
    expect(marked[1]?.content).toEqual([text("Look at this:"), image, text("What is it?")]);
  });

  it("marks only the system prompt when every later message carries an image", () => {
    const messages = [
      { role: "system", content: "Be helpful." },
      { role: "user", content: [image] },
    ];
    const marked = withCacheBreakpoints(messages) as Array<{ content: unknown }>;
    expect(marked[0]?.content).toEqual([{ ...text("Be helpful."), cache_control: { type: "ephemeral" } }]);
    expect(marked[1]?.content).toEqual([image]);
  });

  it("leaves messages without a string system prompt untouched", () => {
    const messages = [{ role: "user", content: "Hello." }];
    expect(withCacheBreakpoints(messages)).toBe(messages);
    const parts = [{ role: "system", content: [text("Be helpful.")] }];
    expect(withCacheBreakpoints(parts)).toBe(parts);
  });
});
