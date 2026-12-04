import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlanToggle } from "./ComposerPlusMenu";

it("names Plan mode and turns it off", () => {
  const html = renderToStaticMarkup(createElement(PlanToggle, { on: true, onToggle: vi.fn() }));
  expect(html).toContain("Plan mode");
  expect(html).toContain("Turn off Plan mode");
  expect(html).toContain("data-plan-chip");
});
