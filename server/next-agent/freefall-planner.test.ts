import { describe, expect, it } from "vitest";
import {
  demoPlanner, FreefallSession, parseCommandStream,
  type FreefallCommand, type FreefallExecutor, type PlannerProvider,
} from "./freefall.ts";
import {
  createFreefallDecider, createFreefallPlanner, freefallProvidersFromEnv,
} from "./freefall-planner.ts";
import { CompositeFreefallExecutor, toBrowserAction } from "./freefall-executor.ts";
import { instantLocalPath } from "./openultron.ts";
import type { BrowserAction, BrowserStepResult } from "./browser-executor.ts";

function sseResponse(events: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const event of events) controller.enqueue(encoder.encode(event));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
}
const openAiDelta = (text: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;

async function collect(plan: AsyncIterable<string>): Promise<string> {
  let out = "";
  for await (const chunk of plan) out += chunk;
  return out;
}

describe("provider selection from env keys", () => {
  it("is free-first Groq > Gemini > OpenAI > Claude, blanks ignored", () => {
    const providers = freefallProvidersFromEnv({
      ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o", GOOGLE_API_KEY: "g",
      GROQ_API_KEY: "  ", GEMINI_API_KEY: "gem",
    });
    expect(providers.map((p) => p.id)).toEqual(["gemini", "openai", "anthropic"]);
    expect(freefallProvidersFromEnv({ GROQ_API_KEY: "x", GEMINI_API_KEY: "y" })
      .map((p) => p.id)).toEqual(["groq", "gemini"]);
    expect(freefallProvidersFromEnv({})).toEqual([]);
  });
  it("no key: planner is null (demo fallback), decider stays heuristic", async () => {
    expect(createFreefallPlanner({ env: {} })).toBeNull();
    const decider = createFreefallDecider({ env: {} });
    expect(decider.name).toBe("heuristic-local");
    expect((await decider.decide("risky", "delete it")).answer).toBe(true);
  });
  it("model overrides come from SANREMES_FREEFALL_* env", () => {
    const [groq] = freefallProvidersFromEnv({
      GROQ_API_KEY: "x", SANREMES_FREEFALL_GROQ_MODEL: "custom-model",
    });
    expect(groq?.model).toBe("custom-model");
  });
});

describe("model planner streaming", () => {
  it("streams command lines from Groq SSE, split chunks included", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return sseResponse([
        openAiDelta('navigate https://www.youtube.com\nclick "first '),
        openAiDelta('video"\n'),
        "data: [DONE]\n\n",
      ]);
    }) as typeof fetch;
    const planner = createFreefallPlanner({ env: { GROQ_API_KEY: "test-key" }, fetchFn })!;
    expect(planner.name).toContain("groq");
    const text = await collect(planner.plan("youtube la video play pannu, latest one", null));
    expect(parseCommandStream(text)).toEqual([
      { type: "navigate", url: "https://www.youtube.com" },
      { type: "click", target: "first video" },
    ]);
    expect(calls[0]?.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    const body = JSON.parse(String(calls[0]?.init.body)) as { model: string; stream: boolean };
    expect(body.stream).toBe(true);
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe("Bearer test-key");
  });

  it("fails over to the next provider only before any text streamed", async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(String(url));
      if (String(url).includes("groq")) return new Response("rate limited", { status: 429 });
      return sseResponse([openAiDelta('say "done"\n')]);
    }) as typeof fetch;
    const planner = createFreefallPlanner({
      env: { GROQ_API_KEY: "g", GEMINI_API_KEY: "gem" }, fetchFn,
    })!;
    expect(await collect(planner.plan("explain quantum physics", null))).toContain('say "done"');
    expect(urls[1]).toContain("generativelanguage.googleapis.com");
  });

  it("all providers failing yields a say line with status, never the key", async () => {
    const fetchFn = (async () => new Response("nope", { status: 401 })) as typeof fetch;
    const planner = createFreefallPlanner({ env: { OPENAI_API_KEY: "secret-key-value" }, fetchFn })!;
    const text = await collect(planner.plan("explain quantum physics", null));
    expect(text).toContain("Planner unavailable (openai HTTP 401)");
    expect(text).not.toContain("secret-key-value");
  });

  it("speaks Anthropic Messages streaming shape when only Claude is configured", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchFn = (async (url: string, init: RequestInit) => {
      seen = { url: String(url), init };
      return sseResponse([
        `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text: "scroll down\n" } })}\n\n`,
      ]);
    }) as typeof fetch;
    const planner = createFreefallPlanner({ env: { ANTHROPIC_API_KEY: "ak" }, fetchFn })!;
    expect(await collect(planner.plan("explain quantum physics", null))).toBe("scroll down\n");
    expect(seen!.url).toBe("https://api.anthropic.com/v1/messages");
    expect((seen!.init.headers as Record<string, string>)["x-api-key"]).toBe("ak");
  });
});

