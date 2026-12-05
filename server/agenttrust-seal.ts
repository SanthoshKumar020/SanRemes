// AgentTrust Seal: one agent proves to the next that a handoff file was not changed.
// A seal is a SHA-256 hash of the file plus an HMAC over it with a machine-local key
// (generated once, kept 0600, never shipped with the file). Verifying recomputes both
// and fails closed on any mismatch, missing seal or unreadable key. Only node:crypto.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { DATA_DIR } from "./config.ts";

export const AGENTTRUST_KEY_FILE = "agenttrust-key";

export interface AgentTrustSeal {
  algorithm: "sha256-hmac";
  hash: string;
  signature: string;
  sealedAt: string;
}

export interface SealVerification {
  valid: boolean;
  reason: string | null;
}

function keyPath(dataDir: string): string {
  return `${dataDir}/${AGENTTRUST_KEY_FILE}`;
}

function sealPath(filePath: string): string {
  return `${filePath}.seal.json`;
}

function loadOrCreateKey(dataDir: string): Buffer | null {
  try {
    const path = keyPath(dataDir);
    if (existsSync(path)) {
      const text = readFileSync(path, "utf8").trim();
      if (/^[a-f0-9]{64}$/u.test(text)) return Buffer.from(text, "hex");
      return null;
    }
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const key = randomBytes(32);
    writeFileSync(path, `${key.toString("hex")}\n`, { mode: 0o600 });
    return key;
  } catch {
    return null;
  }
}

function hashOf(contents: Buffer): string {
  return createHash("sha256").update(contents).digest("hex");
}

function signatureOf(key: Buffer, hash: string, contents: Buffer): string {
  return createHmac("sha256", key).update(hash).update(contents).digest("hex");
}

/** Seals bytes in memory: the hash and signature a later verify recomputes. Null when no key is available. */
export function sealContents(contents: string | Buffer, dataDir: string = DATA_DIR): AgentTrustSeal | null {
  const key = loadOrCreateKey(dataDir);
  if (!key) return null;
  const bytes = typeof contents === "string" ? Buffer.from(contents, "utf8") : contents;
  const hash = hashOf(bytes);
  return { algorithm: "sha256-hmac", hash, signature: signatureOf(key, hash, bytes), sealedAt: new Date().toISOString() };
}

/**
 * Seals a file on disk, writing the seal beside it as <file>.seal.json. Null when
 * the file cannot be read or no key is available.
 */
export function sealFile(filePath: string, dataDir: string = DATA_DIR): AgentTrustSeal | null {
  let contents: Buffer;
  try {
    contents = readFileSync(filePath);
  } catch {
    return null;
  }
  const seal = sealContents(contents, dataDir);
  if (!seal) return null;
  try {
    writeFileSync(sealPath(filePath), `${JSON.stringify(seal, null, 2)}\n`, { mode: 0o600 });
  } catch {
    return null;
  }
  return seal;
}

function sameHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Verifies a sealed file: the hash must match the file, and the signature must match
 * the hash, the file and this machine's key. Any failure — missing seal, unreadable
 * file or key, either mismatch — is invalid, never an exception.
 */
export function verifyFile(filePath: string, dataDir: string = DATA_DIR): SealVerification {
  let contents: Buffer;
  try {
    contents = readFileSync(filePath);
  } catch {
    return { valid: false, reason: "file unreadable" };
  }
  let seal: unknown;
  try {
    seal = JSON.parse(readFileSync(sealPath(filePath), "utf8"));
  } catch {
    return { valid: false, reason: "no seal file" };
  }
  if (!seal || typeof seal !== "object" || Array.isArray(seal)) return { valid: false, reason: "seal unreadable" };
  const entry = seal as Record<string, unknown>;
  if (entry.algorithm !== "sha256-hmac" || typeof entry.hash !== "string" || typeof entry.signature !== "string") {
    return { valid: false, reason: "seal unreadable" };
  }
  const hash = hashOf(contents);
  if (!sameHex(hash, entry.hash)) return { valid: false, reason: "hash mismatch" };
  const key = loadOrCreateKey(dataDir);
  if (!key) return { valid: false, reason: "key unreadable" };
  if (!sameHex(signatureOf(key, hash, contents), entry.signature)) return { valid: false, reason: "signature mismatch" };
  return { valid: true, reason: null };
}
