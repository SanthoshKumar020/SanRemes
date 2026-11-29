// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  config: { savedKeys: { fishAudioKey: { configured: true } } } as unknown,
}));
const fish = vi.hoisted(() => {
  const listeners = { line: undefined as undefined | ((line: unknown) => void), end: undefined as undefined | ((info: unknown) => void) };
  return {
    listeners,
    speechStart: vi.fn(async () => {}),
    speechStop: vi.fn(async () => {}),
    speechFinish: vi.fn(async () => {}),
    onSpeechTranscript: (cb: (line: unknown) => void) => { listeners.line = cb; return () => {}; },
    onSpeechEnd: (cb: (info: unknown) => void) => { listeners.end = cb; return () => {}; },
  };
});
vi.mock("./fish-speech", () => ({ fishSpeech: fish }));
vi.mock("@/state/store", () => ({ useStore: () => ({ state: { config: fixture.config } }) }));
vi.mock("@/components/DesktopCapabilities", async () => {
  const { initialDesktopCapabilities } = await import("./desktop");
  const capabilities = { ...initialDesktopCapabilities(), dictation: { available: true, engine: "fish-audio", onDevice: false } };
  return { useDesktopCapabilities: () => ({ capabilities, ready: true }) };
});

import { cacheDesktopCapabilities, initialDesktopCapabilities } from "./desktop";
import { saveDictationDictionary } from "./dictation-dictionary";
import { useComposerDictation } from "./use-composer-dictation";

type Dictation = ReturnType<typeof useComposerDictation>;

describe("composer dictation at the caret", () => {
  let root: Root;
  let container: HTMLDivElement;
  let dictation: Dictation;
  let typed: string[];
  let carets: number[];
  let currentText: string;
  let Probe: () => null;

  beforeEach(() => {
    cacheDesktopCapabilities({ ...initialDesktopCapabilities(), dictation: { available: true, engine: "fish-audio", onDevice: false } });
    fixture.config = { savedKeys: { fishAudioKey: { configured: true } } };
    typed = [];
    carets = [];
    currentText = "hello world";
    vi.clearAllMocks();
    localStorage.clear();
    // Stable across re-renders, as the composer's editText is: a new onText identity would re-run the hook's
    // recording effect and its guard would mistake the first insertion for a manual edit.
    const onText = (text: string) => { typed.push(text); currentText = text; };
    const onCaret = (at: number) => carets.push(at);
    const caretAt = () => 5;
    Probe = () => {
      dictation = useComposerDictation({ draftId: "d", text: currentText, onText, caretAt, onCaret });
      return null;
    };
    container = document.createElement("div");
    root = createRoot(container);
    flushSync(() => root.render(createElement(Probe)));
  });

  afterEach(() => {
    flushSync(() => root.unmount());
    cacheDesktopCapabilities(initialDesktopCapabilities());
    localStorage.clear();
  });

  const toggle = () => flushSync(() => dictation.toggle());
  const hear = (text: string) => {
    flushSync(() => fish.listeners.line!({ partial: false, text }));
    // The composer re-renders with the new draft, so the hook's manual-edit guard sees its own insertion.
    flushSync(() => root.render(createElement(Probe)));
  };
  const end = () => flushSync(() => fish.listeners.end!({ code: 0, reason: "completed" }));

  it("inserts the heard line where the caret was when dictation started", () => {
    toggle();
    hear("brave new");
    expect(typed).toEqual(["hello brave new world"]);
    expect(carets).toEqual([15]);
    end();
  });

  it("rebuilds from the starting text when a later line carries the whole transcript so far", () => {
    toggle();
    hear("first");
    hear("first second");
    expect(typed).toEqual(["hello first world", "hello first second world"]);
    end();
  });

  it("spells the dictionary's words right", () => {
    saveDictationDictionary([{ spoken: "cube cuddle", written: "kubectl" }]);
    toggle();
    hear("deploy with cube cuddle");
    expect(typed).toEqual(["hello deploy with kubectl world"]);
    end();
  });
});
