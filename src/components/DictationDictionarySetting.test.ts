// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { readDictationDictionary } from "@/lib/dictation-dictionary";
import { DictationDictionarySetting } from "./DictationDictionarySetting";

let host: HTMLDivElement;
let root: Root;

const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
const show = async () => { await act(async () => { root.render(createElement(DictationDictionarySetting)); }); await settle(); };

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("DictationDictionarySetting", () => {
  it("starts empty, saves typed lines, and shows the count", async () => {
    await show();
    expect(host.textContent).toContain("0 words saved");
    const area = host.querySelector<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "cube cuddle => kubectl\n");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = [...host.querySelectorAll("button")].find((button) => button.textContent === "Save")!;
    await act(async () => { save.click(); });
    await settle();
    expect(readDictationDictionary()).toEqual([{ spoken: "cube cuddle", written: "kubectl" }]);
    expect(host.textContent).toContain("1 words saved");
  });

  it("loads what was saved before", async () => {
    localStorage.setItem("sanremes.dictation-dictionary.v1", JSON.stringify([{ spoken: "dot env", written: ".env" }]));
    await show();
    expect(host.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("dot env => .env");
  });
});
