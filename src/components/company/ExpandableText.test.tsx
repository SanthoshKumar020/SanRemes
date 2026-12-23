import { Children, createElement, isValidElement, type EffectCallback, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ values: [] as unknown[], index: 0, effects: [] as EffectCallback[] }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = fixture.index++;
    if (!(index in fixture.values)) fixture.values[index] = typeof initial === "function" ? initial() : initial;
    return [fixture.values[index], (next: unknown) => { fixture.values[index] = typeof next === "function" ? next(fixture.values[index]) : next; }];
  },
  useEffect: (effect: EffectCallback) => { fixture.effects.push(effect); },
}));

import { ExpandableText } from "./ExpandableText";

type Node = ReactElement<{
  children?: ReactNode; title?: string; "aria-label"?: string; "aria-expanded"?: boolean;
  className?: string; onClick?: () => void;
}>;
function nodes(value: ReactNode): Node[] {
  if (!isValidElement(value)) return [];
  const node = value as Node;
  return [node, ...Children.toArray(node.props.children).flatMap(nodes)];
}
function content(value: ReactNode): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(content).join("");
  return isValidElement(value) ? content((value as Node).props.children) : "";
}
function render(text: string, fresh = true) {
  fixture.index = 0; if (fresh) fixture.values = []; fixture.effects = [];
  let tree: ReactNode;
  function Capture() {
    tree = ExpandableText({ text, mono: true });
    return tree;
  }
  const html = renderToStaticMarkup(createElement(Capture));
  return { html, tree: tree! };
}

const LONG = "/home/santhoshkumar/work/companies/coffee-shop-premium-development/repo/src/components/dashboard.tsx";

describe("ExpandableText", () => {
  it("renders short text as a plain span with no expand control", () => {
    const { html, tree } = render("short/path");
    expect(html).toContain("short/path");
    expect(nodes(tree).filter((node) => node.type === "button")).toEqual([]);
  });

  it("keeps a long line's full text in its title and behind an expand control", () => {
    const { html, tree } = render(LONG);
    expect(html).toContain(`title="${LONG}"`);
    const button = nodes(tree).find((node) => node.type === "button");
    expect(button?.props["aria-label"]).toBe("Show full text");
    expect(button?.props["aria-expanded"]).toBe(false);
    expect(html).toContain("truncate");
  });

  it("reveals the full line when the control is used, and folds it back", () => {
    const first = render(LONG);
    const button = nodes(first.tree).find((node) => node.type === "button");
    button?.props.onClick?.();
    const expanded = render(LONG, false);
    expect(expanded.html).not.toContain("truncate");
    expect(expanded.html).toContain("whitespace-pre-wrap");
    expect(nodes(expanded.tree).find((node) => node.type === "button")?.props["aria-expanded"]).toBe(true);
    expect(content(expanded.tree)).toContain(LONG);
  });
});
