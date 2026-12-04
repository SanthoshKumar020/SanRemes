import { describe, expect, it } from "vitest";

import type { AutoPickCandidate } from "../auto-pick.ts";
import { buildClassifyPrompt, keywordRoute, parseClassifyReply, routeRequest, type RouteTarget } from "./task-router.ts";

const DATA_BOT: AutoPickCandidate = {
  id: "pipeline-bot",
  name: "Pipeline",
  title: "Data pipeline engineer",
  description: "Builds ETL pipelines with Databricks and PySpark, cleans CSV files",
  soul: "You transform messy data into clean tables.",
  tryAsking: ["Clean my CSV", "Build a Databricks pipeline"],
  category: "data",
  installed: true,
};

const DEV_BOT: AutoPickCandidate = {
  id: "debug-bot",
  name: "Debugger",
  title: "Code debugger",
  description: "Fixes bugs and explains TypeScript errors",
  soul: "You debug code.",
  tryAsking: ["Fix my bug"],
  category: "dev",
  installed: true,
};

const DATA_SYSTEM: RouteTarget = {
  id: "sys-data",
  name: "Data System",
  description: "Data pipelines, warehouses and ETL delivery",
  kind: "system",
};

const HIRING_ROLE: RouteTarget = {
  id: "role-hiring",
  name: "Recruitment",
  description: "Hiring, interviews and candidate screening",
  kind: "role",
};

describe("routeRequest", () => {
  it("picks the data bot deterministically for a CSV transform request", async () => {
    const decision = await routeRequest({
      text: "transform this CSV into a clean table with Databricks",
      attachments: [{ name: "sales.csv", kind: "file" }],
      bots: [DATA_BOT, DEV_BOT],
    });
    expect(decision.method).toBe("auto-pick");
    expect(decision.target?.id).toBe("pipeline-bot");
  });

  it("an explicitly named bot wins without calling the model", async () => {
    const decision = await routeRequest({
      text: "ask Pipeline to clean this file",
      bots: [DATA_BOT, DEV_BOT],
      classify: async () => {
        throw new Error("must not be called");
      },
    });
    expect(decision.method).toBe("explicit");
    expect(decision.target?.id).toBe("pipeline-bot");
  });

  it("the LLM tier can route to a System auto-pick cannot see", async () => {
    const decision = await routeRequest({
      text: "set up the data warehouse delivery for the new client",
      bots: [DEV_BOT],
      systems: [DATA_SYSTEM],
      classify: async () => JSON.stringify({ targetId: "sys-data", confidence: 0.9, reason: "warehouse delivery" }),
    });
    expect(decision.method).toBe("llm");
    expect(decision.target?.id).toBe("sys-data");
  });

  it("a failing classifier falls through to auto-pick", async () => {
    const decision = await routeRequest({
      text: "transform this CSV into a clean table with Databricks",
      attachments: [{ name: "sales.csv", kind: "file" }],
      bots: [DATA_BOT, DEV_BOT],
      classify: async () => {
        throw new Error("model down");
      },
    });
    expect(decision.method).toBe("auto-pick");
    expect(decision.target?.id).toBe("pipeline-bot");
  });

  it("a malformed classifier reply falls through to auto-pick", async () => {
    const decision = await routeRequest({
      text: "transform this CSV into a clean table with Databricks",
      attachments: [{ name: "sales.csv", kind: "file" }],
      bots: [DATA_BOT, DEV_BOT],
      classify: async () => "not json at all",
    });
    expect(decision.method).toBe("auto-pick");
    expect(decision.target?.id).toBe("pipeline-bot");
  });

  it("a low-confidence classifier pick falls through", async () => {
    const decision = await routeRequest({
      text: "transform this CSV into a clean table with Databricks",
      attachments: [{ name: "sales.csv", kind: "file" }],
      bots: [DATA_BOT, DEV_BOT],
      systems: [DATA_SYSTEM],
      classify: async () => JSON.stringify({ targetId: "sys-data", confidence: 0.4, reason: "maybe" }),
    });
    expect(decision.method).toBe("auto-pick");
    expect(decision.target?.id).toBe("pipeline-bot");
  });

  it("keyword overlap routes to a Company role when nothing else matches", async () => {
    const decision = await routeRequest({
      text: "help me run recruitment interviews this week",
      bots: [DEV_BOT],
      roles: [HIRING_ROLE],
    });
    expect(decision.method).toBe("keyword");
    expect(decision.target?.id).toBe("role-hiring");
  });

  it("returns none when the request asks the Chief to keep the work", async () => {
    const decision = await routeRequest({
      text: "do it yourself, do not hand this off to anyone",
      bots: [DATA_BOT, DEV_BOT],
      systems: [DATA_SYSTEM],
    });
    expect(decision.target).toBeNull();
    expect(decision.method).toBe("none");
  });
});

describe("parseClassifyReply", () => {
  it("reads a fenced JSON reply", () => {
    const parsed = parseClassifyReply('```json\n{"targetId": "sys-data", "confidence": 0.8, "reason": "fits"}\n```', [DATA_SYSTEM]);
    expect(parsed?.target.id).toBe("sys-data");
    expect(parsed?.confidence).toBe(0.8);
  });

  it("rejects an unknown target id", () => {
    expect(parseClassifyReply('{"targetId": "nope", "confidence": 0.9}', [DATA_SYSTEM])).toBeNull();
  });

  it("rejects a null pick and an out-of-range confidence", () => {
    expect(parseClassifyReply('{"targetId": null, "confidence": 0.9}', [DATA_SYSTEM])).toBeNull();
    expect(parseClassifyReply('{"targetId": "sys-data", "confidence": 2}', [DATA_SYSTEM])).toBeNull();
  });
});

describe("buildClassifyPrompt", () => {
  it("lists every target with its id", () => {
    const prompt = buildClassifyPrompt("do data work", [DATA_SYSTEM, HIRING_ROLE]);
    expect(prompt).toContain("sys-data");
    expect(prompt).toContain("role-hiring");
    expect(prompt).toContain("do data work");
  });
});

describe("keywordRoute", () => {
  it("needs a clear lead over the runner-up", () => {
    const tied: RouteTarget[] = [
      { id: "a", name: "Alpha", description: "shared words here", kind: "system" },
      { id: "b", name: "Beta", description: "shared words here", kind: "system" },
    ];
    expect(keywordRoute("shared words", tied)).toBeNull();
  });
});
