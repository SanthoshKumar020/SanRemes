// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";

vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => false, setPowerMode: vi.fn() }));
vi.mock("@/lib/use-feature", () => ({ useFeature: () => false }));
vi.mock("@/state/store-select", async (original) => {
  const actual = await original<typeof import("@/state/store-select")>();
  return {
    ...actual,
    useStoreSelector: (selector: (state: { config?: unknown; bots?: unknown[]; instances?: unknown[] }) => unknown) =>
      selector({ config: undefined, bots: [], instances: [] }),
    useStoreDispatch: () => vi.fn(),
  };
});
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, api: vi.fn(async () => ({})) };
});
vi.mock("@/components/settings/settings-shell", () => ({
  useSettingsShell: () => ({ ctx: { power: true }, page: "features", anchor: undefined }),
}));

const { FeaturesPage } = await import("./FeaturesPage");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

describe("FeaturesPage power mode", () => {
  it("says when to turn Power mode on, under what it shows", () => {
    flushSync(() => root.render(createElement(FeaturesPage)));
    expect(text()).toContain("Power mode");
    expect(text()).toContain("Turn it on when you want the full controls");
  });
});
