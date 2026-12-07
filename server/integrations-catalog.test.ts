import { describe, expect, it } from "vitest";

import { catalogCounts, catalogTool, freeMcpServers, INTEGRATION_CATALOG } from "./integrations-catalog.ts";

describe("integration catalog", () => {
  it("surfaces all 42 research tools, each with a unique id and complete fields", () => {
    expect(INTEGRATION_CATALOG).toHaveLength(42);
    const ids = INTEGRATION_CATALOG.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of INTEGRATION_CATALOG) {
      expect(entry.name.trim()).not.toBe("");
      expect(["software", "business"]).toContain(entry.category);
      expect(["one-click", "token", "manual", "paid", "impossible"]).toContain(entry.label);
      for (const field of [entry.connect, entry.cost, entry.note, entry.setup, entry.sanremes]) {
        expect(field.trim()).not.toBe("");
      }
    }
  });

  it("labels match the research table per row", () => {
    expect(catalogTool("vercel")?.label).toBe("one-click");
    expect(catalogTool("github")?.label).toBe("token");
    expect(catalogTool("gmail")?.label).toBe("one-click");
    expect(catalogTool("x")?.label).toBe("paid");
    expect(catalogTool("linkedin")?.label).toBe("manual");
    expect(catalogTool("shopify")?.label).toBe("one-click");
    expect(catalogTool("razorpay")?.label).toBe("token");
    expect(catalogTool("whatsapp-business")?.label).toBe("manual");
    expect(catalogTool("teachable")?.label).toBe("paid");
  });

  it("counts the labels and names the six impossible tools", () => {
    expect(catalogCounts(INTEGRATION_CATALOG)).toEqual({
      "one-click": 16,
      token: 13,
      manual: 5,
      paid: 2,
      impossible: 6,
    });
    const impossible = INTEGRATION_CATALOG.filter((entry) => entry.label === "impossible").map((entry) => entry.id).sort();
    expect(impossible).toEqual(["jane", "opentable", "practo", "tally", "toast", "zomato-swiggy"]);
  });

  it("flags the Vercel Hobby non-commercial rule on the Vercel row", () => {
    const vercel = catalogTool("vercel");
    expect(vercel?.cost).toContain("Pro $20/mo");
    expect(vercel?.note).toContain("non-commercial");
  });

  it("reads the remote MCP servers from the curated JSON instead of duplicating them", () => {
    const servers = freeMcpServers();
    expect(servers).toHaveLength(14);
    expect(servers.map((server) => server.id)).toContain("github");
    expect(servers.map((server) => server.id)).toContain("figma");
    const figma = servers.find((server) => server.id === "figma");
    expect(figma?.gated).toBe(true);
    const github = servers.find((server) => server.id === "github");
    expect(github?.url).toBe("https://api.githubcopilot.com/mcp/");
  });
});
