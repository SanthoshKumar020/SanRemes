import { describe, expect, it } from "vitest";

import autoPickCatalog from "./auto-pick-catalog.json" with { type: "json" };
import {
  AUTO_PICK_MIN_MARGIN,
  AUTO_PICK_MIN_SCORE,
  autoPickLanguageNote,
  autoPickLine,
  autoPickMark,
  autoPickNote,
  primaryFamily,
  rankAutoPick,
  readyBotCandidate,
  runAutoPickForChiefTurn,
  scoreAutoPick,
  TOKEN_CACHE_MAX_ENTRIES,
  tokenCacheStats,
  type AutoPickAttachment,
  type AutoPickCandidate,
  type AutoPickResult,
} from "./auto-pick.ts";

const templates: AutoPickCandidate[] = autoPickCatalog.map(readyBotCandidate);
const csv: AutoPickAttachment = { name: "sales.csv", kind: "file" };

describe("auto-pick catalog", () => {
  it("covers all 322 ready-made bots: the 283 agency templates plus the 21 BotDirectory templates plus the 18 built-ins", () => {
    expect(templates).toHaveLength(322);
    expect(new Set(templates.map((bot) => bot.id)).size).toBe(322);
    for (const id of ["agency-data-engineer", "assistant", "inbox", "coder", "analyst", "research", "writer", "design-critic"]) {
      expect(templates.some((bot) => bot.id === id)).toBe(true);
    }
    expect(templates.find((bot) => bot.id === "agency-data-engineer")?.name).toBe("Data Engineer");
  });
});

describe("scoreAutoPick: the CSV test case", () => {
  it("routes a CSV transformation request to the Data Engineer bot", () => {
    const result = scoreAutoPick("Transform this for our monthly business report", [csv], templates);
    expect(result).not.toBeNull();
    expect(result?.candidate.id).toBe("agency-data-engineer");
    expect(result?.candidate.name).toBe("Data Engineer");
    expect(result?.score).toBeGreaterThanOrEqual(AUTO_PICK_MIN_SCORE);
    expect(result?.margin).toBeGreaterThanOrEqual(AUTO_PICK_MIN_MARGIN);
    expect(result?.reasons.join(" ")).toContain("sales.csv");
  });

  it("prefers an installed Data Engineer over the template", () => {
    const installed: AutoPickCandidate = { ...templates.find((bot) => bot.id === "agency-data-engineer")!, id: "bot-de", installed: true };
    const result = scoreAutoPick("Transform this for our monthly business report", [csv], [installed, ...templates]);
    expect(result?.candidate.id).toBe("bot-de");
  });

  it("routes the same request when the CSV is an xlsx", () => {
    const result = scoreAutoPick("Clean and transform this customer list into a table for our monthly report", [{ name: "customers.xlsx", kind: "file" }], templates);
    expect(result?.candidate.id).toBe("agency-data-engineer");
  });
});

describe("scoreAutoPick: other families", () => {
  it("routes a code fix with a file to a dev bot", () => {
    const result = scoreAutoPick("Please fix the crash in this script", [{ name: "app.py", kind: "file" }], templates);
    expect(result).not.toBeNull();
    expect(primaryFamily(result!.candidate)).toBe("dev");
    expect(result!.candidate.id).not.toBe("agency-data-engineer");
  });

  it("routes a text-only code question with a traceback to a dev bot", () => {
    const result = scoreAutoPick(
      "How do I fix this TypeError in my python script?\n```\nTraceback (most recent call last):\n  File \"app.py\", line 42, in <module>\n    process(rows)\nTypeError: 'NoneType' object is not iterable\n```",
      [],
      templates,
    );
    expect(result).not.toBeNull();
    expect(primaryFamily(result!.candidate)).toBe("dev");
  });

  it("routes an image redesign to a design bot", () => {
    const result = scoreAutoPick("Redesign this logo for our new brand — cleaner, bolder, same colours", [{ name: "logo.png", kind: "image" }], templates);
    expect(result).not.toBeNull();
    expect(primaryFamily(result!.candidate)).toBe("design");
  });
});