describe("fast decider: heuristic + optional small model", () => {
  it("model breaks a negative done answer; risky never reaches the model", async () => {
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      return sseResponse([openAiDelta("yes")]);
    }) as typeof fetch;
    const decider = createFreefallDecider({ env: { GROQ_API_KEY: "g" }, fetchFn });
    expect(decider.name).toContain("heuristic+groq");
    expect((await decider.decide("done", "watch page open, video playing")).answer).toBe(true);
    expect(calls).toBe(1);
    expect((await decider.decide("risky", "scroll down")).answer).toBe(false);
    expect((await decider.decide("for-me", "hey google play music")).answer).toBe(false);
    expect(calls).toBe(1);
  });
  it("model failure keeps the heuristic answer", async () => {
    const fetchFn = (async () => new Response("down", { status: 503 })) as typeof fetch;
    const decider = createFreefallDecider({ env: { GROQ_API_KEY: "g" }, fetchFn });
    const decision = await decider.decide("stale", "nothing obviously wrong");
    expect(decision.answer).toBe(false);
    expect(decision.via).toBe("heuristic-local");
  });
});

describe("acceptance: 'YouTube open panni play pannu' without a model key", () => {
  it("instant grammar maps it to navigate + wait + click first video", () => {
    const instant = instantLocalPath("YouTube open panni play pannu");
    expect(instant.intent).toBe("youtube-play");
    expect(instant.commands).toEqual([
      "navigate https://www.youtube.com", "wait 2000", 'click "first video"',
    ]);
    // A named video is not silently replaced with the first one.
    expect(instantLocalPath("youtube open panni anirudh song play pannu").commands).toBeUndefined();
  });

  it("demo planner drives it through the session gate in drive mode", async () => {
    const calls: FreefallCommand[] = [];
    const executor: FreefallExecutor = {
      name: "fake", backgroundCapable: true,
      async execute(cmd) { calls.push(cmd); return { ok: true, detail: "verified" }; },
    };
    const session = new FreefallSession("drive", executor, undefined, demoPlanner);
    const results = await session.runGoal("YouTube open panni play pannu", 1000);
    expect(calls).toEqual([
      { type: "navigate", url: "https://www.youtube.com" },
      { type: "wait", ms: 2000 },
      { type: "click", target: "first video" },
    ]);
    expect(results.every((r) => r.executed)).toBe(true);
    const status = session.status(1100) as { lastRun: { attempts: number; verified: boolean } };
    expect(status.lastRun).toMatchObject({ attempts: 1, verified: true });
  });

  it("model planner also takes the instant path, no model call spent", async () => {
    let calls = 0;
    const fetchFn = (async () => { calls++; return new Response("x", { status: 500 }); }) as typeof fetch;
    const planner = createFreefallPlanner({ env: { GROQ_API_KEY: "g" }, fetchFn })!;
    const text = await collect(planner.plan("YouTube open panni play pannu", null));
    expect(parseCommandStream(text)).toHaveLength(3);
    expect(calls).toBe(0);
  });

  it("executor maps first-video to a first-match thumbnail click and verifies the watch page", async () => {
    expect(toBrowserAction({ type: "click", target: "first video" }))
      .toMatchObject({ type: "click", first: true });
    const browserWith = (url: string) => ({
      running: true,
      async act(action: BrowserAction): Promise<BrowserStepResult> {
        return { ok: true, status: "done", action: action.type, detail: "done",
          verified: true, verifyDetail: "checked",
          snapshot: { url, title: "YouTube", aria: "", elements: [], labels: [],
            text: "", fingerprint: "f", captcha: false } };
      },
    });
    const windows = { async dispatch() {
      return { ok: false, state: "not-paired" as const, surface: "windows-uia" as const, detail: "not paired" };
    } };
    const playing = new CompositeFreefallExecutor({
      browser: () => browserWith("https://www.youtube.com/watch?v=abc"), windows: () => windows,
    });
    const ok = await playing.execute({ type: "click", target: "first video" }, "drive");
    expect(ok.ok).toBe(true);
    expect(ok.detail).toContain("verified watch page");
    const stuck = new CompositeFreefallExecutor({
      browser: () => browserWith("https://www.youtube.com/"), windows: () => windows,
    });
    const bad = await stuck.execute({ type: "click", target: "first video" }, "drive");
    expect(bad.ok).toBe(false);
    expect(bad.detail).toContain("verify failed");
  });
});

