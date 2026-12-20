// Stage playwright-core outside ASAR (dist-native/playwright-core/ ->
// Resources/playwright-core): the Freefall browser executor loads it from
// disk at runtime and Playwright spawns its driver from files beside
// itself, so it cannot ride inside the esbuild server bundle or app.asar.
// It drives the user's installed Chrome/Edge; no browser is downloaded.
import { cpSync, existsSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function pinnedPlaywrightCoreVersion(fromRoot = root) {
  const manifest = JSON.parse(readFileSync(join(fromRoot, "package.json"), "utf8"));
  const pin = manifest.dependencies?.["playwright-core"];
  if (!pin || !/^\d+\.\d+\.\d+$/.test(pin)) {
    throw new Error(`package.json must pin playwright-core in dependencies to an exact x.y.z version; found ${pin ?? "nothing"}`);
  }
  return pin;
}

export function stagePlaywrightCore(fromRoot = root) {
  const pin = pinnedPlaywrightCoreVersion(fromRoot);
  const installed = join(fromRoot, "node_modules", "playwright-core");
  if (!existsSync(join(installed, "package.json"))) {
    throw new Error("playwright-core is not installed; run pnpm install before packaging");
  }
  const source = realpathSync(installed);
  const version = JSON.parse(readFileSync(join(source, "package.json"), "utf8")).version;
  if (version !== pin) {
    throw new Error(`installed playwright-core is ${version}, package.json pins ${pin}; run pnpm install`);
  }
  const dest = join(fromRoot, "dist-native", "playwright-core");
  rmSync(dest, { recursive: true, force: true });
  cpSync(source, dest, { recursive: true, dereference: true });
  for (const required of ["package.json", "index.mjs", "index.js", join("lib", "coreBundle.js")]) {
    if (!existsSync(join(dest, required))) {
      throw new Error(`staged playwright-core is missing ${required}`);
    }
  }
  return { dest, version };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { dest, version } = stagePlaywrightCore();
  console.log(`playwright-core ${version} staged at ${dest}`);
}
