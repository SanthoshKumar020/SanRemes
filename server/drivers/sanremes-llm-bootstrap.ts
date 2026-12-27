import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { inflateRawSync } from "node:zlib";

export interface SanRemesLlmBootstrapArtifact {
  name: "python" | "numpy";
  version: string;
  url: string;
  sha256: string;
  sizeBytes: number;
}

export interface SanRemesLlmBootstrapPlan {
  python: SanRemesLlmBootstrapArtifact;
  numpy: SanRemesLlmBootstrapArtifact;
  totalBytes: number;
}

export type SanRemesLlmBootstrapState =
  | { status: "idle" }
  | { status: "downloading"; artifact: "python" | "numpy"; receivedBytes: number; totalBytes: number }
  | { status: "installing" }
  | { status: "ready"; pythonPath: string; envDir: string }
  | { status: "failed"; reason: string; retryable: true };

export interface SanRemesLlmBootstrapOptions {
  envDir?: string;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  platform?: string;
  arch?: string;
  plan?: SanRemesLlmBootstrapPlan | null;
  fetchImpl?: typeof fetch;
  onState?: (state: SanRemesLlmBootstrapState) => void;
}

// Security invariant: bootstrap code is downloaded and then executed, so the
// only hosts it may ever come from are the two official ones below, over
// HTTPS, and every artifact is SHA-256-verified against its pin before any
// extraction or execution.
const ALLOWED_HOSTS = new Set(["www.python.org", "files.pythonhosted.org"]);
const MARKER_FILE = ".sanremes-llm-env.json";
const MAX_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;

/** The pinned download plan, or null where the system Python path is used instead. */
export function sanRemesLlmBootstrapPlan(
  platform: string = process.platform,
  arch: string = process.arch,
): SanRemesLlmBootstrapPlan | null {
  if (platform !== "win32" || arch !== "x64") return null;
  const python: SanRemesLlmBootstrapArtifact = {
    name: "python",
    version: "3.12.8",
    url: "https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip",
    sha256: "8d3f33be9eb810f23c102f08475af2854e50484b8e4e06275e937be61ce3d2fb",
    sizeBytes: 11_094_114,
  };
  const numpy: SanRemesLlmBootstrapArtifact = {
    name: "numpy",
    version: "2.1.3",
    url: "https://files.pythonhosted.org/packages/a6/84/fa11dad3404b7634aaab50733581ce11e5350383311ea7a7010f464c0170/numpy-2.1.3-cp312-cp312-win_amd64.whl",
    sha256: "0d30c543f02e84e92c4b1f415b7c6b5326cbe45ee7882b6b77db7195fb971e3a",
    sizeBytes: 12_566_858,
  };
  return { python, numpy, totalBytes: python.sizeBytes + numpy.sizeBytes };
}

export function sanRemesLlmEnvDir(options: SanRemesLlmBootstrapOptions = {}): string {
  const env = options.env ?? process.env;
  return options.envDir
    ?? env.SANREMES_LLM_ENV_DIR
    ?? join(options.homeDir ?? homedir(), ".sanremes", "sanremes-llm-env");
}

interface EnvMarker {
  pythonVersion: string;
  numpyVersion: string;
  pythonSha256: string;
  numpySha256: string;
}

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

interface ZipEntry {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  externalAttributes: number;
}

