import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  extractZipSafely,
  SanRemesLlmBootstrap,
  sanRemesLlmBootstrapPlan,
  sanRemesLlmEnvDir,
  type SanRemesLlmBootstrapPlan,
  type SanRemesLlmBootstrapState,
} from "./sanremes-llm-bootstrap.ts";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

interface FixtureEntry {
  name: string;
  data?: string;
  method?: 0 | 8;
  externalAttributes?: number;
}

function buildZip(entries: FixtureEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.from(entry.data ?? "", "utf8");
    const method = entry.method ?? 0;
    const compressed = method === 8 ? deflateRawSync(data) : data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(entry.externalAttributes ?? 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + compressed.length;
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDir, eocd]);
}

const pythonZip = buildZip([
  { name: "python.exe", data: "MZ-fake-python" },
  { name: "python312.zip", data: "stdlib-bytes ".repeat(64), method: 8 },
  { name: "python312._pth", data: "python312.zip\n.\n#import site\n" },
]);
const numpyZip = buildZip([
  { name: "numpy/__init__.py", data: "__version__ = '2.1.3'\n".repeat(32), method: 8 },
  { name: "numpy/py.typed", data: "", method: 8 },
  { name: "numpy-2.1.3.dist-info/METADATA", data: "Name: numpy\nVersion: 2.1.3\n" },
]);

function fixturePlan(overrides: Partial<SanRemesLlmBootstrapPlan> = {}): SanRemesLlmBootstrapPlan {
  const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
  const plan: SanRemesLlmBootstrapPlan = {
    python: {
      name: "python", version: "3.12.8",
      url: "https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip",
      sha256: sha256(pythonZip), sizeBytes: pythonZip.length,
    },
    numpy: {
      name: "numpy", version: "2.1.3",
      url: "https://files.pythonhosted.org/packages/fixture/numpy-2.1.3-cp312-cp312-win_amd64.whl",
      sha256: sha256(numpyZip), sizeBytes: numpyZip.length,
    },
    totalBytes: pythonZip.length + numpyZip.length,
  };
  return { ...plan, ...overrides };
}

