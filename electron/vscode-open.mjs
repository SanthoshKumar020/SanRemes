// Opens a folder in VS Code with the `code` command: the folder is the one
// the page already showed, and only a plain folder may reach it, never a
// file. `code` exits once the window opens, so waiting for it is cheap.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function defaultLaunch(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 10_000, windowsHide: true }, (error) => (error ? reject(error) : resolve()));
  });
}

export async function openInVsCode(rawPath, { launch = defaultLaunch, fsp = fs.promises, pathApi = path } = {}) {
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
    await launch("code", [target]);
    return "opened";
  } catch {
    return "failed";
  }
}
