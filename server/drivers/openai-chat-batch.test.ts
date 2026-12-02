import { describe, expect, it } from "vitest";

import { BATCH_SKIP_TEXT, ToolBatch } from "./openai-chat-protocol.ts";
import type { ChatContentPart, ChatImagePart } from "./chat-images.ts";

const image = (url: string): ChatImagePart => ({ type: "image_url", image_url: { url } });

describe("ToolBatch", () => {
  it("lets a browser run through while every call succeeds", () => {
    const batch = new ToolBatch();
    expect(batch.skip("agent_browser_click")).toBeUndefined();
    batch.note("agent_browser_click", true, "c1", [image("data:image/png;base64,aaa")]);
    expect(batch.skip("agent_browser_type")).toBeUndefined();
    batch.note("agent_browser_type", true, "c2", [image("data:image/png;base64,bbb")]);
    const messages: Array<{ role: string; content: string | ChatContentPart[] | null }> = [];
    batch.finish(messages);
    expect(messages).toHaveLength(1);
    const content = messages[0]?.content as ChatContentPart[];
    expect(content.filter((part) => part.type === "image_url")).toHaveLength(1);
    expect(content.at(-1)).toEqual(image("data:image/png;base64,bbb"));
    expect(JSON.stringify(content)).toContain("1 omitted");
  });

  it("skips the rest of a browser run after a failure, and lets a later non-browser call through", () => {
    const batch = new ToolBatch();
    batch.note("agent_browser_click", false, "c1");
    expect(batch.skip("agent_browser_type")).toBe(BATCH_SKIP_TEXT);
    expect(batch.skip("agent_browser_snapshot")).toBe(BATCH_SKIP_TEXT);
    expect(batch.skip("read_notes")).toBeUndefined();
    batch.note("read_notes", true, "c2");
    expect(batch.skip("agent_browser_click")).toBeUndefined();
  });

  it("keeps non-browser images while dropping earlier browser screenshots", () => {
    const batch = new ToolBatch();
    batch.note("agent_browser_click", true, "c1", [image("data:image/png;base64,aaa")]);
    batch.note("generate_image", true, "c2", [image("data:image/png;base64,gen")]);
    batch.note("agent_browser_snapshot", true, "c3", [image("data:image/png;base64,ccc")]);
    const messages: Array<{ role: string; content: string | ChatContentPart[] | null }> = [];
    batch.finish(messages);
    const content = messages[0]?.content as ChatContentPart[];
    const urls = content.filter((part): part is ChatImagePart => part.type === "image_url").map((part) => part.image_url.url);
    expect(urls).toEqual(["data:image/png;base64,gen", "data:image/png;base64,ccc"]);
  });

  it("appends nothing when no call returned an image", () => {
    const batch = new ToolBatch();
    batch.note("agent_browser_click", true, "c1");
    const messages: Array<{ role: string; content: string | ChatContentPart[] | null }> = [];
    batch.finish(messages);
    expect(messages).toHaveLength(0);
  });
});