describe("SanRemes LLM bootstrap", () => {
  const tempDirs: string[] = [];
  const makeTempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-llm-bootstrap-"));
    tempDirs.push(dir);
    return dir;
  };
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const servingFetch = (plan: SanRemesLlmBootstrapPlan, counter = { calls: 0 }): typeof fetch =>
    async (input) => {
      counter.calls++;
      const url = String(input);
      if (url === plan.python.url) return new Response(new Uint8Array(pythonZip));
      if (url === plan.numpy.url) return new Response(new Uint8Array(numpyZip));
      return new Response("not found", { status: 404 });
    };

  it("plans the pinned download only for Windows x64", () => {
    const plan = sanRemesLlmBootstrapPlan("win32", "x64");
    expect(plan).not.toBeNull();
    expect(plan!.python.version).toBe("3.12.8");
    expect(plan!.numpy.version).toBe("2.1.3");
    expect(new URL(plan!.python.url).hostname).toBe("www.python.org");
    expect(new URL(plan!.numpy.url).hostname).toBe("files.pythonhosted.org");
    expect(plan!.python.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(plan!.numpy.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(plan!.totalBytes).toBe(plan!.python.sizeBytes + plan!.numpy.sizeBytes);
    expect(plan!.totalBytes).toBeGreaterThan(23_000_000);
    expect(plan!.totalBytes).toBeLessThan(25_000_000);
    expect(sanRemesLlmBootstrapPlan("linux", "x64")).toBeNull();
    expect(sanRemesLlmBootstrapPlan("darwin", "arm64")).toBeNull();
    expect(sanRemesLlmBootstrapPlan("win32", "arm64")).toBeNull();
  });

  it("installs under ~/.sanremes by default and honours the env override", () => {
    expect(sanRemesLlmEnvDir({ homeDir: "/home/person", env: {} }))
      .toBe(join("/home/person", ".sanremes", "sanremes-llm-env"));
    expect(sanRemesLlmEnvDir({ env: { SANREMES_LLM_ENV_DIR: "/elsewhere/env" } })).toBe("/elsewhere/env");
  });

  it("downloads, verifies, installs atomically and reports state transitions", async () => {
    const plan = fixturePlan();
    const envDir = join(makeTempDir(), "sanremes-llm-env");
    const states: SanRemesLlmBootstrapState[] = [];
    const bootstrap = new SanRemesLlmBootstrap({
      envDir, plan, fetchImpl: servingFetch(plan), onState: (state) => states.push(state),
    });
    expect(bootstrap.state).toEqual({ status: "idle" });
    const pythonPath = await bootstrap.ensureInstalled();
    expect(pythonPath).toBe(join(envDir, "python.exe"));
    expect(bootstrap.state).toMatchObject({ status: "ready", pythonPath });
    const statuses = states.map((state) => state.status)
      .filter((status, index, all) => index === 0 || status !== all[index - 1]);
    expect(statuses).toEqual(["downloading", "installing", "ready"]);
    const artifacts = states.flatMap((state) => state.status === "downloading" ? [state.artifact] : []);
    expect(artifacts[0]).toBe("python");
    expect(artifacts).toContain("numpy");
    expect(readFileSync(join(envDir, "python.exe"), "utf8")).toBe("MZ-fake-python");
    expect(readFileSync(join(envDir, "Lib", "site-packages", "numpy", "__init__.py"), "utf8"))
      .toContain("__version__");
    const pth = readFileSync(join(envDir, "python312._pth"), "utf8");
    expect(pth).toContain("Lib/site-packages");
    expect(pth).toMatch(/^import site$/m);
    const marker = JSON.parse(readFileSync(join(envDir, ".sanremes-llm-env.json"), "utf8")) as Record<string, string>;
    expect(marker).toMatchObject({
      pythonVersion: "3.12.8", numpyVersion: "2.1.3",
      pythonSha256: plan.python.sha256, numpySha256: plan.numpy.sha256,
    });
    expect(readdirSync(join(envDir, "..")).filter((name) => name.includes(".tmp-"))).toEqual([]);
  });

  it("reuses a verified install without downloading again", async () => {
    const plan = fixturePlan();
    const envDir = join(makeTempDir(), "sanremes-llm-env");
    await new SanRemesLlmBootstrap({ envDir, plan, fetchImpl: servingFetch(plan) }).ensureInstalled();
    const counter = { calls: 0 };
    const again = new SanRemesLlmBootstrap({ envDir, plan, fetchImpl: servingFetch(plan, counter) });
    expect(again.installedPythonPath()).toBe(join(envDir, "python.exe"));
    expect(await again.ensureInstalled()).toBe(join(envDir, "python.exe"));
    expect(counter.calls).toBe(0);
    expect(again.state.status).toBe("ready");
  });

  it("reinstalls when the marker no longer matches the pins", async () => {
    const plan = fixturePlan();
    const envDir = join(makeTempDir(), "sanremes-llm-env");
    await new SanRemesLlmBootstrap({ envDir, plan, fetchImpl: servingFetch(plan) }).ensureInstalled();
    const markerPath = join(envDir, ".sanremes-llm-env.json");
    const marker = JSON.parse(readFileSync(markerPath, "utf8")) as Record<string, string>;
    writeFileSync(markerPath, JSON.stringify({ ...marker, numpyVersion: "0.0.0" }));
    const counter = { calls: 0 };
    const bootstrap = new SanRemesLlmBootstrap({ envDir, plan, fetchImpl: servingFetch(plan, counter) });
    expect(bootstrap.installedPythonPath()).toBeNull();
    expect(await bootstrap.ensureInstalled()).toBe(join(envDir, "python.exe"));
    expect(counter.calls).toBe(2);
  });

  it("rejects a hash mismatch and leaves no partial environment", async () => {
    const plan = fixturePlan();
    plan.python = { ...plan.python, sha256: "0".repeat(64) };
    const parent = makeTempDir();
    const envDir = join(parent, "sanremes-llm-env");
    const bootstrap = new SanRemesLlmBootstrap({ envDir, plan, fetchImpl: servingFetch(plan) });
    await expect(bootstrap.ensureInstalled()).rejects.toThrow(/SHA-256/);
    expect(bootstrap.state).toMatchObject({ status: "failed", retryable: true });
    expect(existsSync(envDir)).toBe(false);
    expect(readdirSync(parent)).toEqual([]);
  });

  it("reports an offline failure as retryable and succeeds on retry", async () => {
    const plan = fixturePlan();
    const envDir = join(makeTempDir(), "sanremes-llm-env");
    let online = false;
    const fetchImpl: typeof fetch = async (input, init) => {
      if (!online) throw new TypeError("fetch failed");
      return servingFetch(plan)(input, init);
    };
    const bootstrap = new SanRemesLlmBootstrap({ envDir, plan, fetchImpl });
    await expect(bootstrap.ensureInstalled()).rejects.toThrow(/could not download python/);
    expect(bootstrap.state).toMatchObject({ status: "failed", retryable: true });
    expect(existsSync(envDir)).toBe(false);
    online = true;
    expect(await bootstrap.ensureInstalled()).toBe(join(envDir, "python.exe"));
    expect(bootstrap.state.status).toBe("ready");
  });

  it("refuses downloads from non-official hosts without fetching", async () => {
    const plan = fixturePlan();
    plan.python = { ...plan.python, url: "https://example.com/python.zip" };
    const counter = { calls: 0 };
    const bootstrap = new SanRemesLlmBootstrap({
      envDir: join(makeTempDir(), "env"), plan, fetchImpl: servingFetch(plan, counter),
    });
    await expect(bootstrap.ensureInstalled()).rejects.toThrow(/refusing to download/);
    expect(counter.calls).toBe(0);
    expect(bootstrap.state.status).toBe("failed");
  });

  it("dedupes concurrent installs into one download", async () => {
    const plan = fixturePlan();
    const envDir = join(makeTempDir(), "sanremes-llm-env");
    const counter = { calls: 0 };
    const bootstrap = new SanRemesLlmBootstrap({ envDir, plan, fetchImpl: servingFetch(plan, counter) });
    const [first, second] = await Promise.all([bootstrap.ensureInstalled(), bootstrap.ensureInstalled()]);
    expect(first).toBe(join(envDir, "python.exe"));
    expect(second).toBe(first);
    expect(counter.calls).toBe(2);
  });

  it("does nothing on platforms without a download plan", async () => {
    const counter = { calls: 0 };
    const plan = fixturePlan();
    const bootstrap = new SanRemesLlmBootstrap({
      envDir: join(makeTempDir(), "env"), platform: "linux", arch: "x64",
      fetchImpl: servingFetch(plan, counter),
    });
    expect(bootstrap.plan).toBeNull();
    expect(bootstrap.installedPythonPath()).toBeNull();
    expect(await bootstrap.ensureInstalled()).toBeNull();
    expect(bootstrap.state).toEqual({ status: "idle" });
    expect(counter.calls).toBe(0);
  });

  it("rejects zip entries that traverse, are absolute, or are symlinks", () => {
    const parent = makeTempDir();
    const target = join(parent, "env");
    expect(() => extractZipSafely(buildZip([{ name: "../evil.txt", data: "x" }]), target))
      .toThrow(/unsafe path/);
    expect(existsSync(join(parent, "evil.txt"))).toBe(false);
    expect(() => extractZipSafely(buildZip([{ name: "a/../../evil.txt", data: "x" }]), target))
      .toThrow(/unsafe path/);
    expect(() => extractZipSafely(buildZip([{ name: "C:/evil.txt", data: "x" }]), target))
      .toThrow(/unsafe path/);
    const symlink = buildZip([{
      name: "link", data: "/etc/passwd", externalAttributes: (0o120777 << 16) >>> 0,
    }]);
    expect(() => extractZipSafely(symlink, target)).toThrow(/symlink/);
    expect(existsSync(join(target, "link"))).toBe(false);
  });

  it("rejects a traversing entry inside a downloaded artifact", async () => {
    const evilZip = buildZip([
      { name: "python.exe", data: "MZ-fake-python" },
      { name: "../evil.txt", data: "x" },
    ]);
    const plan = fixturePlan();
    plan.python = {
      ...plan.python,
      sha256: createHash("sha256").update(evilZip).digest("hex"),
      sizeBytes: evilZip.length,
    };
    const parent = makeTempDir();
    const envDir = join(parent, "sanremes-llm-env");
    const fetchImpl: typeof fetch = async (input) =>
      new Response(new Uint8Array(String(input) === plan.python.url ? evilZip : numpyZip));
    const bootstrap = new SanRemesLlmBootstrap({ envDir, plan, fetchImpl });
    await expect(bootstrap.ensureInstalled()).rejects.toThrow(/unsafe path/);
    expect(bootstrap.state.status).toBe("failed");
    expect(existsSync(join(parent, "evil.txt"))).toBe(false);
    expect(existsSync(envDir)).toBe(false);
    expect(readdirSync(parent)).toEqual([]);
  });
});