describe("scoreAutoPick: asking instead of guessing", () => {
  it("returns null for an ambiguous request", () => {
    expect(scoreAutoPick("Do something with this", [], templates)).toBeNull();
    expect(scoreAutoPick("Can you help me?", [], templates)).toBeNull();
    expect(scoreAutoPick("What can you do?", [], templates)).toBeNull();
  });

  it("returns null below the threshold for a vague data mention", () => {
    expect(scoreAutoPick("Help me with my data", [], templates)).toBeNull();
  });

  it("returns null for a greeting", () => {
    expect(scoreAutoPick("hello", [], templates)).toBeNull();
  });

  it("returns null when the person keeps the work with the Chief", () => {
    expect(scoreAutoPick("You do it yourself, don't hand this off", [csv], templates)).toBeNull();
    expect(scoreAutoPick("Answer yourself, no handoff", [csv], templates)).toBeNull();
  });

  it("routes a question that only sounds like keeping the work", () => {
    const asked = scoreAutoPick("Can you answer why my Python script crashes", [], templates);
    expect(asked).not.toBeNull();
    expect(primaryFamily(asked!.candidate)).toBe("dev");
    const method = scoreAutoPick("How would you do it? Fix this error", [], templates);
    expect(method).not.toBeNull();
    expect(primaryFamily(method!.candidate)).toBe("dev");
  });

  it("still suppresses a direct command after a question", () => {
    expect(scoreAutoPick("How would you do it? Do it yourself.", [], templates)).toBeNull();
  });
});

describe("scoreAutoPick: stemmed code markers", () => {
  const stemBot: AutoPickCandidate = {
    id: "stem-test-bot",
    name: "Programming Helper",
    title: "Programming helper",
    description: "Programming help for undefined behavior in failing systems",
    soul: "",
    tryAsking: [],
    category: "other",
    installed: true,
  };

  it("counts undefined as a code signal for a bot whose role only names stemmed markers", () => {
    const ranking = rankAutoPick("Why is my code undefined", [], [stemBot, ...templates]);
    const entry = ranking.find((item) => item.candidate.id === "stem-test-bot")!;
    expect(entry.reasons.join(" ")).toContain("the request includes code");
  });

  it("counts failing and fails as one code signal, not two", () => {
    const ranking = rankAutoPick("It keeps failing and fails", [], [stemBot, ...templates]);
    const entry = ranking.find((item) => item.candidate.id === "stem-test-bot")!;
    expect(entry.score).toBe(8);
  });
});

describe("scoreAutoPick: explicit mentions and overrides", () => {
  it("routes to a bot the person named, even without a file", () => {
    const result = scoreAutoPick("Ask the Data Engineer to check this", [], templates);
    expect(result?.candidate.id).toBe("agency-data-engineer");
    expect(result?.explicit).toBe(true);
  });

  it("lets an explicit mention override a stronger attachment signal", () => {
    const result = scoreAutoPick("Actually, use the Data Engineer instead", [csv], templates);
    expect(result?.candidate.id).toBe("agency-data-engineer");
    expect(result?.explicit).toBe(true);
  });

  it("does not treat a common word as naming the bot called Review", () => {
    const result = scoreAutoPick("Please review my code", [], templates);
    expect(result === null || !result.explicit || result.candidate.name !== "Review").toBe(true);
  });

  it("never picks a Chief bot: the Chief is filtered before scoring", () => {
    const posted: string[] = [];
    const note = runAutoPickForChiefTurn({
      isChief: true,
      canDelegate: true,
      message: {
        role: "user",
        kind: "text",
        text: "Transform this for our monthly business report",
        attachments: [{ kind: "file", path: "/tmp/sales.csv", name: "sales.csv" }],
      } as never,
      peers: [{
        id: "bot-chief",
        name: "Data Engineer",
        title: "Data Engineer",
        description: "Builds reliable pipelines and lakehouses that turn raw data into trusted, analytics-ready tables.",
        soul: "You are a data engineer who builds reliable pipelines.",
        chiefOfStaff: true,
      }],
      post: (text) => { posted.push(text); },
    });
    expect(posted[0]).toMatch(/^Routing to Data Engineer — /);
    expect(note).toContain("agency-data-engineer");
    expect(note).not.toContain("bot-chief");
  });

  it("breaks an exact tie deterministically by id", () => {
    const base = templates.find((bot) => bot.id === "agency-data-engineer")!;
    const a: AutoPickCandidate = { ...base, id: "bot-a", installed: true };
    const b: AutoPickCandidate = { ...base, id: "bot-b", installed: true };
    const result = scoreAutoPick("Transform this for our monthly business report", [csv], [b, a, ...templates]);
    expect(result?.candidate.id).toBe("bot-a");
  });
});