function readZipEntries(archive: Buffer): ZipEntry[] {
  let eocd = -1;
  const scanFloor = Math.max(0, archive.length - 65_557);
  for (let offset = archive.length - 22; offset >= scanFloor; offset--) {
    if (archive.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error("downloaded archive is not a zip file");
  const count = archive.readUInt16LE(eocd + 10);
  let offset = archive.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let index = 0; index < count; index++) {
    if (offset + 46 > archive.length || archive.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("downloaded archive has a corrupt central directory");
    }
    const flags = archive.readUInt16LE(offset + 8);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const entry: ZipEntry = {
      name: archive.toString("utf8", offset + 46, offset + 46 + nameLength),
      method: archive.readUInt16LE(offset + 10),
      crc: archive.readUInt32LE(offset + 16),
      compressedSize: archive.readUInt32LE(offset + 20),
      uncompressedSize: archive.readUInt32LE(offset + 24),
      localOffset: archive.readUInt32LE(offset + 42),
      externalAttributes: archive.readUInt32LE(offset + 38),
    };
    if (flags & 0x1) throw new Error(`archive entry ${entry.name} is encrypted`);
    if (entry.compressedSize === 0xffffffff || entry.uncompressedSize === 0xffffffff) {
      throw new Error(`archive entry ${entry.name} uses unsupported zip64 sizes`);
    }
    entries.push(entry);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function entryData(archive: Buffer, entry: ZipEntry): Buffer {
  const offset = entry.localOffset;
  if (offset + 30 > archive.length || archive.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error(`archive entry ${entry.name} has a corrupt local header`);
  }
  const nameLength = archive.readUInt16LE(offset + 26);
  const extraLength = archive.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLength + extraLength;
  const compressed = archive.subarray(start, start + entry.compressedSize);
  if (compressed.length !== entry.compressedSize) {
    throw new Error(`archive entry ${entry.name} is truncated`);
  }
  let data: Buffer;
  if (entry.method === 0) {
    data = Buffer.from(compressed);
  } else if (entry.method === 8) {
    data = inflateRawSync(compressed, { maxOutputLength: Math.max(1, entry.uncompressedSize) });
  } else {
    throw new Error(`archive entry ${entry.name} uses unsupported compression method ${entry.method}`);
  }
  if (data.length !== entry.uncompressedSize || crc32(data) !== entry.crc) {
    throw new Error(`archive entry ${entry.name} failed its integrity check`);
  }
  return data;
}

/** Extracts a verified archive under targetDir; rejects traversal, absolute paths and symlinks. */
export function extractZipSafely(archive: Buffer, targetDir: string): void {
  const root = resolve(targetDir);
  let totalUncompressed = 0;
  for (const entry of readZipEntries(archive)) {
    const unixMode = entry.externalAttributes >>> 16;
    if ((unixMode & 0o170000) === 0o120000) {
      throw new Error(`archive entry ${entry.name} is a symlink`);
    }
    const segments = entry.name.split(/[\\/]+/).filter((segment) => segment !== "" && segment !== ".");
    if (segments.length === 0 || segments.some((segment) => segment === ".." || segment.includes(":"))) {
      throw new Error(`archive entry ${entry.name} has an unsafe path`);
    }
    const destination = resolve(root, ...segments);
    if (destination !== root && !destination.startsWith(root + sep)) {
      throw new Error(`archive entry ${entry.name} escapes the install directory`);
    }
    if (entry.name.endsWith("/") || entry.name.endsWith("\\")) {
      mkdirSync(destination, { recursive: true });
      continue;
    }
    totalUncompressed += entry.uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error("archive expands beyond the allowed size");
    }
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, entryData(archive, entry));
  }
}

function assertAllowedUrl(rawUrl: string): void {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error(`refusing to download the local runtime from ${url.hostname}`);
  }
}

/**
 * One-time automatic install of the pinned embeddable Python + numpy into the
 * user's own data directory (no admin rights). Concurrent callers share one
 * install; a failure leaves no partial environment and can be retried.
 */
export class SanRemesLlmBootstrap {
  readonly envDir: string;
  readonly plan: SanRemesLlmBootstrapPlan | null;
  private readonly fetchImpl: typeof fetch;
  private readonly onState?: (state: SanRemesLlmBootstrapState) => void;
  private currentState: SanRemesLlmBootstrapState = { status: "idle" };
  private inflight: Promise<string | null> | null = null;

  constructor(options: SanRemesLlmBootstrapOptions = {}) {
    this.envDir = sanRemesLlmEnvDir(options);
    this.plan = options.plan !== undefined
      ? options.plan
      : sanRemesLlmBootstrapPlan(options.platform, options.arch);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.onState = options.onState;
  }

  get state(): SanRemesLlmBootstrapState {
    return this.currentState;
  }

  private setState(state: SanRemesLlmBootstrapState): void {
    this.currentState = state;
    this.onState?.(state);
  }

  private pythonPathIn(envDir: string): string {
    return join(envDir, "python.exe");
  }

  /** The installed python.exe when the marker still matches the pins, else null. Never downloads. */
  installedPythonPath(): string | null {
    if (!this.plan) return null;
    try {
      const marker = JSON.parse(readFileSync(join(this.envDir, MARKER_FILE), "utf8")) as Partial<EnvMarker>;
      const matches = marker.pythonVersion === this.plan.python.version
        && marker.numpyVersion === this.plan.numpy.version
        && marker.pythonSha256 === this.plan.python.sha256
        && marker.numpySha256 === this.plan.numpy.sha256;
      if (!matches) return null;
      const pythonPath = this.pythonPathIn(this.envDir);
      const pth = readFileSync(join(this.envDir, "python312._pth"), "utf8");
      const intact = existsSync(pythonPath)
        && existsSync(join(this.envDir, "Lib", "site-packages", "numpy", "__init__.py"))
        && pth.includes("Lib/site-packages")
        && /^import site$/m.test(pth);
      return intact ? pythonPath : null;
    } catch {
      return null;
    }
  }

