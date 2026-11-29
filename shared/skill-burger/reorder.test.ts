import { describe, expect, it } from "vitest";

import { onCase, type Workflow } from "./format.ts";
import { reorderWorkflowSteps } from "./reorder.ts";

const workflow: Workflow = {
  version: 1, summary: "Files new support email", args: {},
  steps: [
    { id: "s1", kind: "app", app: "gmail", tool: "GMAIL_FETCH_EMAILS", label: "Fetch emails", args: {} },
    { id: "d1", kind: "decide", label: "What kind of email", cases: ["support", "sales"], prompt: "Which?" },
    { id: "c1", kind: "app", app: "linear", tool: "LINEAR_CREATE_ISSUE", label: "Create issue", args: {}, when: onCase("d1", "support") },
    { id: "c2", kind: "app", app: "hubspot", tool: "HUBSPOT_CREATE_DEAL", label: "Create deal", args: {}, when: onCase("d1", "sales") },
    { id: "s2", kind: "app", app: "slack", tool: "SLACK_SEND_MESSAGE", label: "Tell the team", args: {} },
  ],
};

describe("reorderWorkflowSteps", () => {
  it("moves a free step up and down", () => {
    expect(reorderWorkflowSteps(workflow, 4, 0)).toEqual({ workflow: { ...workflow, steps: [workflow.steps[4]!, workflow.steps[0]!, workflow.steps[1]!, workflow.steps[2]!, workflow.steps[3]!] } });
    expect(reorderWorkflowSteps(workflow, 0, 1)).toEqual({ workflow: { ...workflow, steps: [workflow.steps[1]!, workflow.steps[0]!, workflow.steps[2]!, workflow.steps[3]!, workflow.steps[4]!] } });
  });

  it("leaves the workflow alone for a move to its own place", () => {
    expect(reorderWorkflowSteps(workflow, 2, 2)).toEqual({ workflow });
  });

  it("refuses a case step moved above its decide step", () => {
    expect(reorderWorkflowSteps(workflow, 2, 0)).toEqual({ error: "invalid-order" });
    expect(reorderWorkflowSteps(workflow, 2, 1)).toEqual({ error: "invalid-order" });
  });

  it("refuses a decide step moved below a step of its case", () => {
    expect(reorderWorkflowSteps(workflow, 1, 3)).toEqual({ error: "invalid-order" });
  });

  it("refuses a move outside the steps", () => {
    expect(reorderWorkflowSteps(workflow, 0, 5)).toEqual({ error: "out-of-range" });
    expect(reorderWorkflowSteps(workflow, -1, 0)).toEqual({ error: "out-of-range" });
  });
});