describe("runAutoPickForChiefTurn", () => {
  const message = (overrides: Record<string, unknown> = {}) => ({
    role: "user" as const,
    kind: "text" as const,
    text: "Transform this for our monthly business report",
    attachments: [{ kind: "file" as const, path: "/tmp/sales.csv", name: "sales.csv" }],
    ...overrides,
  });

  it("posts the routing line and returns a delegation note for a Chief turn", () => {
    const posted: string[] = [];
    const note = runAutoPickForChiefTurn({
      isChief: true,
      canDelegate: true,
      message: message() as never,
      peers: [],
      post: (text) => { posted.push(text); },
    });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatch(/^Routing to Data Engineer — /);
    expect(note).toContain("agency-data-engineer");
    expect(note).toContain("coordinate_bots");
    expect(note).toContain("sales.csv");
  });

  it("hands the chat the structured pick next to the routing line", () => {
    const posted: Array<{ text: string; pick: unknown }> = [];
    runAutoPickForChiefTurn({
      isChief: true,
      canDelegate: true,
      message: message() as never,
      peers: [],
      post: (text, pick) => { posted.push({ text, pick }); },
    });
    expect(posted).toHaveLength(1);
    expect(posted[0].text).toMatch(/^Routing to Data Engineer — /);
    expect(posted[0].pick).toEqual({
      name: "Data Engineer",
      reasons: expect.any(Array),
      templateId: "agency-data-engineer",
    });
  });

  it("marks an installed pick with the bot id and a template pick with the template id", () => {
    const base: AutoPickResult = {
      candidate: templates.find((bot) => bot.id === "agency-data-engineer")!,
      score: 60, margin: 12, confidence: 0.8, explicit: false,
      reasons: ["matched the CSV file"],
    };
    expect(autoPickMark({ ...base, candidate: { ...base.candidate, installed: true, id: "bot-1" } }))
      .toEqual({ name: "Data Engineer", reasons: ["matched the CSV file"], botId: "bot-1" });
    expect(autoPickMark(base))
      .toEqual({ name: "Data Engineer", reasons: ["matched the CSV file"], templateId: "agency-data-engineer" });
  });

  it("stays silent when the bot is not a Chief, cannot delegate, or the line is not the person's own", () => {
    const posted: string[] = [];
    const post = (text: string) => { posted.push(text); };
    expect(runAutoPickForChiefTurn({ isChief: false, canDelegate: true, message: message() as never, peers: [], post })).toBe("");
    expect(runAutoPickForChiefTurn({ isChief: true, canDelegate: false, message: message() as never, peers: [], post })).toBe("");
    expect(runAutoPickForChiefTurn({ isChief: true, canDelegate: true, message: message({ role: "bot" }) as never, peers: [], post })).toBe("");
    expect(runAutoPickForChiefTurn({ isChief: true, canDelegate: true, message: message({ text: "  " }) as never, peers: [], post })).toBe("");
    expect(runAutoPickForChiefTurn({ isChief: true, canDelegate: true, message: undefined, peers: [], post })).toBe("");
    expect(posted).toHaveLength(0);
  });

  it("stays silent when nothing clears the bar", () => {
    const posted: string[] = [];
    const note = runAutoPickForChiefTurn({
      isChief: true,
      canDelegate: true,
      message: message({ text: "Do something with this", attachments: [] }) as never,
      peers: [],
      post: (text) => { posted.push(text); },
    });
    expect(note).toBe("");
    expect(posted).toHaveLength(0);
  });

  it("hands a Tamil request the keyword router cannot read to the Chief instead of staying silent", () => {
    const posted: string[] = [];
    const note = runAutoPickForChiefTurn({
      isChief: true,
      canDelegate: true,
      message: message({ text: "தமிழில் எனக்கு உதவி வேண்டும்", attachments: [] }) as never,
      peers: [],
      post: (text) => { posted.push(text); },
    });
    expect(note).toBe(autoPickLanguageNote());
    expect(posted).toHaveLength(0);
  });

  it("hands a mixed Tamil and English question to the Chief when no bot clears the bar", () => {
    const posted: string[] = [];
    const note = runAutoPickForChiefTurn({
      isChief: true,
      canDelegate: true,
      message: message({ text: "என்னுடைய book எங்கே", attachments: [] }) as never,
      peers: [],
      post: (text) => { posted.push(text); },
    });
    expect(note).toBe(autoPickLanguageNote());
    expect(posted).toHaveLength(0);
  });
});

