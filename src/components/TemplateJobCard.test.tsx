// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { OUTCOME_TEMPLATES } from "@/lib/outcome-templates";
import type { ConfigStatus } from "@/state/store";

const mocks = vi.hoisted(() => ({
  state: {} as import("@/state/store").AppState,
  dispatch: vi.fn(),
  startTemplate: vi.fn(),
  startOutcome: {
    startTemplate: (...args: unknown[]) => mocks.startTemplate(...args),
    startRecommendation: vi.fn(),
    systemBusyId: null as string | null,
    useError: "",
    dialog: null,
  },
}));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state: mocks.state, dispatch: mocks.dispatch }),
  };
});
vi.mock("@/lib/start-outcome", async (original) => {
  const actual = await original<typeof import("@/lib/start-outcome")>();
  return { ...actual, useStartOutcome: () => mocks.startOutcome };
});
vi.mock("@/lib/app-catalog-cache", async (original) => {
  const actual = await original<typeof import("@/lib/app-catalog-cache")>();
  return {
    ...actual,
    loadAppCards: async () => new Map([["postiz", { slug: "postiz", label: "Postiz", blurb: "", logo: null, domain: null }]]),
  };
});
vi.mock("@/lib/composer-attachments", async (original) => {
  const actual = await original<typeof import("@/lib/composer-attachments")>();
  return {
    ...actual,
    fileAttachmentFromFile: async (file: File) => ({ kind: "file" as const, id: "att-1", path: `/files/${file.name}`, name: file.name, size: file.size }),
  };
});

