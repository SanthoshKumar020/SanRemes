import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { setLocale } from "@/lib/i18n";

const { RunningStateChip } = await import("./RunningTasksPage");

const render = (state: "running" | "waiting" | "claimed") =>
  renderToStaticMarkup(createElement(RunningStateChip, { state }));

describe("RunningStateChip", () => {
  it("running spins in accent, waiting warns, claimed stays quiet", () => {
    setLocale("en");
    const running = render("running");
    expect(running).toContain('data-running-state="running"');
    expect(running).toContain("Running");
    expect(running).toContain("animate-spin");
    expect(running).toContain("text-accent");
    const waiting = render("waiting");
    expect(waiting).toContain('data-running-state="waiting"');
    expect(waiting).toContain("Waiting");
    expect(waiting).toContain("text-warning");
    expect(waiting).not.toContain("animate-spin");
    const claimed = render("claimed");
    expect(claimed).toContain('data-running-state="claimed"');
    expect(claimed).toContain("Claimed");
    expect(claimed).toContain("text-ink-secondary");
    expect(claimed).not.toContain("animate-spin");
  });
});