  /**
   * Resolves the bootstrapped python.exe, downloading and installing on first
   * need. Resolves null when this platform has no download plan; rejects with
   * the failure reason (also kept in state) when the install fails.
   */
  ensureInstalled(): Promise<string | null> {
    if (!this.plan) return Promise.resolve(null);
    const installed = this.installedPythonPath();
    if (installed) {
      this.setState({ status: "ready", pythonPath: installed, envDir: this.envDir });
      return Promise.resolve(installed);
    }
    this.inflight ??= this.install(this.plan).finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private async download(artifact: SanRemesLlmBootstrapArtifact): Promise<Buffer> {
    assertAllowedUrl(artifact.url);
    let response: Response;
    try {
      response = await this.fetchImpl(artifact.url, { redirect: "follow" });
    } catch (error) {
      throw new Error(`could not download ${artifact.name} ${artifact.version}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (response.url) assertAllowedUrl(response.url);
    if (!response.ok) {
      throw new Error(`could not download ${artifact.name} ${artifact.version}: HTTP ${response.status}`);
    }
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    this.setState({ status: "downloading", artifact: artifact.name, receivedBytes, totalBytes: artifact.sizeBytes });
    if (response.body) {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(Buffer.from(value));
          receivedBytes += value.byteLength;
          this.setState({ status: "downloading", artifact: artifact.name, receivedBytes, totalBytes: artifact.sizeBytes });
        }
      }
    } else {
      const body = Buffer.from(await response.arrayBuffer());
      chunks.push(body);
      receivedBytes = body.length;
    }
    const archive = Buffer.concat(chunks);
    if (archive.length !== artifact.sizeBytes) {
      throw new Error(`${artifact.name} ${artifact.version} download was ${archive.length} bytes, expected ${artifact.sizeBytes}`);
    }
    const digest = createHash("sha256").update(archive).digest("hex");
    if (digest !== artifact.sha256) {
      throw new Error(`${artifact.name} ${artifact.version} failed its SHA-256 check and was not installed`);
    }
    return archive;
  }

  private async install(plan: SanRemesLlmBootstrapPlan): Promise<string> {
    const stagingDir = `${this.envDir}.tmp-${process.pid}-${randomUUID()}`;
    try {
      const pythonArchive = await this.download(plan.python);
      const numpyArchive = await this.download(plan.numpy);
      this.setState({ status: "installing" });
      rmSync(stagingDir, { recursive: true, force: true });
      mkdirSync(join(stagingDir, "Lib", "site-packages"), { recursive: true });
      extractZipSafely(pythonArchive, stagingDir);
      extractZipSafely(numpyArchive, join(stagingDir, "Lib", "site-packages"));
      // The embeddable distribution ignores site-packages until its _pth file
      // lists the directory and enables `import site`.
      writeFileSync(join(stagingDir, "python312._pth"), "python312.zip\n.\nLib/site-packages\nimport site\n");
      const marker: EnvMarker = {
        pythonVersion: plan.python.version,
        numpyVersion: plan.numpy.version,
        pythonSha256: plan.python.sha256,
        numpySha256: plan.numpy.sha256,
      };
      writeFileSync(join(stagingDir, MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`);
      mkdirSync(dirname(this.envDir), { recursive: true });
      const backupDir = `${this.envDir}.old-${process.pid}-${randomUUID()}`;
      const hadPrevious = existsSync(this.envDir);
      if (hadPrevious) renameSync(this.envDir, backupDir);
      try {
        renameSync(stagingDir, this.envDir);
      } catch (error) {
        if (hadPrevious) renameSync(backupDir, this.envDir);
        throw error;
      }
      if (hadPrevious) rmSync(backupDir, { recursive: true, force: true });
      const pythonPath = this.pythonPathIn(this.envDir);
      this.setState({ status: "ready", pythonPath, envDir: this.envDir });
      return pythonPath;
    } catch (error) {
      rmSync(stagingDir, { recursive: true, force: true });
      const reason = error instanceof Error ? error.message : String(error);
      this.setState({ status: "failed", reason, retryable: true });
      throw error instanceof Error ? error : new Error(reason);
    }
  }
}
