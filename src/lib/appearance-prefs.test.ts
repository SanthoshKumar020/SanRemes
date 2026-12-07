import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DENSITY, applyDensity, readDensity } from "./density";
import { DEFAULT_FONT_SIZE, applyFontSize, readFontSize } from "./font-size";
import { DEFAULT_LANDING_PAGE, readLandingPage, setLandingPage } from "./landing-page";

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../styles.css"),
  "utf8",
);

describe("appearance prefs", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.stubGlobal("document", { documentElement: { dataset: {} as DOMStringMap } });
  });

  it("stamps compact density and remembers it, and clears it for the default", () => {
    applyDensity("compact");
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(readDensity()).toBe("compact");
    applyDensity(DEFAULT_DENSITY);
    expect(document.documentElement.dataset.density).toBeUndefined();
    expect(readDensity()).toBe(DEFAULT_DENSITY);
  });

  it("falls back to comfortable density for an unknown stored value", () => {
    localStorage.setItem("sanremes-density", "cramped");
    expect(readDensity()).toBe(DEFAULT_DENSITY);
  });

  it("gives compact density a stylesheet rule for settings rows and sidebar rows", () => {
    expect(css).toMatch(/:root\[data-density="compact"\] \[data-setting-row\]/);
    expect(css).toMatch(/:root\[data-density="compact"\] \[data-sidebar-bot-row\]/);
  });

  it("stamps large chat text and remembers it, and clears it for the default", () => {
    applyFontSize("large");
    expect(document.documentElement.dataset.fontSize).toBe("large");
    expect(readFontSize()).toBe("large");
    applyFontSize(DEFAULT_FONT_SIZE);
    expect(document.documentElement.dataset.fontSize).toBeUndefined();
    expect(readFontSize()).toBe(DEFAULT_FONT_SIZE);
  });

  it("gives large chat text a stylesheet rule that grows the chat text", () => {
    const body = css.match(/:root\[data-font-size="large"\][^{]*\{([^}]*)\}/)?.[1] ?? "";
    expect(body).toMatch(/font-size:\s*17px/);
  });

  it("falls back to standard text for an unknown stored value", () => {
    localStorage.setItem("sanremes-font-size", "huge");
    expect(readFontSize()).toBe(DEFAULT_FONT_SIZE);
  });

  it("remembers a landing page, and falls back to Home for an unknown stored value", () => {
    setLandingPage("team");
    expect(readLandingPage()).toBe("team");
    localStorage.setItem("sanremes-landing-page", "dashboard");
    expect(readLandingPage()).toBe(DEFAULT_LANDING_PAGE);
  });
});
