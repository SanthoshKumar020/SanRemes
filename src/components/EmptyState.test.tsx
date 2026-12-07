// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Image as ImageIcon } from "lucide-react";

import { EmptyState } from "./EmptyState";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

describe("EmptyState", () => {
  it("says what the surface is for, what to do first, and offers the one action", () => {
    const onAction = vi.fn();
    flushSync(() => root.render(createElement(EmptyState, {
      icon: ImageIcon,
      title: "No pictures yet",
      body: "Pictures a bot makes show up here.",
      firstStep: "First, ask a bot to make a picture.",
      action: { label: "Open Ada", onClick: onAction },
    })));
    expect(host.textContent).toContain("No pictures yet");
    expect(host.textContent).toContain("Pictures a bot makes show up here.");
    expect(host.textContent).toContain("First, ask a bot to make a picture.");
    const button = host.querySelector("button");
    expect(button?.textContent).toContain("Open Ada");
    flushSync(() => button!.click());
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("renders without an action when there is nothing to start", () => {
    flushSync(() => root.render(createElement(EmptyState, {
      icon: ImageIcon,
      title: "Nothing here",
      body: "Nothing has happened yet.",
    })));
    expect(host.textContent).toContain("Nothing here");
    expect(host.querySelector("button")).toBeNull();
  });
});
