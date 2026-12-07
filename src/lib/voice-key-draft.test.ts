import { describe, expect, it } from "vitest";

import { voiceKeyDraftValue } from "./voice-key-draft";

describe("voice credential drafts", () => {
  it("hides an unsaved key when another client changes providers", () => {
    const draft = { provider: "fish" as const, value: "fish-secret" };

    expect(voiceKeyDraftValue(draft, "fish")).toBe("fish-secret");
    expect(voiceKeyDraftValue(draft, "gemini")).toBe("");
  });
});
