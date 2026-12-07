import { describe, expect, it } from "vitest";

import { canUseMcpServer } from "../shared/tool-scope.ts";
import { selectToolGroups, toolScopeForSelection } from "./tool-selection.ts";

describe("selectToolGroups", () => {
  it.each([
    ["schedule a meeting with Priya tomorrow", "meetings"],
    ["run this python code on the csv file", "data"],
    ["analyse the data and plot it", "data"],
    ["show me the page as an html website", "pages"],
    ["generate an image of a sunset", "images"],
    ["send an email to the team", "email"],
  ])("selects %s", (text, group) => {
    const selection = selectToolGroups(text);
    expect(selection.groups).toEqual([group]);
    expect(selection.method).toBe("keyword");
    expect(selection.confidence).toBeGreaterThan(0);
    expect(selection.reasons).toHaveLength(1);
  });

  it("returns none for an ambiguous request", () => {
    expect(selectToolGroups("email me the meeting notes")).toEqual({
      groups: [], method: "none", confidence: 0, reasons: ["no tool group matched this request"],
    });
  });

  it("returns none for an empty request", () => {
    expect(selectToolGroups("")).toEqual({
      groups: [], method: "none", confidence: 0, reasons: ["no tool group matched this request"],
    });
  });

  it("returns none when two groups tie", () => {
    expect(selectToolGroups("email the data summary").groups).toEqual([]);
  });

  it("selects two groups when both clearly beat the rest", () => {
    const selection = selectToolGroups("analyse the data in this csv and send an email with the results");
    expect(selection.groups).toEqual(["data", "email"]);
    expect(selection.method).toBe("keyword");
  });

  it("respects a restricted candidate list", () => {
    expect(selectToolGroups("schedule a meeting", ["data", "email"]).groups).toEqual([]);
    expect(selectToolGroups("run python on the csv", ["data", "email"]).groups).toEqual(["data"]);
  });
});

describe("toolScopeForSelection", () => {
  it("returns undefined when no group is selected", () => {
    expect(toolScopeForSelection([])).toBeUndefined();
  });

  it("returns undefined when every server-owning group is selected", () => {
    expect(toolScopeForSelection(["data", "email"])).toBeUndefined();
  });

  it("keeps the selected groups' servers and drops the unselected ones", () => {
    const dataOnly = toolScopeForSelection(["data"])!;
    expect(canUseMcpServer(dataOnly, "data")).toBe(true);
    expect(canUseMcpServer(dataOnly, "email")).toBe(false);
    expect(canUseMcpServer(toolScopeForSelection(["email"])!, "data")).toBe(false);
    expect(canUseMcpServer(toolScopeForSelection(["email"])!, "email")).toBe(true);
  });

  it("keeps the core servers and every custom server", () => {
    const scope = toolScopeForSelection(["meetings"])!;
    expect(scope).toEqual({ deny: ["mcp:data:*", "mcp:email:*"] });
    for (const server of ["agents", "browser", "computer", "device", "notes"]) {
      expect(canUseMcpServer(scope, server)).toBe(true);
    }
    expect(canUseMcpServer(scope, "data")).toBe(false);
    expect(canUseMcpServer(scope, "email")).toBe(false);
  });
});
