import { describe, expect, it } from "vitest";

import { WATCH_TEMPLATES } from "./watch-templates";

describe("watch rule templates", () => {
  it("covers a page change, an inbox, a price and a job posting, each with a name and a line", () => {
    expect(WATCH_TEMPLATES.map((template) => template.id)).toEqual(["page-change", "inbox", "price", "job"]);
    for (const template of WATCH_TEMPLATES) {
      expect(template.nameKey).toContain("clarity.watch.templates.");
      expect(template.descriptionKey).toContain("clarity.watch.templates.");
    }
  });

  it("gives the inbox template a fixed address, and leaves the rest for the person to supply", () => {
    expect(WATCH_TEMPLATES.find((template) => template.id === "inbox")?.url).toBe(
      "https://mail.google.com/mail/u/0/#inbox",
    );
    for (const id of ["page-change", "price", "job"] as const) {
      expect(WATCH_TEMPLATES.find((template) => template.id === id)?.url).toBeNull();
    }
  });
});