const { TemplateJobCard, pickFolderUploads } = await import("./TemplateJobCard");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const finance = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-finance-review")!;
const posts = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-posts")!;
const csv = OUTCOME_TEMPLATES.find((template) => template.id === "clean-csv")!;
const review = OUTCOME_TEMPLATES.find((template) => template.id === "review-code")!;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) => [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const ticks = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

function render(template: (typeof OUTCOME_TEMPLATES)[number]) {
  flushSync(() => root.render(createElement(TemplateJobCard, { template })));
}

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  mocks.startTemplate.mockClear();
  mocks.dispatch.mockClear();
  mocks.state = { ...initialState, config: { postiz: { configured: false } } as unknown as ConfigStatus, bots: [], selectedId: "" };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

describe("TemplateJobCard", () => {
  it("shows the checklist: what it needs, what it does, what you get", () => {
    render(finance);
    expect(text()).toContain("Needs");
    expect(text()).toContain("A budget file");
    expect(text()).toContain("Reads your budget file");
    expect(text()).toContain("A review of this week's spending");
    expect(text()).toContain("Can read files");
  });

  it("keeps Start shut until the budget file is attached, then starts with it", async () => {
    render(finance);
    expect(button("Start")?.disabled).toBe(true);
    expect(button("Attach file")).not.toBeNull();
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["a,b\n1,2\n"], "budget.csv", { type: "text/csv" });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => {
      click(button("Attach file"));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await ticks();
    });
    expect(text()).toContain("Attached: budget.csv");
    expect(button("Start")?.disabled).toBe(false);
    click(button("Start"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "weekly-finance-review" }),
      expect.objectContaining({ attachments: [expect.objectContaining({ name: "budget.csv" })], missingInputs: [] }),
    );
  });

  it("starts without the file when the person explicitly skips it, and names the gap", () => {
    render(finance);
    expect(button("Start without it")).not.toBeNull();
    click(button("Start without it"));
    expect(text()).toContain("Skipped");
    expect(button("Start")?.disabled).toBe(false);
    click(button("Start"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "weekly-finance-review" }),
      expect.objectContaining({ attachments: [], missingInputs: ["A budget file"] }),
    );
  });

  it("keeps the posts job shut while Postiz is disconnected, and offers the setup action", () => {
    render(posts);
    expect(button("Start")?.disabled).toBe(true);
    expect(text()).toContain("Needs Postiz");
    expect(text()).toContain("Needs Postiz connected first");
    click(button("Connect Postiz"));
    expect(mocks.dispatch).toHaveBeenCalledWith({ type: "togglePlugins", open: true, surface: "apps" });
  });

  it("offers the posts job once Postiz is connected", () => {
    mocks.state = { ...mocks.state, config: { postiz: { configured: true } } as unknown as ConfigStatus };
    render(posts);
    expect(button("Start")?.disabled).toBe(false);
    expect(text()).not.toContain("Needs Postiz connected first");
  });

  it("starts the messy-file job at once on its sample, and says so", () => {
    render(csv);
    expect(text()).toContain("Sample: messy-sales.csv");
    expect(button("Start")?.disabled).toBe(false);
    click(button("Start"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "clean-csv" }),
      expect.objectContaining({ sample: true, missingInputs: [] }),
    );
  });

  it("asks for the project folder before the code review starts", () => {
    render(review);
    expect(button("Start")?.disabled).toBe(true);
    expect(text()).toContain("A project folder");
    expect(button("Choose folder")).not.toBeNull();
  });

  it("edits a saved template's name and first message, and saves only on Save", () => {
    const onSaveEdit = vi.fn();
    flushSync(() => root.render(createElement(TemplateJobCard, { template: csv, onSaveEdit })));
    const edit = [...host.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === "Edit") ?? null;
    expect(edit).not.toBeNull();
    click(edit);
    const nameInput = host.querySelector("input") as HTMLInputElement | null;
    const promptInput = host.querySelector("textarea") as HTMLTextAreaElement | null;
    expect(nameInput?.value).toBe("Clean up a messy CSV");
    expect(promptInput?.value).toContain("messy");
    const setValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype, "value")?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    flushSync(() => {
      setValue(nameInput!, "My CSV clean-up");
      setValue(promptInput!, "Clean my file, my way.");
    });
    click(button("Save"));
    expect(onSaveEdit).toHaveBeenCalledExactlyOnceWith({ name: "My CSV clean-up", firstTask: "Clean my file, my way." });
    expect(host.querySelector("textarea")).toBeNull();
  });

  it("cancelling an edit leaves the saved template alone", () => {
    const onSaveEdit = vi.fn();
    flushSync(() => root.render(createElement(TemplateJobCard, { template: csv, onSaveEdit })));
    const edit = [...host.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === "Edit") ?? null;
    click(edit);
    click(button("Cancel"));
    expect(onSaveEdit).not.toHaveBeenCalled();
    expect(host.querySelector("textarea")).toBeNull();
  });

  it("copies the template's share file to the clipboard, for someone else to import", async () => {
    const shareText = JSON.stringify({ format: "sanremes.saved-template", version: 1, template: csv }, null, 2);
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    try {
      flushSync(() => root.render(createElement(TemplateJobCard, { template: csv, shareText })));
      const copyButton = [...host.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === "Copy to share") ?? null;
      expect(copyButton).not.toBeNull();
      await act(async () => {
        click(copyButton);
        await ticks(20);
      });
      expect(writeText).toHaveBeenCalledExactlyOnceWith(shareText);
      expect(copyButton?.getAttribute("title")).toBe("Copied");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows no copy button when the job has no share text", () => {
    render(csv);
    expect([...host.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === "Copy to share") ?? null).toBeNull();
  });

  it("sends a picked folder's code files, not its names alone", async () => {
    render(review);
    const fileWithPath = (contents: string, path: string, type = "text/plain") => {
      const file = new File([contents], path.split("/").at(-1)!, { type });
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    };
    const inputs = host.querySelectorAll('input[type="file"]');
    const folderInput = inputs[1] as HTMLInputElement;
    Object.defineProperty(folderInput, "files", {
      value: [
        fileWithPath("export const a = 1;", "project/src/a.ts"),
        fileWithPath("module.exports = {};", "project/node_modules/dep/index.js"),
        fileWithPath("binary", "project/photo.png", "image/png"),
        fileWithPath("key", "project/.env"),
      ],
    });
    await act(async () => {
      click(button("Choose folder"));
      await ticks();
      folderInput.dispatchEvent(new Event("change", { bubbles: true }));
      await ticks();
    });
    expect(text()).toContain("Folder: project (1 files)");
    expect(button("Start")?.disabled).toBe(false);
    click(button("Start"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "review-code" }),
      expect.objectContaining({
        attachments: [expect.objectContaining({ name: "a.ts" })],
        folder: expect.objectContaining({ name: "project", files: ["project/src/a.ts"] }),
        missingInputs: [],
      }),
    );
  });

  it("removes an attached file, and Start shuts again", async () => {
    render(finance);
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["a,b\n1,2\n"], "budget.csv", { type: "text/csv" });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => {
      click(button("Attach file"));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await ticks();
    });
    expect(text()).toContain("Attached: budget.csv");
    expect(button("Start")?.disabled).toBe(false);
    const remove = host.querySelector('button[aria-label="Remove budget.csv"]') as HTMLButtonElement | null;
    expect(remove).not.toBeNull();
    click(remove);
    expect(text()).not.toContain("Attached: budget.csv");
    expect(button("Start")?.disabled).toBe(true);
  });

  it("removing the file from the CSV job brings the sample back", async () => {
    render(csv);
    expect(text()).toContain("Sample: messy-sales.csv");
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["a,b\n1,2\n"], "mine.csv", { type: "text/csv" });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => {
      click(button("Attach file"));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await ticks();
    });
    expect(text()).toContain("Attached: mine.csv");
    expect(text()).not.toContain("Sample: messy-sales.csv");
    click(host.querySelector('button[aria-label="Remove mine.csv"]'));
    expect(text()).toContain("Sample: messy-sales.csv");
    expect(button("Start")?.disabled).toBe(false);
  });

  it("removes a picked folder, and Start shuts again", async () => {
    render(review);
    const fileWithPath = (contents: string, path: string) => {
      const file = new File([contents], path.split("/").at(-1)!, { type: "text/plain" });
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    };
    const inputs = host.querySelectorAll('input[type="file"]');
    const folderInput = inputs[1] as HTMLInputElement;
    Object.defineProperty(folderInput, "files", { value: [fileWithPath("code", "project/src/a.ts")] });
    await act(async () => {
      click(button("Choose folder"));
      await ticks();
      folderInput.dispatchEvent(new Event("change", { bubbles: true }));
      await ticks();
    });
    expect(text()).toContain("Folder: project (1 files)");
    expect(button("Start")?.disabled).toBe(false);
    click(host.querySelector('button[aria-label="Remove project"]'));
    expect(text()).not.toContain("Folder: project");
    expect(button("Start")?.disabled).toBe(true);
  });

  it("keeps Start shut when a picked folder has nothing to send", async () => {
    render(review);
    const fileWithPath = (contents: string, path: string, type = "text/plain") => {
      const file = new File([contents], path.split("/").at(-1)!, { type });
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    };
    const inputs = host.querySelectorAll('input[type="file"]');
    const folderInput = inputs[1] as HTMLInputElement;
    Object.defineProperty(folderInput, "files", { value: [fileWithPath("binary", "project/photo.png", "image/png")] });
    await act(async () => {
      click(button("Choose folder"));
      await ticks();
      folderInput.dispatchEvent(new Event("change", { bubbles: true }));
      await ticks();
    });
    expect(text()).toContain("Nothing in that folder can be sent for review");
    expect(button("Start")?.disabled).toBe(true);
  });

  it("shows a desktop folder without a file count, which is unknown there", async () => {
    (window as unknown as { ogb?: unknown }).ogb = { pickFolder: async () => "/home/person/project" };
    try {
      render(review);
      await act(async () => {
        click(button("Choose folder"));
        await ticks();
      });
      expect(text()).toContain("Folder: project");
      expect(text()).not.toContain("0 files");
      expect(button("Start")?.disabled).toBe(false);
    } finally {
      delete (window as unknown as { ogb?: unknown }).ogb;
    }
  });
});

describe("pickFolderUploads", () => {
  const fileWithPath = (contents: string, path: string) => {
    const file = new File([contents], path.split("/").at(-1)!, { type: "text/plain" });
    Object.defineProperty(file, "webkitRelativePath", { value: path });
    return file;
  };

  it("keeps source files and drops dependencies, hidden files and binaries", () => {
    const picked = pickFolderUploads([
      fileWithPath("code", "project/src/a.ts"),
      fileWithPath("docs", "project/README.md"),
      fileWithPath("dep", "project/node_modules/dep/index.js"),
      fileWithPath("key", "project/.env"),
      fileWithPath("img", "project/logo.png"),
      fileWithPath("build", "project/dist/bundle.js"),
    ]);
    expect(picked.upload.map((file) => file.name)).toEqual(["a.ts", "README.md"]);
    expect(picked.skipped).toBe(4);
  });

  it("caps the upload at fifty files", () => {
    const files = Array.from({ length: 51 }, (_, i) => fileWithPath("x", `project/f${i}.ts`));
    const picked = pickFolderUploads(files);
    expect(picked.upload).toHaveLength(50);
    expect(picked.skipped).toBe(1);
  });
});
