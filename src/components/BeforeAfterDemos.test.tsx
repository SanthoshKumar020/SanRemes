// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const startTemplateMock = vi.fn();
vi.mock("@/lib/start-outcome", () => ({
  useStartOutcome: () => ({ startTemplate: (...args: unknown[]) => startTemplateMock(...args), useError: "", dialog: null }),
}));

const { BeforeAfterDemos } = await import("./BeforeAfterDemos");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  startTemplateMock.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("BeforeAfterDemos", () => {
  it("shows the messy CSV and its tidy table, and runs the real job on Try", async () => {
    await act(async () => { root.render(createElement(BeforeAfterDemos)); });
    expect(text()).toContain("1002,02/11/2026,USB-C Cable,electronics,1,$9.99,9.99,ben@example.com");
    expect(text()).toContain("1010");
    expect(text()).toContain("49.00");
    expect(text()).toContain("Order 1010 total fixed: 94.00 → 49.00.");
    const buttons = [...host.querySelectorAll("button")].filter((one) => one.textContent?.includes("Try this job"));
    expect(buttons).toHaveLength(2);
    await act(async () => { buttons[0]!.click(); });
    expect(startTemplateMock).toHaveBeenCalledOnce();
    expect(startTemplateMock.mock.calls[0]?.[0]).toMatchObject({ id: "clean-csv" });
    expect(startTemplateMock.mock.calls[0]?.[1]).toEqual({ sample: true });
    await act(async () => { buttons[1]!.click(); });
    expect(startTemplateMock.mock.calls[1]?.[0]).toMatchObject({ id: "weekly-review" });
  });
});
