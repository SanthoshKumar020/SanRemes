// Opens a folder in an editor with its command (`code`, `cursor`): the folder
// is the one the page already showed, and only a plain folder may reach it,
// never a file. Both exit once the window opens, so waiting is cheap.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function defaultLaunch(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 10_000, windowsHide: true }, (error) => (error ? reject(error) : resolve()));
  });
}

async function openInEditor(command, rawPath, { launch = defaultLaunch, fsp = fs.promises, pathApi = path } = {}) {
  if (typeof rawPath !== "string" || !rawPath || rawPath.includes("\0")) return "invalid";
  if (!pathApi.isAbsolute(rawPath)) return "invalid";
  const target = pathApi.resolve(rawPath);
  let stats;
  try {
    stats = await fsp.stat(target);
  } catch {
    return "missing";
  }
  if (!stats.isDirectory()) return "not-folder";
  try {
    await launch(command, [target]);
    return "opened";
  } catch {
    return "failed";
  }
}

export const openInVsCode = (rawPath, options) => openInEditor("code", rawPath, options);
export const openInCursor = (rawPath, options) => openInEditor("cursor", rawPath, options);
