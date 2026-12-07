// Vercel, over its REST API with the user's own token (api.vercel.com).
// No SDK, no MCP: plain fetch, so every deployment is a real API call with a
// real preview URL. The token is never logged and never appears in an error.
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import type { VercelDeployment, VercelEnvVar, VercelProject, VercelUser } from "../shared/integrations.ts";

export const VERCEL_API = "https://api.vercel.com";
export const VERCEL_PROJECT_NAME = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Vercel's file limit is far above this; the cap keeps a mistaken folder
 * (a build output, a node_modules slip-through) from uploading gigabytes. */
export const DEPLOY_MAX_FILES = 500;
export const DEPLOY_MAX_TOTAL_BYTES = 25 * 1024 * 1024;
export const DEPLOY_MAX_FILE_BYTES = 10 * 1024 * 1024;

export class VercelError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type VercelFetch = (url: string, init: RequestInit) => Promise<Response>;

interface VercelFile {
  file: string;
  data: string;
  encoding: "base64";
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const asString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const asNumber = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);

/** A deployment-ready project name from a company name: lowercase, hyphens,
 * no leading or trailing hyphen, Vercel's own shape. */
export function toProjectName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
  return slug || "company-site";
}

export function normalizeVercelUrl(url: string): string {
  return url.startsWith("http://") || url.startsWith("https://") ? url : `https://${url}`;
}

export class VercelClient {
  private readonly token: string;
  private readonly fetchImpl: VercelFetch;

