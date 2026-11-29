import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Card, NavRow } from "./rows";

const fixture = vi.hoisted(() => ({ power: false }));
vi.mock("@/lib/interface-mode", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/interface-mode")>(),
  usePowerMode: () => fixture.power,
}));

const classes = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag} class="([^"]*)"`, "g"))][0]?.[1].split(" ") ?? [];

it("keeps room for the title on a phone and lets a long value shrink instead", () => {
  const html = renderToStaticMarkup(createElement(NavRow, { title: "Apps it can use", value: "google-calendar, gmail, notion, slack, linear, github", onClick: () => {} }));
  expect(classes(html, "div")).toContain("min-w-[45%]");
  expect(classes(html, "span")).toContain("min-w-0");
  expect(classes(html, "span")).not.toContain("shrink-0");
});

it("puts the ellipsis on the value text itself, so it also shows in Firefox", () => {
  const html = renderToStaticMarkup(createElement(NavRow, { title: "Apps it can use", value: "google-calendar, gmail, notion, slack, linear, github", onClick: () => {} }));
  expect(html).toMatch(/<span class="truncate">google-calendar, gmail, notion, slack, linear, github<\/span>/);
});

it("marks panel rows for the density setting, so Compact tightens them and Comfortable keeps them roomy", () => {
  const html = renderToStaticMarkup(createElement(NavRow, { title: "Apps it can use", onClick: () => {} }));
  expect(html).toContain("data-setting-row");
});

it("gives a card one definition only: a tint in Default, a border in Power, never both", () => {
  fixture.power = false;
  const simple = renderToStaticMarkup(createElement(Card, { label: "Test", children: createElement("div", null, "row") }));
  expect(simple).toContain("bg-composer");
  expect(simple).not.toContain("ring-1");
  expect(simple).not.toContain("border-hairline");
  fixture.power = true;
  try {
    const power = renderToStaticMarkup(createElement(Card, { label: "Test", children: createElement("div", null, "row") }));
    expect(power).toContain("border border-hairline");
    expect(power).not.toContain("bg-composer");
    expect(power).not.toContain("bg-ink/");
  } finally {
    fixture.power = false;
  }
});
