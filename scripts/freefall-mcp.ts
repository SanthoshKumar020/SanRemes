#!/usr/bin/env node
// Freefall MCP server (stdio JSON-RPC) for other agents: screen / act /
// task / mode / status through the same mode + safety gate as voice.
// Default mode is dry-run; set SANREMES_FREEFALL_MODE=drive only deliberately.
import readline from "node:readline";
import { FreefallMcp, FreefallSession, type FreefallMode } from "../server/next-agent/freefall.ts";

const modes: FreefallMode[] = ["dry-run", "background", "drive", "guide"];
const mode = modes.includes(process.env.SANREMES_FREEFALL_MODE as FreefallMode)
  ? (process.env.SANREMES_FREEFALL_MODE as FreefallMode) : "dry-run";
const mcp = new FreefallMcp(new FreefallSession(mode));
process.stderr.write(`[sanremes-freefall-mcp] mode=${mode} (no executor attached; acting modes report that honestly)\n`);

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let msg: Record<string, unknown>;
  try { msg = JSON.parse(line) as Record<string, unknown>; } catch { return; }
  const out = await mcp.handleRpc(msg);
  if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
});
