// Ticketed-task queue over HTTP. GET /api/tasks lists; POST creates; POST /api/tasks/:id/claim checks a task out
// to one bot; POST /api/tasks/:id/complete and /fail release it and record the outcome.
// This is the queue, not the conversation tasks in routes/tasks.ts.
import { z } from "zod";

import { taskAttemptSchema, taskStateSchema } from "../../shared/tasks.ts";
import { recordShadowReview, reviewsFor, shadowArmyBlockers } from "../shadow-army.ts";
import { failedAttempts, type TasksStore } from "../tasks-store.ts";
import { rungBlockers } from "../rung.ts";
import { PASS, type RouteHandler } from "./table.ts";

export const TASKS_PATH = "/api/tasks";

export interface TaskQueueRouteDeps {
  store: TasksStore;
  /** Absent, a bot id is taken as given; present, an unknown id is refused. */
  botExists?(id: string): boolean;
}

const isJson = (req: { headers: Record<string, string | string[] | undefined> }): boolean =>
  String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase() === "application/json";

const createBody = z.object({
  title: z.string().min(1).max(300),
  goal: z.string().max(5000).optional(),
  assigneeBotId: z.string().max(128).nullable().optional(),
  sourceThreadId: z.string().max(128).optional(),
  sourceThreadTitle: z.string().max(300).optional(),
  sourceKind: z.enum(["bot", "group"]).optional(),
  sourceOwnerId: z.string().max(128).optional(),
  shadowReviewRequired: z.boolean().optional(),
}).strict();
const claimBody = z.object({ botId: z.string().max(128) }).strict();
const finishBody = z.object({ botId: z.string().max(128), result: z.string().max(500).optional(), codeRef: z.string().max(256).optional() }).strict();
const importBody = z.object({
  version: z.literal(1),
  exportedAt: z.number().optional(),
  task: z.object({
    title: z.string().min(1).max(300),
    goal: z.string().max(5000).optional(),
    assigneeBotId: z.string().max(128).nullable().optional(),
    history: z.array(taskAttemptSchema).max(100).optional(),
  }),
}).strict();
const ACTION = /^([\w-]{1,128})\/(claim|complete|fail|start|requeue)$/u;
const EXPORT = /^([\w-]{1,128})\/export$/u;
const TESTS = /^([\w-]{1,128})\/(tests|test-results)$/u;
const SHADOW = /^([\w-]{1,128})\/(shadow-review|shadow-review-required)$/u;
const testsBody = z.object({ tests: z.array(z.string().min(1).max(200)).max(50) }).strict();
const testResultBody = z.object({ test: z.string().min(1).max(200), result: z.enum(["pass", "fail"]) }).strict();
const shadowReviewBody = z.object({
  authorModelFamily: z.string().min(1).max(128),
  reviewerModelFamily: z.string().min(1).max(128),
  verdict: z.enum(["pass", "fail"]),
  codeRef: z.string().max(256).optional(),
  deletedAssertions: z.array(z.string().min(1).max(200)).max(50).optional(),
  note: z.string().max(500).optional(),
}).strict();
const shadowRequiredBody = z.object({ required: z.boolean() }).strict();

