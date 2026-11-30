// One command for the documented dev loop: the harness server, the Vite page, and the Electron shell together.
//   pnpm dev:all
// The shell loads the page at 127.0.0.1:5199, which proxies /api to the server at 127.0.0.1:8799, so the shell
// only starts once both answer. A part whose port already answers is left alone and reused. Quitting the shell
// stops the server and the page too; Ctrl-C stops everything this script started.
import { spawn } from "node:child_process";
import { get as httpGet } from "node:http";
import { pathToFileURL } from "node:url";

const UI_PORT = Number(process.env.SANREMES_UI_PORT) || 5199;
const SERVER_PORT = Number(process.env.SANREMES_PORT || process.env.OGB_PORT) || 8799;
const PAGE_URL = `http://127.0.0.1:${UI_PORT}/`;
const SERVER_URL = `http://127.0.0.1:${SERVER_PORT}/.well-known/sanremes/environment`;
const READY_TIMEOUT_MS = 180_000;
const POLL_MS = 500;
const KILL_GRACE_MS = 5_000;

const log = (line) => process.stderr.write(`dev:all: ${line}\n`);

/** One GET: true when anything answers, whatever its status. */
export function httpUp(url, timeoutMs = 1_000) {
  return new Promise((resolve) => {
    const request = httpGet(url, { timeout: timeoutMs }, (response) => {
      response.resume();
      resolve(true);
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

/** True once the URL answers, false when the timeout passes without an answer. */
export async function waitForHttp(url, timeoutMs, pollMs = POLL_MS) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await httpUp(url)) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

function spawnPart(name, args) {
  const child = spawn("pnpm", args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    // Each part in its own process group, so stopping it stops pnpm and the server or page it started.
    detached: process.platform !== "win32",
  });
  child.on("error", (cause) => {
    log(`${name} did not start (${cause instanceof Error ? cause.message : String(cause)}). Is pnpm on PATH?`);
  });
  return child;
}

function killPart(child, signal) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform !== "win32" && child.pid) {
    try { process.kill(-child.pid, signal); return; } catch { /* the group is gone: kill the child itself */ }
  }
  child.kill(signal);
}

async function main() {
  const started = [];
  const stopAll = async (code) => {
    for (const part of started) killPart(part.child, "SIGTERM");
    const deadline = Date.now() + KILL_GRACE_MS;
    for (;;) {
      if (started.every((part) => part.child.exitCode !== null || part.child.signalCode !== null)) break;
      if (Date.now() >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    for (const part of started) killPart(part.child, "SIGKILL");
    return code;
  };
  process.on("SIGINT", () => void stopAll(130).then((code) => process.exit(code)));
  process.on("SIGTERM", () => void stopAll(143).then((code) => process.exit(code)));

  const pageUp = await httpUp(PAGE_URL);
  const serverUp = await httpUp(SERVER_URL);
  if (!serverUp) {
    log("starting the server…");
    started.push({ name: "server", child: spawnPart("server", ["dev:server"]) });
  } else log("server already running, reusing it");
  if (!pageUp) {
    log("starting the page…");
    started.push({ name: "page", child: spawnPart("page", ["dev"]) });
  } else log("page already running, reusing it");

  const exitedEarly = new Promise((resolve) => {
    for (const part of started) part.child.once("exit", (code) => resolve(`${part.name} exited before the app was ready (code ${code})`));
  });
  const ready = (async () => {
    const [serverReady, pageReady] = await Promise.all([
      waitForHttp(SERVER_URL, READY_TIMEOUT_MS),
      waitForHttp(PAGE_URL, READY_TIMEOUT_MS),
    ]);
    if (!serverReady) return "the server did not answer in time";
    if (!pageReady) return "the page did not answer in time";
    return null;
  })();
  const failure = await Promise.race([exitedEarly, ready.then((reason) => reason ?? "")]);
  if (failure) {
    log(failure);
    return stopAll(1);
  }

  log("starting the desktop shell…");
  const desktop = spawnPart("desktop", ["dev:desktop"]);
  const code = await new Promise((resolve) => desktop.once("exit", (exitCode) => resolve(exitCode)));
  return stopAll(code ?? 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .then((code) => process.exit(code))
    .catch((cause) => {
      log(cause instanceof Error ? cause.message : String(cause));
      process.exit(1);
    });
}