describe("verify / retry / replan loop", () => {
  function scriptedPlanner(plans: string[]): PlannerProvider & { feedbacks: Array<string | undefined> } {
    const feedbacks: Array<string | undefined> = [];
    return {
      name: "scripted", feedbacks,
      async *plan(_goal, _screen, feedback) {
        feedbacks.push(feedback);
        yield plans[Math.min(feedbacks.length - 1, plans.length - 1)]!;
      },
    };
  }

  it("replans with failure feedback and succeeds on attempt 2", async () => {
    let clicks = 0;
    const executor: FreefallExecutor = {
      name: "flaky", backgroundCapable: true,
      async execute() {
        clicks++;
        return clicks === 1
          ? { ok: false, detail: "element not found" }
          : { ok: true, detail: "verified" };
      },
    };
    const planner = scriptedPlanner(['click "Play"\n', 'wait 500\nclick "Play"\n']);
    const session = new FreefallSession("drive", executor, undefined, planner);
    const results = await session.runGoal("play the video", 1000);
    expect(planner.feedbacks[1]).toContain("failed: element not found");
    expect(results.at(-1)?.executed).toBe(true);
    const status = session.status(1100) as { lastRun: { attempts: number; verified: boolean } };
    expect(status.lastRun).toMatchObject({ attempts: 2, verified: true });
  });

  it("caps at 3 attempts when execution keeps failing", async () => {
    const executor: FreefallExecutor = {
      name: "broken", backgroundCapable: true,
      async execute() { return { ok: false, detail: "still broken" }; },
    };
    const planner = scriptedPlanner(['click "Play"\n']);
    const session = new FreefallSession("drive", executor, undefined, planner);
    await session.runGoal("play the video", 1000);
    expect(planner.feedbacks).toHaveLength(3);
    const status = session.status(1100) as { lastRun: { attempts: number; verified: boolean } };
    expect(status.lastRun).toMatchObject({ attempts: 3, verified: false });
  });

  it("never replans past a confirm pause or in dry-run", async () => {
    const executor: FreefallExecutor = {
      name: "fake", backgroundCapable: true,
      async execute() { return { ok: true, detail: "done" }; },
    };
    const sendPlanner = scriptedPlanner(['click "Send"\n']);
    const drive = new FreefallSession("drive", executor, undefined, sendPlanner);
    const paused = await drive.runGoal("send it", 1000);
    expect(paused[0]?.confirmId).toBeTruthy();
    expect(sendPlanner.feedbacks).toHaveLength(1);

    const dryPlanner = scriptedPlanner(['click "Play"\n']);
    const dry = new FreefallSession("dry-run", executor, undefined, dryPlanner);
    await dry.runGoal("play the video", 1000);
    expect(dryPlanner.feedbacks).toHaveLength(1);
  });
});
