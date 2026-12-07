// Integrations Hub routes, delegated from the company routes (server/routes/
// company.ts): Vercel token connect + deploys, GitHub status/repos/PAT,
// the 42-tool catalog, and Composio status. Nothing here claims a connection
// it did not verify, and no token ever leaves the sealed store.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CompanyDeployment } from "../../shared/company.ts";
import { COMPOSIO_TRIGGERS_NOTE, VERCEL_HOBBY_NOTE, type IntegrationsHubState } from "../../shared/integrations.ts";
import type { CompanyStore } from "../company-store.ts";
import { catalogCounts, freeMcpServers, INTEGRATION_CATALOG } from "../integrations-catalog.ts";
import { GitHubSurface, isRepoName, type GhRunner } from "../integrations-github.ts";
import { IntegrationsStore } from "../integrations-store.ts";
import { MCP_DEFAULT_SERVER_IDS, mcpPickerServer } from "../mcp-defaults.ts";
import { collectDeployFiles, toProjectName, VercelClient, VercelError, type VercelFetch } from "../vercel.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface IntegrationsRouteDeps {
  companies: CompanyStore;
  dataDir: string;
  now?: () => number;
  fetchImpl?: VercelFetch;
  gh?: GhRunner;
}

const HUB = "/api/integrations";
const VERCEL_CONNECT = "/api/integrations/vercel/connect";
const VERCEL_DISCONNECT = "/api/integrations/vercel/disconnect";
const VERCEL_PROJECTS = "/api/integrations/vercel/projects";
const VERCEL_DEPLOYMENTS = "/api/integrations/vercel/deployments";
const GITHUB_STATUS = "/api/integrations/github/status";
const GITHUB_REPOS = "/api/integrations/github/repos";
const GITHUB_CONNECT = "/api/integrations/github/connect";
const GITHUB_DISCONNECT = "/api/integrations/github/disconnect";
const COMPOSIO_STATUS = "/api/integrations/composio/status";
const COMPANY_DEPLOYMENTS = /^\/api\/companies\/([\w-]{1,128})\/deployments$/;
const COMPANY_DEPLOYMENT_ONE = /^\/api\/companies\/([\w-]{1,128})\/deployments\/([\w-]{1,128})$/;
const COMPANY_DEPLOYMENT_ENV = /^\/api\/companies\/([\w-]{1,128})\/deployments\/([\w-]{1,128})\/env$/;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const NOT_CONNECTED = "Vercel is not connected: paste a token from vercel.com/account/tokens in the Integrations Hub first.";

function composioKeyConfigured(dataDir: string): boolean {
  if (typeof process.env.COMPOSIO_API_KEY === "string" && process.env.COMPOSIO_API_KEY.trim()) return true;
  try {
    const parsed = JSON.parse(readFileSync(join(dataDir, "config.json"), "utf8")) as unknown;
    return isObject(parsed) && isObject(parsed.composio) && typeof parsed.composio.apiKey === "string" && Boolean(parsed.composio.apiKey.trim());
  } catch {
    return false;
  }
}

