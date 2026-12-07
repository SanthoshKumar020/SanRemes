// Opens a folder in VS Code. On Windows the `code` command is a `code.cmd`
// shim, which Node cannot spawn without a shell, so resolution tries the
// command on PATH first (a `.cmd` hit launches through a shell), then the
// install folders, and launches the first one found. The folder is the one
// the page already showed, and only a plain folder may reach it, never a
// file. `code` exits once the window opens, so waiting for it is cheap.
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function defaultLaunch(command, args, { shell = false } = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 10_000, windowsHide: true, shell }, (error) => (error ? reject(error) : resolve()));
  });
}

function defaultWhich(command, { platform }) {
  try {
    if (platform === "win32") {
      const out = execFileSync("where", [command], { encoding: "utf8", timeout: 5_000, windowsHide: true });
      return out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)[0] ?? null;
    }
    const out = execFileSync("/bin/sh", ["-c", `command -v ${command}`], { encoding: "utf8", timeout: 5_000 });
    const found = out.trim();
    return found ? found : null;
  } catch {
    return null;
  }
}

function knownLocations({ platform, env, pathApi }) {
  if (platform === "win32") {
    return [env.LOCALAPPDATA, env.PROGRAMFILES, env["PROGRAMFILES(X86)"]]
      .filter(Boolean)
      .map((root) => pathApi.join(root, "Microsoft VS Code", "Code.exe"));
  }
  if (platform === "darwin") {
    return ["/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"];
  }
  return [];
}

/** Where VS Code launches from, or null when it is nowhere to be found.
 * `source` is "path" when the `code` command resolves on PATH and
 * "known-location" when only an install folder has it. */
export async function resolveVsCode({ which = defaultWhich, fsp = fs.promises, pathApi = path, platform = process.platform, env = process.env } = {}) {
  const onPath = await which("code", { platform });
  if (onPath) {
    return {
      command: onPath,
      shell: platform === "win32" && /\.cmd$/i.test(onPath),
      source: "path",
      foundAt: onPath,
    };
  }
  for (const candidate of knownLocations({ platform, env, pathApi })) {
    try {
      const stats = await fsp.stat(candidate);
      if (stats.isFile()) return { command: candidate, shell: false, source: "known-location", foundAt: candidate };
    } catch {
      // Not in this folder; try the next one.
    }
  }
  return null;
}

/** The pre-click answer for the workspace view: found, where from, and where. */
export async function vscodeStatus(deps = {}) {
  const resolved = await resolveVsCode(deps);
  if (!resolved) return { found: false, source: null, path: null };
  return { found: true, source: resolved.source, path: resolved.foundAt };
}

export async function openInVsCode(rawPath, { launch = defaultLaunch, fsp = fs.promises, pathApi = path, platform = process.platform, env = process.env, which = defaultWhich } = {}) {
  if (typeof rawPath !== "string" || !rawPath || rawPath.includes("\0")) return { status: "invalid" };
  if (!pathApi.isAbsolute(rawPath)) return { status: "invalid" };
  const target = pathApi.resolve(rawPath);
  let stats;
  try {
    stats = await fsp.stat(target);
  } catch {
    return { status: "missing" };
  }
  if (!stats.isDirectory()) return { status: "not-folder" };
  const resolved = await resolveVsCode({ which, fsp, pathApi, platform, env });
  if (!resolved) return { status: "not-installed" };
  try {
    await launch(resolved.command, [target], { shell: resolved.shell });
    return { status: "opened", resolvedFrom: resolved.source, foundAt: resolved.foundAt };
  } catch (error) {
    return { status: "launch-failed", detail: error instanceof Error ? error.message : String(error) };
  }
}
