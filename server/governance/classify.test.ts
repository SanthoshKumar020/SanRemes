import { classifyTool } from "./classify.ts";
import { describe, expect, it } from "vitest";

describe("classifyTool", () => {
  it("classifies workspace_apply as a file write, so the gate never lets it through unclassified", () => {
    expect(classifyTool("workspace_apply")).toBe("file-write");
  });

  it("still denies what it cannot classify", () => {
    expect(classifyTool("definitely_not_a_tool")).toBeNull();
    expect(classifyTool("write_file")).toBe("file-write");
    expect(classifyTool("read_file")).toBe("read");
  });

  it("classifies the agents catalog's coordination tools as other, in every engine spelling", () => {
    for (const tool of [
      "coordinate_bots",
      "close_thread",
      "workflow_edit",
      "unpublish_page",
      "build_artifact",
      "manage_room",
      "generate_image",
      "retry_thread",
      "mcp_server",
      "app_settings",
      "mark_notifications_read",
      "use_tool",
    ]) {
      expect(classifyTool(tool), tool).toBe("other");
      expect(classifyTool(`mcp__agents__${tool}`), tool).toBe("other");
      expect(classifyTool(`agents__${tool}`), tool).toBe("other");
      expect(classifyTool(`agents_${tool}`), tool).toBe("other");
    }
  });

  it("classifies the agents catalog's read-only helpers as read and its person-directed sends as send", () => {
    for (const tool of ["decide", "extract"]) {
      expect(classifyTool(tool), tool).toBe("read");
      expect(classifyTool(`agents__${tool}`), tool).toBe("read");
    }
    for (const tool of ["message_person", "report_bug"]) {
      expect(classifyTool(tool), tool).toBe("send");
      expect(classifyTool(`agents__${tool}`), tool).toBe("send");
    }
    expect(classifyTool("list_room_targets")).toBe("read");
    expect(classifyTool("agents__list_room_targets")).toBe("read");
    expect(classifyTool("agents__list_bots")).toBe("read");
    expect(classifyTool("post_to_room")).toBe("send");
    expect(classifyTool("agents__post_to_room")).toBe("send");
    expect(classifyTool("post_to_thread")).toBe("send");
    expect(classifyTool("agents__post_to_thread")).toBe("send");
  });

  it("still returns null for a name under the agents server that is not a catalog tool", () => {
    expect(classifyTool("agents__frobnicate")).toBeNull();
    expect(classifyTool("agents_frobnicate")).toBeNull();
  });

  it("classifies Claude native tools by what they do, including Write", () => {
    for (const tool of ["Write", "Edit", "NotebookEdit"]) {
      expect(classifyTool(tool), tool).toBe("file-write");
    }
    for (const tool of ["Glob", "Grep", "BashOutput"]) {
      expect(classifyTool(tool), tool).toBe("read");
    }
    expect(classifyTool("WebFetch")).toBe("network");
    expect(classifyTool("KillShell")).toBe("shell");
    for (const tool of ["TodoWrite", "Task", "AskUserQuestion", "Skill", "SlashCommand"]) {
      expect(classifyTool(tool), tool).toBe("other");
    }
  });

  it("classifies payment tools as other, so no send allowance ever covers them", () => {
    for (const tool of [
      "STRIPE_CREATE_PAYMENT_INTENT",
      "STRIPE_CREATE_CHECKOUT_SESSION",
      "PAYPAL_SEND_MONEY",
      "create_payment",
      "pay_invoice",
      "place_order",
      "mcp__composio__STRIPE_CREATE_PAYMENT_INTENT",
      "mcp__stripe__create_payment_intent",
    ]) {
      expect(classifyTool(tool), tool).toBe("other");
    }
    expect(classifyTool("STRIPE_LIST_CUSTOMERS")).toBe("read");
    expect(classifyTool("STRIPE_GET_PAYMENT_INTENT")).toBe("read");
  });

  it("keeps the catch-all for any other mcp__ server's tool", () => {
    expect(classifyTool("mcp__agents__frobnicate")).toBe("other");
    expect(classifyTool("mcp__thirdparty__frobnicate")).toBe("other");
  });
});
