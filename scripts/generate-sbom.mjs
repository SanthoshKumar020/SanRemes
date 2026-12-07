// Maintainer tool: a CycloneDX inventory of the app's own dependencies, read
// from pnpm-lock.yaml. No network, no registry: names and versions come from
// the lockfile, licenses from the installed node_modules copy when one is
// there, "unknown" when it is not — never guessed. Deterministic apart from
// the timestamp (override it with --timestamp for a byte-stable run).
//
// Usage: node scripts/generate-sbom.mjs [--lockfile <path>] [--root <dir>] [--out <path>] [--timestamp <iso>]
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const SBOM_VERSION = 1;

/**
 * One lockfile package key ("@scope/name@1.2.3" or "name@1.2.3(peer@1.0.0)")
 * split into name and version; undefined for keys that are not registry
 * packages (file: and link: references, workspace members).
 * @param {string} key
 * @returns {{ name: string, version: string } | undefined}
 */
export function splitPackageKey(key) {
  let bare = key.trim();
  if (bare.startsWith("/")) bare = bare.slice(1);
  if (!bare || bare.startsWith("file:") || bare.startsWith("link:")) return undefined;
  const peerAt = bare.indexOf("(");
  if (peerAt >= 0) bare = bare.slice(0, peerAt);
  const at = bare.lastIndexOf("@");
  if (at <= 0) return undefined;
  const name = bare.slice(0, at);
  const version = bare.slice(at + 1);
  if (!name || !/^\d+\.\d+\.\d+/.test(version)) return undefined;
  return { name, version };
}

/**
 * The packages a pnpm v9 lockfile lists, deduplicated and sorted by name
 * then version. Only the `packages:` section is read; the `snapshots:`
 * section repeats the same keys.
 * @param {string} text
 * @returns {Array<{ name: string, version: string }>}
 */
export function parseLockfilePackages(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line === "packages:");
  if (start < 0) return [];
  const seen = new Map();
  for (const line of lines.slice(start + 1)) {
    if (/^[a-zA-Z]/.test(line)) break;
    const match = /^  ['"]?([^'"\s][^'":]*)['"]?:$/.exec(line);
    if (!match) continue;
    const parsed = splitPackageKey(match[1]);
    if (!parsed) continue;
    seen.set(`${parsed.name}@${parsed.version}`, parsed);
  }
  return [...seen.values()].sort((a, b) => (a.name === b.name ? (a.version < b.version ? -1 : a.version > b.version ? 1 : 0) : (a.name < b.name ? -1 : 1)));
}

/**
 * The license a package declares, from its installed copy. pnpm only hoists
 * direct dependencies to the top level, so a transitive dependency is read
 * from its .pnpm store folder instead. "unknown" when the package is not
 * installed or declares none.
 * @param {string} root
 * @param {string} name
 * @param {string} [version]
 * @returns {string}
 */
export function readLicense(root, name, version) {
  const fromFile = (file) => {
    try {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      if (!pkg || typeof pkg !== "object") return undefined;
      const license = pkg.license;
      if (typeof license === "string" && license.trim()) return license.trim();
      if (license && typeof license === "object" && typeof license.type === "string") {
        return license.type.trim() || undefined;
      }
      return undefined;
    } catch {
      return undefined;
    }
  };
  const direct = fromFile(join(root, "node_modules", name, "package.json"));
  if (direct) return direct;
  if (version) {
    const escaped = name.replace("/", "+");
    const store = join(root, "node_modules", ".pnpm");
    try {
      const entries = readdirSync(store);
      const prefix = `${escaped}@${version}`;
      const match = entries.find((entry) => entry === prefix || entry.startsWith(`${prefix}_`));
      if (match) {
        const stored = fromFile(join(store, match, "node_modules", name, "package.json"));
        if (stored) return stored;
      }
    } catch {
      // No .pnpm store to read from.
    }
  }
  return "unknown";
}

const SPDX_ID = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;

function licenseEntry(license) {
  if (license !== "unknown" && SPDX_ID.test(license) && !license.includes(" ")) return { license: { id: license } };
  return { license: { name: license } };
}

/**
 * @param {{ root: string, lockfileText: string, appName: string, appVersion: string, timestamp?: string }} options
 * @returns {Record<string, unknown>}
 */
export function buildSbom(options) {
  const packages = parseLockfilePackages(options.lockfileText);
  const components = packages.map(({ name, version }) => {
    const license = readLicense(options.root, name, version);
    return {
      type: "library",
      "bom-ref": `${name}@${version}`,
      name,
      version,
      licenses: [licenseEntry(license)],
      purl: `pkg:npm/${name}@${version}`,
    };
  });
  const digest = createHash("sha256").update(JSON.stringify(components)).digest("hex").slice(0, 16);
  return {
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    serialNumber: `urn:uuid:sanremes-sbom-${digest}`,
    version: SBOM_VERSION,
    metadata: {
      timestamp: options.timestamp ?? new Date().toISOString(),
      tools: [{ vendor: "SanRemes", name: "generate-sbom.mjs", version: String(SBOM_VERSION) }],
      component: { type: "application", "bom-ref": `${options.appName}@${options.appVersion}`, name: options.appName, version: options.appVersion },
    },
    components,
  };
}

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

export function main(argv = process.argv.slice(2)) {
  const root = argValue(argv, "--root") ?? join(fileURLToPath(new URL(".", import.meta.url)), "..");
  const lockfile = argValue(argv, "--lockfile") ?? join(root, "pnpm-lock.yaml");
  const out = argValue(argv, "--out") ?? join(root, "sbom.json");
  const timestamp = argValue(argv, "--timestamp");
  if (!existsSync(lockfile)) throw new Error(`No lockfile at ${lockfile}`);
  const app = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const sbom = buildSbom({
    root,
    lockfileText: readFileSync(lockfile, "utf8"),
    appName: typeof app.name === "string" ? app.name : "sanremes",
    appVersion: typeof app.version === "string" ? app.version : "0.0.0",
    ...(timestamp ? { timestamp } : {}),
  });
  writeFileSync(out, `${JSON.stringify(sbom, null, 2)}\n`);
  console.log(`Wrote ${out}: ${sbom.components.length} packages.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