  constructor(token: string, fetchImpl: VercelFetch = fetch) {
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  private async call(path: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${VERCEL_API}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
      });
    } catch (error) {
      throw new VercelError(0, `Vercel is unreachable: ${error instanceof Error ? error.message : "network error"}`);
    }
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      const message = isObject(body) && isObject(body.error) && typeof body.error.message === "string"
        ? body.error.message
        : `Vercel answered ${res.status}`;
      throw new VercelError(res.status, message.replace(this.token, "[token]"));
    }
    return body;
  }

  /** Validates the token and names its owner. */
  async getUser(): Promise<VercelUser> {
    const body = await this.call("/v2/user");
    if (!isObject(body) || !isObject(body.user)) throw new VercelError(502, "Vercel answered without a user");
    const user = body.user;
    const id = asString(user.id);
    const username = asString(user.username);
    if (!id || !username) throw new VercelError(502, "Vercel answered without a user id");
    return { id, username, name: asString(user.name), email: asString(user.email) };
  }

  async listProjects(limit = 100): Promise<VercelProject[]> {
    const body = await this.call(`/v9/projects?limit=${limit}`);
    if (!isObject(body) || !Array.isArray(body.projects)) throw new VercelError(502, "Vercel answered without projects");
    return body.projects
      .filter(isObject)
      .map((project) => ({ id: asString(project.id) ?? "", name: asString(project.name) ?? "", framework: asString(project.framework), updatedAt: asNumber(project.updatedAt) }))
      .filter((project) => project.id && project.name);
  }

  async listDeployments(projectId?: string, limit = 20): Promise<VercelDeployment[]> {
    const query = projectId ? `?projectId=${encodeURIComponent(projectId)}&limit=${limit}` : `?limit=${limit}`;
    const body = await this.call(`/v6/deployments${query}`);
    if (!isObject(body) || !Array.isArray(body.deployments)) throw new VercelError(502, "Vercel answered without deployments");
    return body.deployments.filter(isObject).map((entry) => ({
      id: asString(entry.uid) ?? "",
      name: asString(entry.name) ?? "",
      url: normalizeVercelUrl(asString(entry.url) ?? ""),
      state: asString(entry.state) ?? "",
      readyState: asString(entry.readyState),
      projectId: asString(entry.projectId),
      createdAt: asNumber(entry.createdAt),
    })).filter((entry) => entry.id && entry.url);
  }

  async getDeployment(id: string): Promise<VercelDeployment> {
    const body = await this.call(`/v13/deployments/${encodeURIComponent(id)}`);
    if (!isObject(body)) throw new VercelError(502, "Vercel answered without a deployment");
    const url = asString(body.url);
    if (!url) throw new VercelError(502, "Vercel answered without a deployment URL");
    return {
      id: asString(body.id) ?? id,
      name: asString(body.name) ?? "",
      url: normalizeVercelUrl(url),
      state: asString(body.readyState) ?? "",
      readyState: asString(body.readyState),
      projectId: asString(body.projectId),
      createdAt: asNumber(body.createdAt),
    };
  }

  /** Deploys a file tree as a preview deployment. Vercel creates the project
   * from `name` when it does not exist yet. */
  async createDeployment(input: { name: string; files: VercelFile[]; target?: "preview" | "production" }): Promise<VercelDeployment> {
    if (!VERCEL_PROJECT_NAME.test(input.name)) throw new VercelError(400, "project name must be lowercase letters, digits and hyphens");
    if (input.files.length === 0) throw new VercelError(400, "nothing to deploy: the folder is empty");
    const body = await this.call("/v13/deployments", {
      method: "POST",
      body: JSON.stringify({
        name: input.name,
        files: input.files,
        target: input.target ?? "preview",
        projectSettings: { framework: null },
      }),
    });
    if (!isObject(body)) throw new VercelError(502, "Vercel answered without a deployment");
    const url = asString(body.url);
    const id = asString(body.id);
    if (!url || !id) throw new VercelError(502, "Vercel answered without a deployment URL");
    return {
      id,
      name: asString(body.name) ?? input.name,
      url: normalizeVercelUrl(url),
      state: asString(body.readyState) ?? "",
      readyState: asString(body.readyState),
      projectId: asString(body.projectId),
      createdAt: asNumber(body.createdAt),
    };
  }

  async listEnvVars(projectId: string): Promise<VercelEnvVar[]> {
    const body = await this.call(`/v10/projects/${encodeURIComponent(projectId)}/env`);
    if (!isObject(body) || !Array.isArray(body.envs)) throw new VercelError(502, "Vercel answered without env vars");
    return body.envs.filter(isObject).map((entry) => ({
      id: asString(entry.id) ?? "",
      key: asString(entry.key) ?? "",
      type: asString(entry.type) ?? "",
      target: Array.isArray(entry.target) ? entry.target.filter((item): item is string => typeof item === "string") : [],
    })).filter((entry) => entry.id && entry.key);
  }

  async createEnvVar(projectId: string, input: { key: string; value: string; target?: string[] }): Promise<VercelEnvVar> {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(input.key)) throw new VercelError(400, "env var name must start with a letter or underscore and hold only letters, digits and underscores");
    if (!input.value) throw new VercelError(400, "env var value must not be empty");
    const body = await this.call(`/v10/projects/${encodeURIComponent(projectId)}/env`, {
      method: "POST",
      body: JSON.stringify({
        key: input.key,
        value: input.value,
        type: "encrypted",
        target: input.target ?? ["preview", "production"],
      }),
    });
    if (!isObject(body) || !isObject(body.created)) throw new VercelError(502, "Vercel answered without the created env var");
    const created = body.created;
    return {
      id: asString(created.id) ?? "",
      key: asString(created.key) ?? input.key,
      type: asString(created.type) ?? "encrypted",
      target: Array.isArray(created.target) ? created.target.filter((item): item is string => typeof item === "string") : [],
    };
  }
}

const SKIP_DIRS = new Set([".git", "node_modules", ".vercel", ".next", "dist", "build"]);

/** The deployable files under a folder, as Vercel's inline file tree:
 * relative POSIX paths with base64 bodies. */
export async function collectDeployFiles(root: string): Promise<VercelFile[]> {
  const files: VercelFile[] = [];
  let total = 0;
  const walk = async (dir: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= DEPLOY_MAX_FILES) return;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
        await walk(path);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(path).catch(() => null);
      if (!info || info.size > DEPLOY_MAX_FILE_BYTES) continue;
      if (total + info.size > DEPLOY_MAX_TOTAL_BYTES) continue;
      const data = await readFile(path);
      total += data.length;
      files.push({ file: relative(root, path).split(sep).join("/"), data: data.toString("base64"), encoding: "base64" });
    }
  };
  await walk(root);
  return files.sort((a, b) => (a.file < b.file ? -1 : 1));
}
