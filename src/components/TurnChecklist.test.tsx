import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { TurnChecklistData } from "@/lib/turn-checklist";

const { TurnChecklist } = await import("./TurnChecklist");

const data: TurnChecklistData = {
  steps: [
    { id: "s1", label: "Run a command", status: "done" },
    { id: "s2", label: "Read a file", status: "failed" },
    { id: "s3", label: "Write a file", status: "active" },
  ],
  done: 1,
  total: 3,
  failed: 1,
  active: { id: "s3", label: "Write a file", status: "active" },
};

describe("TurnChecklist", () => {
  it("summarises the turn and names the step still running", () => {
    setLocale("en");
    const html = renderToStaticMarkup(
      createElement(TurnChecklist, { data, children: createElement("div", null, "step rows") }),
    );
    expect(html).toContain("1 of 3 done");
    expect(html).toContain("1 failed");
    expect(html).toContain("Working on Write a file");
    expect(html).toContain("step rows");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("data-turn-checklist");
  });

  it("shows no failure or working line when the turn is all done", () => {
    setLocale("en");
    const done: TurnChecklistData = { steps: data.steps, done: 3, total: 3, failed: 0, active: undefined };
    const html = renderToStaticMarkup(
      createElement(TurnChecklist, { data: done, children: null }),
    );
    expect(html).toContain("3 of 3 done");
    expect(html).not.toContain("failed");
    expect(html).not.toContain("Working on");
  });
});
