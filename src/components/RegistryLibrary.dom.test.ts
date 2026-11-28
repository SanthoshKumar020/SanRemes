// @vitest-environment happy-dom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const canned = {
  entries: [
    { kind: "system", id: "system-job", name: "Job Application", version: "1.0.0", description: "Apply truthfully.", source: "builtin", dependsOn: [] },
    { kind: "skill", id: "ffmpeg", name: "FFmpeg", version: "1.4.0", description: "Video tools.", source: "bundled", dependsOn: [] },
    {
      kind: "skill", id: "shorts", name: "Shorts", version: "0.3.0", description: "Cut vertical shorts.", source: "user",
      dependsOn: [{ kind: "skill", id: "ffmpeg", version: "^1.0.0" }],
    },
  ],
  problems: [{ entryId: "ghost", kind: "skill", issue: "missing-dependency", detail: "\"Ghost\" depends on skill \"missing\", which is not in the catalog." }],
};

let stored: typeof canned = canned;

const apiMock = vi.fn(async (path: string) => {
  if (path === "/api/registry") return stored;
  throw new Error(`unexpected api call ${path}`);
});

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, api: apiMock };
});

const { RegistryLibrary } = await import("./RegistryLibrary");

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stored = structuredClone(canned);
  apiMock.mockClear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => { root.unmount(); });
  host.remove();
});

async function renderLibrary(): Promise<void> {
  await act(async () => {
    root.render(createElement(RegistryLibrary));
  });
  await act(async () => {});
}

describe("RegistryLibrary", () => {
  it("lists Systems and Skills with versions and dependencies", async () => {
    await renderLibrary();
    expect(host.textContent).toContain("Job Application");
    expect(host.textContent).toContain("v1.0.0");
    expect(host.textContent).toContain("FFmpeg");
    expect(host.textContent).toContain("v1.4.0");
    expect(host.textContent).toContain("Needs ffmpeg ^1.0.0");
    expect(host.textContent).toContain("Built in");
    expect(host.textContent).toContain("Added by you");
  });

  it("shows registry problems and no edit controls", async () => {
    await renderLibrary();
    expect(host.textContent).toContain("Needs attention");
    expect(host.textContent).toContain("missing");
    expect(host.querySelectorAll("button").length).toBe(0);
  });

  it("shows the healthy line when nothing is missing", async () => {
    stored = { entries: stored.entries, problems: [] };
    await renderLibrary();
    expect(host.textContent).toContain("Everything lines up");
  });

  it("shows the empty state when nothing is installed", async () => {
    stored = { entries: [], problems: [] };
    await renderLibrary();
    expect(host.textContent).toContain("Nothing is installed yet.");
  });
});