export function createTaskQueueRoutes(deps: TaskQueueRouteDeps): RouteHandler {
  const { store } = deps;
  const state = () => ({ version: store.version, tasks: store.list() });
  return async ({ req, res, url, path, method, auth, json, readBody }) => {
    if (path === TASKS_PATH) {
      if (method === "GET") {
        const wanted = url.searchParams.get("state");
        if (wanted !== null && !taskStateSchema.safeParse(wanted).success) {
          return json(res, 400, { error: "state must be queued, claimed, running, done or failed" });
        }
        return json(res, 200, { version: store.version, tasks: store.list(wanted === null ? undefined : taskStateSchema.parse(wanted)) });
      }
      if (method !== "POST") return json(res, 405, { error: "Use GET or POST." });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = createBody.safeParse(await readBody(req, 64_000));
      if (!body.success) return json(res, 400, { error: "Send a title for the task." });
      if (body.data.assigneeBotId && deps.botExists && !deps.botExists(body.data.assigneeBotId)) {
        return json(res, 400, { error: "No such bot." });
      }
      return json(res, 201, { task: store.create(body.data) });
    }
    if (!path.startsWith(`${TASKS_PATH}/`)) return PASS;
    if (path === `${TASKS_PATH}/import`) {
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const parsed = importBody.safeParse(await readBody(req, 64_000));
      if (!parsed.success) return json(res, 400, { error: "Send a version 1 task export." });
      if (parsed.data.task.assigneeBotId && deps.botExists && !deps.botExists(parsed.data.task.assigneeBotId)) {
        return json(res, 400, { error: "No such bot." });
      }
      return json(res, 201, { task: store.importTask(parsed.data.task), ...state() });
    }
    const exported = EXPORT.exec(path.slice(TASKS_PATH.length + 1));
    if (exported) {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      const task = store.get(exported[1]!);
      if (!task) return json(res, 404, { error: "no such task" });
      return json(res, 200, { version: 1, exportedAt: Date.now(), task });
    }
    const action = ACTION.exec(path.slice(TASKS_PATH.length + 1));
    if (!action) {
      const shadow = SHADOW.exec(path.slice(TASKS_PATH.length + 1));
      if (shadow) {
        if (method !== "POST") return json(res, 405, { error: "Use POST." });
        if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
        const target = store.get(shadow[1]!);
        if (!target) return json(res, 404, { error: "no such task" });
        if (shadow[2] === "shadow-review-required") {
          const body = shadowRequiredBody.safeParse(await readBody(req, 4096));
          if (!body.success) return json(res, 400, { error: "Send required true or false." });
          const saved = store.setShadowReviewRequired(shadow[1]!, body.data.required);
          if (saved === null) return json(res, 404, { error: "no such task" });
          if (saved === "finished") return json(res, 409, { error: "That task is already finished." });
          return json(res, 200, { task: saved, ...state() });
        }
        const body = shadowReviewBody.safeParse(await readBody(req, 4096));
        if (!body.success) return json(res, 400, { error: "Send the author and reviewer model families and a pass or fail verdict." });
        const review = recordShadowReview(shadow[1]!, body.data, store.dataDir);
        if (!review) return json(res, 400, { error: "That review cannot be recorded." });
        return json(res, 200, { review, task: store.get(shadow[1]!), ...state() });
      }
      const tests = TESTS.exec(path.slice(TASKS_PATH.length + 1));
      if (!tests) return json(res, 404, { error: "no such task" });
      if (method !== "POST") return json(res, 405, { error: "Use POST." });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      if (tests[2] === "tests") {
        const body = testsBody.safeParse(await readBody(req, 64_000));
        if (!body.success) return json(res, 400, { error: "Send tests as a list of up to 50 names." });
        const saved = store.setApprovedTests(tests[1]!, body.data.tests);
        if (saved === null) return json(res, 404, { error: "no such task" });
        if (saved === "finished") return json(res, 409, { error: "That task is already finished." });
        return json(res, 200, { task: saved, ...state() });
      }
      const body = testResultBody.safeParse(await readBody(req, 4096));
      if (!body.success) return json(res, 400, { error: "Send a test name and pass or fail." });
      const saved = store.recordTestResult(tests[1]!, body.data.test, body.data.result);
      if (saved === null) return json(res, 404, { error: "no such task" });
      if (saved === "finished") return json(res, 409, { error: "That task is already finished." });
      if (saved === "not-approved") return json(res, 409, { error: "That test is not one the person approved for this task." });
      return json(res, 200, { task: saved, ...state() });
    }
    const [id, verb] = [action[1]!, action[2]! as "claim" | "complete" | "fail" | "start" | "requeue"];
    if (method !== "POST") return json(res, 405, { error: "Use POST." });
    if (verb === "requeue" && auth.kind === "loopback" && auth.trust === "service") {
      return json(res, 403, { error: "Only the person can requeue a task." });
    }
    const task = store.get(id);
    if (!task) return json(res, 404, { error: "no such task" });
    if (verb === "requeue") {
      const requeued = store.requeue(id);
      if (requeued === null) return json(res, 404, { error: "no such task" });
      if (requeued === "not-failed") return json(res, 409, { error: "That task is not failed.", state: task.state });
      if (requeued === "retry-cap") {
        return json(res, 409, { error: "That task has already failed 3 times. Delete it and create a new one.", attempts: failedAttempts(task) });
      }
      return json(res, 200, { task: requeued, ...state() });
    }
    if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
    if (verb === "claim") {
      const body = claimBody.safeParse(await readBody(req, 4096));
      if (!body.success) return json(res, 400, { error: "Send the bot id claiming the task." });
      if (deps.botExists && !deps.botExists(body.data.botId)) return json(res, 404, { error: "No such bot." });
      const claimed = store.claim(id, body.data.botId);
      if (claimed === null) return json(res, 404, { error: "no such task" });
      return claimed === "not-queued"
        ? json(res, 409, { error: "That task is not queued.", state: task.state })
        : json(res, 200, { task: claimed });
    }
    const body = finishBody.safeParse(await readBody(req, 4096));
    if (!body.success) return json(res, 400, { error: "Send the bot id finishing the task." });
    if (deps.botExists && !deps.botExists(body.data.botId)) return json(res, 404, { error: "No such bot." });
    if (verb === "start") {
      const started = store.start(id, body.data.botId);
      if (started === null) return json(res, 404, { error: "no such task" });
      if (started === "not-claimed") return json(res, 409, { error: "That task is not claimed.", state: task.state });
      if (started === "not-locked-by") return json(res, 409, { error: "That task is locked by another bot.", lockedBy: task.lockedBy });
      return json(res, 200, { task: started, ...state() });
    }
    const finished = verb === "complete"
      ? store.complete(id, body.data.botId, body.data.result, body.data.codeRef)
      : store.fail(id, body.data.botId, body.data.result);
    if (finished === null) return json(res, 404, { error: "no such task" });
    if (finished === "not-claimed") return json(res, 409, { error: "That task is not claimed.", state: task.state });
    if (finished === "not-locked-by") return json(res, 409, { error: "That task is locked by another bot.", lockedBy: task.lockedBy });
    if (finished === "tests-pending") {
      const missing = rungBlockers(store.get(id) ?? { approvedTests: [], testResults: {} });
      return json(res, 409, { error: "The approved tests have not all passed yet.", missing, state: task.state });
    }
    if (finished === "review-pending") {
      const blockers = shadowArmyBlockers(store.get(id) ?? {}, reviewsFor(id, store.dataDir), body.data.codeRef);
      return json(res, 409, { error: "A second model family must pass the code before this task closes.", blockers, state: task.state });
    }
    return json(res, 200, { task: finished, ...state() });
  };
}
