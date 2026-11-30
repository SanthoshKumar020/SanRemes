import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { JobsStore } from "./jobs-store.ts";
import { JobRunDriver, type JobRunDeps } from "./jobs-run.ts";
import { TasksStore } from "./tasks-store.ts";
import { removeTempDir } from "./testing/cleanup.ts";

const scratch: string[] = [];
afterEach(async () => {
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

type ReportedJob = { platform: string; url: string; title: string; company: string; jdKeywords: string[] };

function reportText(jobs: ReportedJob[]): string {
  return ["Found matches.", "```sanremes-jobs", JSON.stringify(jobs), "```"].join("\n");
}

const GOOD_JOB: ReportedJob = {
  platform: "naukri", url: "https://www.naukri.com/job/1", title: "Data Engineer", company: "Acme",
  jdKeywords: ["Python", "SQL"],
};
const GOOD_JOB_2: ReportedJob = {
  platform: "linkedin", url: "https://www.linkedin.com/jobs/2", title: "Data Engineer", company: "Beta",
  jdKeywords: ["Python", "Airflow"],
};
const WEAK_JOB: ReportedJob = {
  platform: "linkedin", url: "https://www.linkedin.com/jobs/3", title: "Data Engineer", company: "Gamma",
  jdKeywords: ["Kafka", "Go", "Rust"],
};

async function makeDriver(extra: Partial<JobRunDeps> = {}, searchJobs: ReportedJob[] = [GOOD_JOB, WEAK_JOB]) {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-jobs-careerops-"));
  scratch.push(dataDir);
  const resumeDir = mkdtempSync(join(tmpdir(), "sanremes-jobs-careerops-resumes-"));
  scratch.push(resumeDir);
  const store = new JobsStore({ dataDir });
  const tasks = new TasksStore({ dataDir });
  store.setProfile({
    name: "Alex Morgan", title: "Data Engineer", location: "Hyderabad",
    skills: ["Python", "SQL", "Airflow"],
    experience: [{ org: "Example Corp", role: "Data Engineer", start: "Jan 2024", bullets: ["Built ETL pipelines in Python."] }],
  });
  store.setSettings({ applyBotId: "apply-bot", resumeBotId: "resume-bot" });
  const applied: string[] = [];
  const driver = new JobRunDriver({
    store,
    tasks,
    botExists: (id) => id === "apply-bot" || id === "resume-bot",
    botThreadId: () => "thread-apply",
    startSearch: async (input) => { input.onSettled?.(reportText(searchJobs)); return { started: true }; },
    startApply: async (input) => { applied.push(input.jobId); input.onSettled?.(true); return { started: true }; },
    resumeCwd: () => resumeDir,
    appendMessage: () => {},
    sleep: async () => {},
    ...extra,
  });
  return { driver, store, tasks, applied, resumeDir };
}

async function waitFor(driver: JobRunDriver, id: string, phase: string): Promise<void> {
  await vi.waitFor(() => {
    const run = driver.getRun(id);
    if (!run || run.phase !== phase) throw new Error(`still ${run?.phase ?? "missing"}`);
  }, { timeout: 5_000, interval: 25 });
}

describe("the career-ops upgrade in the run driver", () => {
  it("scores each role 1–5, applies the good match, and skips the low match in plain words", async () => {
    const { driver, store } = await makeDriver();
    const run = driver.start();
    await waitFor(driver, run.id, "done");
    const done = driver.getRun(run.id)!;
    const jobs = store.snapshot().jobs;
    expect(jobs.find((job) => job.company === "Acme")?.roleScore).toBe(5);
    expect(jobs.find((job) => job.company === "Gamma")?.roleScore).toBe(1);
    expect(done.applied).toHaveLength(1);
    expect(done.applied[0]).toMatchObject({ company: "Acme", status: "submitted" });
    expect(done.skipped).toHaveLength(1);
    expect(done.skipped[0]).toMatchObject({ company: "Gamma", reason: "low match (score 1 of 5)" });
    expect(done.reportText).toContain("low match (score 1 of 5)");
    expect(store.trackerSummary().scores).toEqual([{ score: 5, count: 1 }, { score: 1, count: 1 }]);
  });

  it("tailors a cover letter with the resume and writes interview prep once the application lands", async () => {
    const { driver, store } = await makeDriver();
    const run = driver.start();
    await waitFor(driver, run.id, "done");
    const acme = store.snapshot().jobs.find((job) => job.company === "Acme")!;
    expect(acme.coverLetterId).toMatch(/^[\w-]{1,128}$/u);
    expect(acme.interviewPrepId).toMatch(/^[\w-]{1,128}$/u);
    const kinds = store.snapshot().resumes.filter((resume) => resume.jobId === acme.id).map((resume) => resume.kind);
    expect(kinds).toEqual(expect.arrayContaining(["tailored", "cover-letter", "interview-prep"]));
    const prep = store.snapshot().resumes.find((resume) => resume.id === acme.interviewPrepId)!;
    expect(prep.text).toContain("Interview prep");
    expect(prep.text).not.toContain("Kafka");
  });

  it("still tailors and queues a low match when auto-apply is off, for the person to approve", async () => {
    const { driver, store } = await makeDriver();
    store.setSettings({ autoApply: false });
    const run = driver.start();
    await waitFor(driver, run.id, "done");
    const done = driver.getRun(run.id)!;
    expect(done.applied).toEqual([]);
    expect(done.skipped).toEqual([]);
    expect(store.snapshot().queue).toHaveLength(2);
    expect(store.snapshot().queue.every((item) => item.state === "pending")).toBe(true);
    expect(store.snapshot().jobs.find((job) => job.company === "Gamma")?.coverLetterId).toBeDefined();
  });

  it("stops the run on a human check, never tries to solve it, and hands the step to the person", async () => {
    const attempted: string[] = [];
    const { driver } = await makeDriver({
      startApply: async (input) => {
        attempted.push(input.jobId);
        input.onSettled?.(false, "HUMAN CHECK: the site asked for a human check before sign-in.");
        return { started: true };
      },
    }, [GOOD_JOB, GOOD_JOB_2]);
    const run = driver.start();
    await waitFor(driver, run.id, "stopped");
    const stopped = driver.getRun(run.id)!;
    expect(attempted).toHaveLength(1);
    expect(stopped.applied).toHaveLength(1);
    expect(stopped.applied[0]?.status).toBe("not-submitted");
    expect(stopped.takeover).toMatchObject({ status: "waiting" });
    expect(stopped.takeover?.reason).toContain("never tried to solve it");
    expect(stopped.reportText).toContain("the site asked for a human check — the bot stopped and never tried to solve it");
  });

  it("enforces the daily cap even when every match scores high", async () => {
    const { driver, store } = await makeDriver({}, [GOOD_JOB, GOOD_JOB_2]);
    store.setSettings({ dailyCap: 1 });
    const run = driver.start();
    await waitFor(driver, run.id, "done");
    const done = driver.getRun(run.id)!;
    expect(done.applied).toHaveLength(1);
    expect(done.skipped).toHaveLength(1);
    expect(done.skipped[0]).toMatchObject({ company: "Beta", reason: "daily limit reached" });
  });
});
