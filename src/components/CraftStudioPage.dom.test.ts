// @vitest-environment happy-dom
// Craft Studio as a destination: every craft tool, creation type and the suite,
// each opening the panel that already runs it.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setLocale } from "@/lib/i18n";
import { CraftStudioPage } from "./CraftStudioPage";
import type { OpenCreatePanelDetail } from "./CreatePanel";

let host: HTMLDivElement;
let root: Root;
let opened: OpenCreatePanelDetail[];
let onOpen: (event: Event) => void;

beforeEach(() => {
  setLocale("en");
  opened = [];
  onOpen = (event: Event) => {
    opened.push((event as CustomEvent<OpenCreatePanelDetail>).detail ?? {});
  };
  window.addEventListener("sanremes:open-create-panel", onOpen);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => root.render(createElement(CraftStudioPage)));
});

afterEach(() => {
  window.removeEventListener("sanremes:open-create-panel", onOpen);
  flushSync(() => root.unmount());
  host.remove();
});

const text = () => host.textContent ?? "";
const click = (label: string) => {
  const target = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes(label));
  expect(target, `button ${label}`).toBeDefined();
  flushSync(() => target!.click());
};

describe("CraftStudioPage", () => {
  it("lists the four craft tools, the five creation types, templates and the suite", () => {
    for (const label of [
      "Craft Studio",
      "Image consistency",
      "Film timeline",
      "Photo edit",
      "Effects and keyframes",
      "Image",
      "Video",
      "Document",
      "Spreadsheet",
      "Whiteboard",
      "Templates",
      "Creative Suite",
    ]) {
      expect(text()).toContain(label);
    }
  });

  it("opens the craft panel on the tool picked", () => {
    click("Photo edit");
    expect(opened).toEqual([{ view: "craft", craftKind: "photo" }]);
  });

  it("opens the create panel on the creation type picked", () => {
    click("Video");
    expect(opened).toEqual([{ view: "create", kind: "video" }]);
  });

  it("opens the templates and suite panels", () => {
    click("Templates");
    click("Creative Suite");
    expect(opened).toEqual([{ view: "templates" }, { view: "suite" }]);
  });
});
