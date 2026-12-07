// Integration tokens, sealed: the whole store file is AES-256-GCM under a key
// of its own (a 0600 file beside the store), the email/webhook pattern. No
// route, card, bot or log ever gets a token back; only a sealed yes/no and,
// for Vercel, the account name the token belongs to.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { VercelUser } from "../shared/integrations.ts";
import { writeFileAtomic } from "./atomic.ts";

export const INTEGRATIONS_FILE = "integrations.json.enc";
export const INTEGRATIONS_KEY_FILE = "integrations-key";

interface StoredIntegrations {
  vercelToken?: string;
  vercelUser?: VercelUser;
  githubPat?: string;
}

const empty = (): StoredIntegrations => ({});

export class IntegrationsStore {
  private readonly dir: string;
  private readonly file: string;
  private readonly keyFile: string;

  constructor(dataDir: string) {
    this.dir = dataDir;
    this.file = join(dataDir, INTEGRATIONS_FILE);
    this.keyFile = join(dataDir, INTEGRATIONS_KEY_FILE);
  }

  private sealKey(create: boolean): Buffer | null {
    try {
      const key = readFileSync(this.keyFile, "utf8").trim();
      if (/^[a-f0-9]{64}$/u.test(key)) return Buffer.from(key, "hex");
    } catch {
      // No key yet.
    }
    if (!create) return null;
    const key = randomBytes(32);
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.keyFile, `${key.toString("hex")}\n`, { mode: 0o600 });
    return key;
  }

  private read(): StoredIntegrations {
    const key = this.sealKey(false);
    if (!key) return empty();
    let sealed: Buffer;
    try {
      sealed = readFileSync(this.file);
    } catch {
      return empty();
    }
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
      decipher.setAuthTag(sealed.subarray(sealed.length - 16));
      const plain = Buffer.concat([decipher.update(sealed.subarray(12, sealed.length - 16)), decipher.final()]).toString("utf8");
      const parsed = JSON.parse(plain) as Partial<StoredIntegrations>;
      return {
        ...(typeof parsed.vercelToken === "string" ? { vercelToken: parsed.vercelToken } : {}),
        ...(parsed.vercelUser && typeof parsed.vercelUser === "object" ? { vercelUser: parsed.vercelUser as VercelUser } : {}),
        ...(typeof parsed.githubPat === "string" ? { githubPat: parsed.githubPat } : {}),
      };
    } catch {
      return empty();
    }
  }

  private write(next: StoredIntegrations): void {
    const key = this.sealKey(true);
    if (!key) throw new Error("could not create the integrations key");
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    const body = Buffer.concat([cipher.update(JSON.stringify(next), "utf8"), cipher.final()]);
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.file, Buffer.concat([nonce, body, cipher.getAuthTag()]), { mode: 0o600 });
  }

  vercelToken(): string | null {
    return this.read().vercelToken ?? null;
  }

  vercelUser(): VercelUser | null {
    return this.read().vercelUser ?? null;
  }

  setVercel(token: string, user: VercelUser): void {
    const current = this.read();
    this.write({ ...current, vercelToken: token, vercelUser: user });
  }

  clearVercel(): void {
    const current = this.read();
    const { vercelToken: _token, vercelUser: _user, ...rest } = current;
    this.write(rest);
  }

  githubPat(): string | null {
    return this.read().githubPat ?? null;
  }

  setGithubPat(token: string): void {
    this.write({ ...this.read(), githubPat: token });
  }

  clearGithubPat(): void {
    const current = this.read();
    const { githubPat: _pat, ...rest } = current;
    this.write(rest);
  }
}
