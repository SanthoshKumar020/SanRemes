// Run journals over HTTP: list what is stored (plus ended routine runs not
// journaled yet, so the page can record one), read one journal with its
// replay diff computed live from the replay turn's events, record a journal
// for a run or a turn, replay one, and delete one. A replay only starts a
// turn; the turn itself is governed like any other, and this module never
// touches approval state.
import { DATA_DIR, EVENTS_DIR } from "../config.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createRunJournalRecorder, readReplayEvents, replayStepsFromEvents, RunJournalStore, diffJournalSteps } from "../run-journals.ts";
import type { RoutineManager } from "../routines.ts";
import type { RunJournal } from "../../shared/run-journals.ts";
import { PASS, type RouteHandler } from "./table.ts";

const ID = /^[\w-]{1,128}$/u;
const JOURNAL = /^\/api\/run-journals\/([\w-]{1,128})$/u;
const REPLAY = /^\/api\/run-journals\/([\w-]{1,128})\/replay$/u;
const LIST_LIMIT = 100;

export interface RunJournalRouteDeps {
  visible(auth: RequestAuth): { bot(botId: string): boolean; thread(threadId: string): boolean };
  routines(): RoutineManager | null;
  replay(journal: RunJournal): Promise<{ started: boolean; threadId?: string; reason?: string }>;
  dataDir?: string;
  eventsDir?: string;
  now?: () => number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

export function createRunJournalRoutes(deps: RunJournalRouteDeps): RouteHandler {
  const store = new RunJournalStore({ dataDir: deps.dataDir ?? DATA_DIR });
  const eventsDir = deps.eventsDir ?? EVENTS_DIR;
  const now = deps.now ?? Date.now;
  const recorder = createRunJournalRecorder({ dataDir: deps.dataDir, eventsDir, now });

  /** The journal with its replay's live state: a replay turn that has
   * completed since it started is done, with a diff against the recording. */
  const withLiveReplay = (journal: RunJournal): RunJournal => {
    if (!journal.replay) return journal;
    const events = readReplayEvents(eventsDir, journal.threadId);
    const replayed = replayStepsFromEvents(events, journal.replay.startedAt);
    if (!replayed) return journal;
    return {
      ...journal,
      replay: {
        ...journal.replay,
        status: replayed.status,
        finishedAt: new Date(now()).toISOString(),
        diff: diffJournalSteps(journal.steps, replayed.steps),
      },
    };
  };

  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/run-journals" && path !== "/api/run-journals/record" && !JOURNAL.test(path) && !REPLAY.test(path)) return PASS;
    const seen = deps.visible(auth);
    const maySee = (botId: string, threadId: string): boolean => seen.bot(botId) && seen.thread(threadId);

    if (method === "GET" && path === "/api/run-journals") {
      const stored = store.summaries().filter((row) => maySee(row.botId, row.threadId));
      const recordedRunIds = new Set(stored.map((row) => row.runId).filter((id): id is string => id !== undefined));
      const unrecorded = (deps.routines()?.listRuns() ?? [])
        .filter((run) => (run.status === "completed" || run.status === "failed") && run.threadId && !recordedRunIds.has(run.id))
        .filter((run) => maySee(run.botId, run.threadId!))
        .map((run) => ({
          id: `run-${run.id}`,
          source: "routine" as const,
          botId: run.botId,
          threadId: run.threadId!,
          title: run.routineName,
          runId: run.id,
          routineId: run.routineId,
          startedAt: new Date(run.startedAt ?? run.createdAt).toISOString(),
          ...(run.finishedAt ? { endedAt: new Date(run.finishedAt).toISOString() } : {}),
          outcome: run.status === "failed" ? "failed" as const : "completed" as const,
          stepCount: 0,
          recordedAt: new Date(run.finishedAt ?? run.createdAt).toISOString(),
          recorded: false as const,
        }));
      const rows = [...stored, ...unrecorded]
        .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
        .slice(0, LIST_LIMIT);
      return json(res, 200, { journals: rows });
    }

    if (method === "GET" && path !== "/api/run-journals/record" && JOURNAL.test(path)) {
      const id = JOURNAL.exec(path)![1]!;
      const journal = store.get(id);
      if (!journal || !maySee(journal.botId, journal.threadId)) return json(res, 404, { error: "No such run journal." });
      return json(res, 200, { journal: withLiveReplay(journal) });
    }

    if (method === "POST" && path === "/api/run-journals/record") {
      const body: unknown = await readBody(req, 4096);
      if (!isRecord(body)) return json(res, 400, { error: "Send runId, or botId with threadId." });
      const runId = asString(body.runId);
      const botId = asString(body.botId);
      const threadId = asString(body.threadId);
      const turnId = asString(body.turnId);
      const title = asString(body.title);
      if (runId) {
        if (!ID.test(runId)) return json(res, 400, { error: "Send a valid runId." });
        const run = deps.routines()?.listRuns().find((candidate) => candidate.id === runId);
        if (!run || !run.threadId || !maySee(run.botId, run.threadId)) return json(res, 404, { error: "No such run." });
        const journal = recorder.record(run, turnId);
        if (!journal) return json(res, 404, { error: "That run left no recorded steps to journal." });
        return json(res, 201, { journal });
      }
      if (!botId || !ID.test(botId) || !threadId || !ID.test(threadId)) return json(res, 400, { error: "Send runId, or botId with threadId." });
      if (!maySee(botId, threadId)) return json(res, 404, { error: "No such run." });
      const journal = recorder.recordTurn({ botId, threadId, ...(turnId ? { turnId } : {}), title: title ?? "Agent run" });
      if (!journal) return json(res, 404, { error: "That turn left no recorded steps to journal." });
      return json(res, 201, { journal });
    }

    if (method === "POST" && REPLAY.test(path)) {
      const id = REPLAY.exec(path)![1]!;
      const journal = store.get(id);
      if (!journal || !maySee(journal.botId, journal.threadId)) return json(res, 404, { error: "No such run journal." });
      if (journal.replay?.status === "running") {
        const events = readReplayEvents(eventsDir, journal.threadId);
        if (!replayStepsFromEvents(events, journal.replay.startedAt)) {
          return json(res, 409, { error: "This journal is already replaying." });
        }
      }
      const result = await deps.replay(journal);
      if (!result.started) return json(res, 409, { error: result.reason ?? "The replay could not start." });
      const started = store.save({
        ...journal,
        replay: { threadId: result.threadId ?? journal.threadId, startedAt: new Date(now()).toISOString(), status: "running" },
      });
      return json(res, 200, { journal: started });
    }

    if (method === "DELETE" && path !== "/api/run-journals/record" && JOURNAL.test(path)) {
      const id = JOURNAL.exec(path)![1]!;
      const journal = store.get(id);
      if (!journal || !maySee(journal.botId, journal.threadId)) return json(res, 404, { error: "No such run journal." });
      store.delete(id);
      return json(res, 200, { deleted: true });
    }

    if (path === "/api/run-journals" || path === "/api/run-journals/record" || JOURNAL.test(path) || REPLAY.test(path)) {
      return json(res, 405, { error: "Use GET, POST or DELETE." });
    }
    return PASS;
  };
}
