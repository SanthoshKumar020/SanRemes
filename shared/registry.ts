// The registry: one versioned catalog of the reusable things a bot can use —
// Systems (instruction bundles) and Skills (tool bundles). The catalog is
// read-only: Systems and Skills are created and edited where they live, the
// registry only lists them, checks their versions line up, and reports what
// is missing. A dependency is a version range over another entry's version.
export type RegistryKind = "system" | "skill";

export interface RegistryDependency {
  kind: RegistryKind;
  id: string;
  /** A version range: "1.2.3", "^1.2.0", ">=1.0.0 <2.0.0", or "*". */
  version: string;
}

export interface RegistryEntry {
  kind: RegistryKind;
  id: string;
  name: string;
  /** Systems count versions as whole numbers; the catalog shows them as
   * "1.0.0", "2.0.0" so one range language covers both kinds. */
  version: string;
  description: string;
  /** "builtin": shipped with the app. "bundled": shipped in the repo's
   * skills folder. "user": added by the person. */
  source: "builtin" | "bundled" | "user";
  dependsOn: RegistryDependency[];
}

export interface RegistryProblem {
  entryId: string;
  kind: RegistryKind;
  issue: "duplicate" | "missing-dependency" | "version-mismatch" | "invalid-range";
  detail: string;
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseVersion(value: string): [number, number, number] | undefined {
  const match = SEMVER.exec(value.trim());
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a), pb = parseVersion(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i]! !== pb[i]!) return pa[i]! < pb[i]! ? -1 : 1;
  }
  return 0;
}

interface RangeBound { version: [number, number, number]; inclusive: boolean }

function versionString(version: [number, number, number]): string {
  return `${version[0]}.${version[1]}.${version[2]}`;
}

function tighterLower(current: RangeBound | undefined, next: RangeBound): RangeBound {
  if (!current) return next;
  const cmp = compareVersions(versionString(next.version), versionString(current.version));
  if (cmp > 0) return next;
  if (cmp < 0) return current;
  return { version: current.version, inclusive: current.inclusive && next.inclusive };
}

function tighterUpper(current: RangeBound | undefined, next: RangeBound): RangeBound {
  if (!current) return next;
  const cmp = compareVersions(versionString(next.version), versionString(current.version));
  if (cmp < 0) return next;
  if (cmp > 0) return current;
  return { version: current.version, inclusive: current.inclusive && next.inclusive };
}

/** A range is one comparator ("1.2.3", "^1.2.0", ">=1.0.0", "<2.0.0", "*") or
 * two comparators joined by a space (">=1.0.0 <2.0.0"). Two bounds intersect:
 * the tighter one wins. Anything else is not a range. */
export function parseVersionRange(range: string): { lower?: RangeBound; upper?: RangeBound } | undefined {
  const trimmed = range.trim();
  if (trimmed === "*") return {};
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return undefined;
  let lower: RangeBound | undefined;
  let upper: RangeBound | undefined;
  for (const part of parts) {
    let op = "";
    let rest = part;
    for (const prefix of [">=", "<=", ">", "<", "^", "="]) {
      if (part.startsWith(prefix)) {
        op = prefix;
        rest = part.slice(prefix.length);
        break;
      }
    }
    const version = parseVersion(rest);
    if (!version) return undefined;
    if (op === "^") {
      lower = tighterLower(lower, { version, inclusive: true });
      // ^1.2.3 stays below 2.0.0; ^0.2.3 stays below 0.3.0; ^0.0.3 stays below 0.0.4.
      const cap: [number, number, number] = version[0] > 0
        ? [version[0] + 1, 0, 0]
        : version[1] > 0 ? [0, version[1] + 1, 0] : [0, 0, version[2] + 1];
      upper = tighterUpper(upper, { version: cap, inclusive: false });
    } else if (op === "" || op === "=") {
      lower = tighterLower(lower, { version, inclusive: true });
      upper = tighterUpper(upper, { version, inclusive: true });
    } else if (op === ">=") {
      lower = tighterLower(lower, { version, inclusive: true });
    } else if (op === ">") {
      lower = tighterLower(lower, { version, inclusive: false });
    } else if (op === "<=") {
      upper = tighterUpper(upper, { version, inclusive: true });
    } else if (op === "<") {
      upper = tighterUpper(upper, { version, inclusive: false });
    }
  }
  if (lower && upper) {
    const cmp = compareVersions(versionString(lower.version), versionString(upper.version));
    if (cmp > 0) return undefined;
    if (cmp === 0 && (!lower.inclusive || !upper.inclusive)) return undefined;
  }
  return { ...(lower ? { lower } : {}), ...(upper ? { upper } : {}) };
}

/** True when `version` falls inside `range`; false for an invalid range or
 * an invalid version, never an exception. */
export function satisfiesVersion(version: string, range: string): boolean {
  const parsed = parseVersionRange(range);
  const at = parseVersion(version);
  if (!parsed || !at) return false;
  if (parsed.lower) {
    const cmp = compareVersions(version, versionString(parsed.lower.version));
    if (cmp < 0 || (cmp === 0 && !parsed.lower.inclusive)) return false;
  }
  if (parsed.upper) {
    const cmp = compareVersions(version, versionString(parsed.upper.version));
    if (cmp > 0 || (cmp === 0 && !parsed.upper.inclusive)) return false;
  }
  return true;
}

/** The catalog's health: duplicate ids, dependencies that point at nothing,
 * dependencies whose version range the installed entry does not satisfy, and
 * ranges that do not parse. An empty list means the catalog is consistent. */
export function validateCatalog(entries: readonly RegistryEntry[]): RegistryProblem[] {
  const problems: RegistryProblem[] = [];
  const byKey = new Map<string, RegistryEntry>();
  for (const entry of entries) {
    const key = `${entry.kind}:${entry.id}`;
    if (byKey.has(key)) {
      problems.push({ entryId: entry.id, kind: entry.kind, issue: "duplicate", detail: `Two ${entry.kind} entries share the id "${entry.id}".` });
    } else {
      byKey.set(key, entry);
    }
  }
  for (const entry of entries) {
    for (const dep of entry.dependsOn) {
      if (!parseVersionRange(dep.version)) {
        problems.push({ entryId: entry.id, kind: entry.kind, issue: "invalid-range", detail: `"${entry.name}" depends on ${dep.kind} "${dep.id}" with a version range ("${dep.version}") that does not parse.` });
        continue;
      }
      const target = byKey.get(`${dep.kind}:${dep.id}`);
      if (!target) {
        problems.push({ entryId: entry.id, kind: entry.kind, issue: "missing-dependency", detail: `"${entry.name}" depends on ${dep.kind} "${dep.id}", which is not in the catalog.` });
      } else if (!satisfiesVersion(target.version, dep.version)) {
        problems.push({ entryId: entry.id, kind: entry.kind, issue: "version-mismatch", detail: `"${entry.name}" needs ${dep.kind} "${dep.id}" ${dep.version}, but ${target.version} is installed.` });
      }
    }
  }
  return problems;
}

/** A System's whole-number version as the semver string the catalog uses. */
export function systemVersionString(version: number): string {
  return `${Math.max(1, Math.floor(version))}.0.0`;
}
