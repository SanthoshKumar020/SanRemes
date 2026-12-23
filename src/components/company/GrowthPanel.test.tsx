// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GrowthPanel } from "./GrowthPanel";
import { setPowerMode } from "@/lib/interface-mode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let container: HTMLElement;

async function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(createElement(GrowthPanel)); });
  return container;
}

beforeEach(() => {
  localStorage.clear();
  setPowerMode(false);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  container?.remove();
  localStorage.clear();
  setPowerMode(false);
});

describe("GrowthPanel", () => {
  it("stays hidden while unconfigured outside Power mode", async () => {
    await mount();
    expect(container.querySelector("[data-growth-panel]")).toBeNull();
  });

  it("shows one experimental setup card in Power mode, with no data sections", async () => {
    setPowerMode(true);
    await mount();
    expect(container.querySelector("[data-growth-setup]")).toBeTruthy();
    expect(container.textContent).toContain("Experimental");
    expect(container.textContent).not.toContain("Drafts");
    expect(container.textContent).not.toContain("Leads");
    const setup = [...container.querySelectorAll("button")].find((el) => el.textContent?.includes("Set up Growth"));
    expect(setup).toBeTruthy();
    await act(async () => { setup!.click(); });
    expect(container.querySelector('input[inputmode="url"]')).toBeTruthy();
  });

  it("shows the panel once a service URL is configured, even outside Power mode", async () => {
    localStorage.setItem("sanremes.growthUrl", "https://growth.example.com");
    await mount();
    expect(container.querySelector("[data-growth-panel]")).toBeTruthy();
    expect(container.querySelector("[data-growth-setup]")).toBeNull();
    expect(container.textContent).toContain("Experimental");
  });
});
