#!/usr/bin/env node
// Freefall MCP server (stdio JSON-RPC) for other agents: screen / act /
// task / mode / status through the same mode + safety gate as voice.
// Default mode is dry-run; set SANREMES_FREEFALL_MODE=drive only deliberately.
// Acting modes execute through browser DOM + local desktop composite hands
// (paired MACHI remote only as fallback).
import readline from "node:readline";
import { FreefallMcp, FreefallSession, type FreefallMode } from "../server/next-agent/freefall.ts";
import { CompositeFreefallExecutor } from "../server/next-agent/freefall-executor.ts";
import { BrowserDomExecutor } from "../server/next-agent/browser-executor.ts";
import { LocalDesktopExecutor } from "../server/next-agent/local-desktop-executor.ts";
import { RemoteExecutor, remoteConfigFromEnv } from "../server/next-agent/remote-executor.ts";
import { ConfirmGate } from "../server/next-agent/skydive.ts";
import { sharedNextAgentService } from "../server/next-agent/chat-intercept.ts";

const modes: FreefallMode[] = ["dry-run", "background", "drive", "guide"];
const mode = modes.includes(process.env.SANREMES_FREEFALL_MODE as FreefallMode)
  ? (process.env.SANREMES_FREEFALL_MODE as FreefallMode) : "dry-run";
const confirms = new ConfirmGate();
const assertAlive = () => sharedNextAgentService().assertAlive();
let browser: BrowserDomExecutor | null = null;
const executor = new CompositeFreefallExecutor({
  browser: () => (browser ??= new BrowserDomExecutor({ confirms, assertAlive })),
  windows: () => new LocalDesktopExecutor({ confirms, assertAlive }),
  remote: () => new RemoteExecutor(remoteConfigFromEnv(), { confirms, assertAlive }),
});
const mcp = new FreefallMcp(new FreefallSession(mode, executor, confirms));
process.stderr.write(`[sanremes-freefall-mcp] mode=${mode} executor=${executor.name}\n`);

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let msg: Record<string, unknown>;
  try { msg = JSON.parse(line) as Record<string, unknown>; } catch { return; }
  const out = await mcp.handleRpc(msg);
  if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
});
