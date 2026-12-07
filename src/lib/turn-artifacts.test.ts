import { describe, expect, it } from "vitest";

import { artifactKind, turnArtifacts } from "./turn-artifacts";
import type { Message } from "@/state/store";

const message = (overrides: Partial<Message> & { id: string }): Message => ({
  role: "bot",
  kind: "text",
  at: 1,
  turnId: "turn-1",
  ...overrides,
} as Message);

describe("artifactKind", () => {
  it("takes html, markdown and csv/tsv files", () => {
    expect(artifactKind("page.html", "/x/page.html")).toBe("html");
    expect(artifactKind("plan.md", "/x/plan.md")).toBe("markdown");
    expect(artifactKind("data.csv", "/x/data.csv")).toBe("table");
    expect(artifactKind("data.tsv", "/x/data.tsv")).toBe("table");
  });

  it("takes a file whose path carries the extension even when the name does not", () => {
    expect(artifactKind("report", "/x/report.md")).toBe("markdown");
  });

  it("refuses files no beside-chat renderer takes", () => {
    expect(artifactKind("notes.txt", "/x/notes.txt")).toBeNull();
    expect(artifactKind("sheet.xlsx", "/x/sheet.xlsx")).toBeNull();
    expect(artifactKind("photo.png", "/x/photo.png")).toBeNull();
  });
});

describe("turnArtifacts", () => {
  it("lists the latest turn's bot file attachments in order", () => {
    const artifacts = turnArtifacts([
      message({ id: "m1", turnId: "turn-0", attachments: [{ kind: "file", path: "/old.md", mime: "text/markdown", name: "old.md" }] }),
      message({ id: "m2", text: "done" }),
      message({ id: "m3", attachments: [{ kind: "file", path: "/plan.md", mime: "text/markdown", name: "plan.md" }] }),
      message({ id: "m4", attachments: [{ kind: "file", path: "/page.html", mime: "text/html", name: "page.html" }] }),
    ], "t1");
    expect(artifacts).toEqual([
      { kind: "markdown", path: "/plan.md", shownPath: undefined, name: "plan.md", message: { threadId: "t1", messageId: "m3" } },
      { kind: "html", path: "/page.html", shownPath: undefined, name: "page.html", message: { threadId: "t1", messageId: "m4" } },
    ]);
  });

  it("ignores user messages, images and files no renderer takes", () => {
    const artifacts = turnArtifacts([
      message({ id: "m1", role: "user", attachments: [{ kind: "file", path: "/user.md", mime: "text/markdown", name: "user.md" }] }),
      message({ id: "m2", attachments: [{ kind: "image", path: "/pic.png", mime: "image/png", name: "pic.png" }] }),
      message({ id: "m3", attachments: [{ kind: "file", path: "/notes.txt", mime: "text/plain", name: "notes.txt" }] }),
    ], "t1");
    expect(artifacts).toEqual([]);
  });

  it("lists a file once even when two messages attach it", () => {
    const artifacts = turnArtifacts([
      message({ id: "m1", attachments: [{ kind: "file", path: "/plan.md", mime: "text/markdown", name: "plan.md" }] }),
      message({ id: "m2", attachments: [{ kind: "file", path: "/plan.md", mime: "text/markdown", name: "plan.md" }] }),
    ], "t1");
    expect(artifacts).toHaveLength(1);
  });

  it("returns nothing without a turn to read", () => {
    expect(turnArtifacts([], "t1")).toEqual([]);
    expect(turnArtifacts([message({ id: "m1", turnId: undefined })], "t1")).toEqual([]);
  });
});
