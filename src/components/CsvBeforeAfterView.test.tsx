// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { parseTableFile, type TextTable } from "@/lib/table-data";

const { CsvBeforeAfterView } = await import("./CsvBeforeAfterView");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BEFORE = parseTableFile("name,amount\nAlice, 100 \nBob,200\n", ",");
const AFTER = parseTableFile("name,amount\nAlice,100\nBob,200\nCarol,300\n", ",");

let host: HTMLDivElement;
let root: Root;
let seen: TextTable[];

const render = () => {
  seen = [];
  root = createRoot(host);
  flushSync(() => {
    root.render(createElement(CsvBeforeAfterView, {
      before: BEFORE,
      after: AFTER,
      onChange: (table: TextTable) => { seen.push(table); },
    }));
  });
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  render();
});

afterEach(() => {
  root.unmount();
  host.remove();
  vi.restoreAllMocks();
});

const cell = (key: string) => host.querySelector(`[data-cell="${key}"]`);
const cellButton = (key: string) => cell(key)?.querySelector("button") ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};

describe("CsvBeforeAfterView", () => {
  it("highlights every changed cell and starts from the cleaned table", () => {
    expect(host.querySelector("[data-csv-diff]")).not.toBeNull();
    expect(host.textContent).toContain("1 cells changed");
    expect(cell("0:1")?.getAttribute("data-diff")).toBe("changed");
    expect(cell("0:1")?.textContent).toContain("100");
    expect(cell("0:1")?.querySelector("button")?.textContent).toBe("Undo");
    expect(cell("1:0")?.getAttribute("data-diff")).toBe("unchanged");
  });

  it("undoes one cell and reports the table with the original value back", () => {
    click(cellButton("0:1"));
    expect(cell("0:1")?.textContent).toContain(" 100 ");
    expect(cellButton("0:1")?.textContent).toBe("Accept");
    expect(seen.at(-1)).toEqual(parseTableFile("name,amount\nAlice, 100 \nBob,200\nCarol,300\n", ","));
  });

  it("undoes all changes and accepts them all back", () => {
    const undoAll = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Undo all")) ?? null;
    click(undoAll);
    expect(seen.at(-1)).toEqual(BEFORE);
    const acceptAll = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Accept all")) ?? null;
    click(acceptAll);
    expect(seen.at(-1)).toEqual(AFTER);
  });

  it("drops and restores an added row", () => {
    const addedRow = host.querySelector('[data-row-status="added"]');
    expect(addedRow).not.toBeNull();
    expect(addedRow?.getAttribute("data-row-decision")).toBe("kept");
    const undo = [...(addedRow?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Undo") ?? null;
    click(undo);
    expect(addedRow?.getAttribute("data-row-decision")).toBe("dropped");
    expect(seen.at(-1)?.rows).toHaveLength(2);
  });
});