async function validateGithubPat(token: string, fetchImpl: VercelFetch): Promise<string> {
  let res: Response;
  try {
    res = await fetchImpl("https://api.github.com/user", { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
  } catch {
    throw new VercelError(0, "GitHub is unreachable");
  }
  if (!res.ok) throw new VercelError(res.status, res.status === 401 ? "GitHub rejected that token" : `GitHub answered ${res.status}`);
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!isObject(body) || typeof body.login !== "string") throw new VercelError(502, "GitHub answered without a user");
  return body.login;
}

export function createIntegrationsRoutes(deps: IntegrationsRouteDeps): RouteHandler {
  const { companies, dataDir } = deps;
  const now = deps.now ?? Date.now;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const store = new IntegrationsStore(dataDir);
  const github = new GitHubSurface(deps.gh);

  const vercelClient = (): VercelClient | null => {
    const token = store.vercelToken();
    return token ? new VercelClient(token, fetchImpl) : null;
  };

  const hubState = async (): Promise<IntegrationsHubState> => {
    const ghStatus = await github.status().catch(() => ({ signedIn: false, account: null, detail: "" }));
    const token = store.vercelToken();
    return {
      catalog: [...INTEGRATION_CATALOG],
      counts: catalogCounts(INTEGRATION_CATALOG),
      mcp: {
        local: MCP_DEFAULT_SERVER_IDS.map((id) => ({ id, name: mcpPickerServer(id)?.name ?? id, auth: "none", on: true })),
        remote: freeMcpServers().map((server) => ({ id: server.id, name: server.name, url: server.url, auth: server.auth, on: false })),
      },
      vercel: { connected: token !== null, ...(store.vercelUser() ? { user: store.vercelUser()! } : {}) },
      github: { signedIn: ghStatus.signedIn, account: ghStatus.account },
      composio: { keyConfigured: composioKeyConfigured(dataDir), triggers: COMPOSIO_TRIGGERS_NOTE },
      hobbyNote: VERCEL_HOBBY_NOTE,
    };
  };

  return async ({ req, res, path, method, json, readBody }) => {
    if (method === "GET" && path === HUB) {
      return json(res, 200, await hubState());
    }
    if (method === "GET" && path === COMPOSIO_STATUS) {
      return json(res, 200, {
        keyConfigured: composioKeyConfigured(dataDir),
        triggers: COMPOSIO_TRIGGERS_NOTE,
        broker: "not built: push triggers need a Cloudflare Worker + D1 broker and the user's Cloudflare login, which is a separate decision.",
      });
    }
    if (method === "GET" && path === GITHUB_STATUS) {
      return json(res, 200, await github.status());
    }
    if (method === "GET" && path === GITHUB_REPOS) {
      let limit = 50;
      try {
        const url = new URL(`http://localhost${path}`);
        const asked = Number(url.searchParams.get("limit"));
        if (Number.isFinite(asked) && asked > 0) limit = Math.min(100, Math.floor(asked));
      } catch {
        // Keep the default.
      }
      try {
        return json(res, 200, { repos: await github.listRepos(limit) });
      } catch (error) {
        return json(res, 400, { error: error instanceof Error ? error.message : "GitHub repo list failed" });
      }
    }
    if (method === "POST" && path === GITHUB_CONNECT) {
      const body = await readBody(req);
      if (!isObject(body) || typeof body.token !== "string" || !body.token.trim() || body.token.length > 4096) {
        return json(res, 400, { error: "token must be a non-empty string" });
      }
      const token = body.token.trim();
      try {
        const login = await validateGithubPat(token, fetchImpl);
        store.setGithubPat(token);
        return json(res, 200, { connected: true, account: login });
      } catch (error) {
        return json(res, error instanceof VercelError ? (error.status || 400) : 400, { error: error instanceof Error ? error.message : "GitHub rejected that token" });
      }
    }
    if (method === "POST" && path === GITHUB_DISCONNECT) {
      store.clearGithubPat();
      return json(res, 200, { connected: false });
    }
    if (method === "POST" && path === VERCEL_CONNECT) {
      const body = await readBody(req);
      if (!isObject(body) || typeof body.token !== "string" || !body.token.trim() || body.token.length > 4096) {
        return json(res, 400, { error: "token must be a non-empty string" });
      }
      const token = body.token.trim();
      const client = new VercelClient(token, fetchImpl);
      try {
        const user = await client.getUser();
        store.setVercel(token, user);
        return json(res, 200, { connected: true, user });
      } catch (error) {
        return json(res, error instanceof VercelError && error.status ? error.status : 400, { error: error instanceof Error ? error.message : "Vercel rejected that token" });
      }
    }
    if (method === "POST" && path === VERCEL_DISCONNECT) {
      store.clearVercel();
      return json(res, 200, { connected: false });
    }
    if (method === "GET" && path === VERCEL_PROJECTS) {
      const client = vercelClient();
      if (!client) return json(res, 503, { error: NOT_CONNECTED });
      try {
        return json(res, 200, { projects: await client.listProjects() });
      } catch (error) {
        return json(res, error instanceof VercelError && error.status ? error.status : 502, { error: error instanceof Error ? error.message : "Vercel request failed" });
      }
    }
    if (method === "GET" && path === VERCEL_DEPLOYMENTS) {
      const client = vercelClient();
      if (!client) return json(res, 503, { error: NOT_CONNECTED });
      try {
        return json(res, 200, { deployments: await client.listDeployments() });
      } catch (error) {
        return json(res, error instanceof VercelError && error.status ? error.status : 502, { error: error instanceof Error ? error.message : "Vercel request failed" });
      }
    }
    let m: RegExpMatchArray | null = null;
    m = path.match(COMPANY_DEPLOYMENT_ENV);
    if (m && method === "POST") {
      const companyId = m[1]!;
      const deploymentId = m[2]!;
      const company = companies.get(companyId);
      if (!company) return json(res, 404, { error: "no such company" });
      const deployment = company.deployments?.find((entry) => entry.id === deploymentId);
      if (!deployment) return json(res, 404, { error: "no such deployment" });
      if (!deployment.projectId) return json(res, 400, { error: "this deployment has no Vercel project to set env vars on" });
      const client = vercelClient();
      if (!client) return json(res, 503, { error: NOT_CONNECTED });
      const body = await readBody(req);
      if (!isObject(body) || typeof body.key !== "string" || typeof body.value !== "string") {
        return json(res, 400, { error: "key and value must be strings" });
      }
      try {
        const created = await client.createEnvVar(deployment.projectId, { key: body.key, value: body.value });
        return json(res, 201, { env: created });
      } catch (error) {
        return json(res, error instanceof VercelError && error.status ? error.status : 502, { error: error instanceof Error ? error.message : "Vercel request failed" });
      }
    }
    m = path.match(COMPANY_DEPLOYMENT_ONE);
    if (m && method === "GET") {
      const companyId = m[1]!;
      const deploymentId = m[2]!;
      const company = companies.get(companyId);
      if (!company) return json(res, 404, { error: "no such company" });
      const deployment = company.deployments?.find((entry) => entry.id === deploymentId);
      if (!deployment) return json(res, 404, { error: "no such deployment" });
      const client = vercelClient();
      if (!client) return json(res, 200, { deployment });
      try {
        const live = await client.getDeployment(deployment.id);
        const refreshed: CompanyDeployment = { ...deployment, url: live.url, status: live.readyState ?? live.state, updatedAt: now() };
        companies.recordDeployment(company.id, refreshed);
        return json(res, 200, { deployment: refreshed });
      } catch (error) {
        return json(res, 200, { deployment, warning: error instanceof Error ? error.message : "Vercel request failed" });
      }
    }
    m = path.match(COMPANY_DEPLOYMENTS);
    if (m && method === "GET") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      return json(res, 200, { deployments: company.deployments ?? [] });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const client = vercelClient();
      if (!client) return json(res, 503, { error: NOT_CONNECTED });
      const body = await readBody(req);
      if (!isObject(body) || (body.source !== "workspace" && body.source !== "repo")) {
        return json(res, 400, { error: "source must be workspace or repo" });
      }
      const projectName = typeof body.projectName === "string" && body.projectName.trim()
        ? body.projectName.trim()
        : toProjectName(company.name);
      let folder: string | null = null;
      let tempDir: string | null = null;
      try {
        if (body.source === "workspace") {
          if (!company.workspaceRoot) return json(res, 400, { error: "the company has no workspace folder yet" });
          folder = company.workspaceRoot;
        } else {
          if (typeof body.repo !== "string" || !isRepoName(body.repo)) return json(res, 400, { error: "repo must be owner/name" });
          tempDir = mkdtempSync(join(tmpdir(), "sanremes-deploy-"));
          await github.cloneRepo(body.repo, join(tempDir, "repo"));
          folder = join(tempDir, "repo");
        }
        const files = await collectDeployFiles(folder);
        if (files.length === 0) return json(res, 400, { error: "nothing to deploy: the folder has no deployable files" });
        const deployed = await client.createDeployment({ name: projectName, files, target: "preview" });
        const record: CompanyDeployment = {
          id: deployed.id,
          url: deployed.url,
          status: deployed.readyState ?? deployed.state,
          projectName,
          ...(deployed.projectId ? { projectId: deployed.projectId } : {}),
          source: body.source,
          ...(body.source === "repo" && typeof body.repo === "string" ? { repo: body.repo.trim() } : {}),
          createdAt: now(),
          updatedAt: now(),
        };
        const updated = companies.recordDeployment(company.id, record);
        if ("error" in updated) return json(res, 400, { error: updated.error });
        return json(res, 201, { deployment: record, company: updated });
      } catch (error) {
        return json(res, error instanceof VercelError && error.status ? error.status : 502, { error: error instanceof Error ? error.message : "deploy failed" });
      } finally {
        if (tempDir) rmSync(tempDir, { recursive: true, force: true });
      }
    }
    return PASS;
  };
}