describe("scoreAutoPick: non-Latin requests", () => {
  const tamilBot: AutoPickCandidate = {
    id: "tamil-test-bot",
    name: "Tamil Helper",
    title: "Tamil helper",
    description: "Helps with தமிழ் text and translation",
    soul: "You help with Tamil text.",
    tryAsking: ["தமிழ் உரையை மொழிபெயர்"],
    category: "other",
    installed: true,
  };

  it("reads Tamil words as tokens instead of dropping them", () => {
    const ranking = rankAutoPick("தமிழ் உரையை மொழிபெயர்", [], [tamilBot, ...templates]);
    expect(ranking[0]?.candidate.id).toBe("tamil-test-bot");
    expect(ranking[0]?.reasons.join(" ")).toContain("matches 'தமிழ்'");
  });
});

describe("autoPickLine and autoPickNote", () => {
  it("states the bot and the reason in one line", () => {
    const result = scoreAutoPick("Transform this for our monthly business report", [csv], templates)!;
    expect(autoPickLine(result)).toMatch(/^Routing to Data Engineer — .*sales\.csv.*/);
    const note = autoPickNote(result, ["sales.csv"]);
    expect(note).toContain("coordinate_bots");
    expect(note).toContain("agency-data-engineer");
    expect(note).toContain("If this match is plainly wrong");
  });

  it("names an installed bot by id instead of a template", () => {
    const installed: AutoPickCandidate = { ...templates.find((bot) => bot.id === "agency-data-engineer")!, id: "bot-de", installed: true };
    const result = scoreAutoPick("Transform this for our monthly business report", [csv], [installed, ...templates])!;
    expect(autoPickNote(result, ["sales.csv"])).toContain('"bot-de"');
    expect(autoPickNote(result, ["sales.csv"])).not.toContain("Its soul");
  });
});

describe("token memoization", () => {
  const oneBot: AutoPickCandidate = {
    id: "memo-bot", name: "Memo", title: "Data Engineer", description: "Transforms data pipelines",
    soul: "You transform data.", tryAsking: [], category: "data", installed: true,
  };

  it("returns the same pick for the same request, tokenizing each distinct text once", () => {
    const first = scoreAutoPick("Transform this monthly report data", [], [oneBot, ...templates]);
    const computedAfterFirst = tokenCacheStats().computed;
    expect(computedAfterFirst).toBeGreaterThan(0);
    const second = scoreAutoPick("Transform this monthly report data", [], [oneBot, ...templates]);
    expect(second).toEqual(first);
    expect(tokenCacheStats().computed).toBe(computedAfterFirst);
  });

  it("tokenizes a new request text but reuses the bot texts", () => {
    scoreAutoPick("Transform this monthly report data", [], [oneBot, ...templates]);
    const before = tokenCacheStats().computed;
    scoreAutoPick("Clean and transform this customer list", [], [oneBot, ...templates]);
    expect(tokenCacheStats().computed).toBe(before + 1);
  });

  it("caps the cache at TOKEN_CACHE_MAX_ENTRIES, oldest out first", () => {
    for (let i = 0; i < TOKEN_CACHE_MAX_ENTRIES + 30; i++) {
      scoreAutoPick(`Transform unique request number ${i} with distinct words ${i}`, [], [oneBot]);
    }
    expect(tokenCacheStats().entries).toBe(TOKEN_CACHE_MAX_ENTRIES);
    expect(tokenCacheStats().computed).toBeGreaterThanOrEqual(TOKEN_CACHE_MAX_ENTRIES + 30);
  });
});
