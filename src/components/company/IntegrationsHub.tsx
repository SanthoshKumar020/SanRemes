import { useCallback, useEffect, useState } from "react";
import type { CompanyRecord } from "../../../shared/company";
import type { ConnectLabel, IntegrationsHubState } from "../../../shared/integrations";
import {
  connectGitHub,
  connectVercel,
  deployCompany,
  disconnectVercel,
  getIntegrationsHub,
  listCompanyDeployments,
  listGitHubRepos,
  refreshCompanyDeployment,
} from "@/lib/integrations-client";

const LABEL_STYLE: Record<ConnectLabel, string> = {
  "one-click": "bg-success/10 text-success",
  token: "bg-accent/10 text-accent",
  manual: "bg-warning/10 text-warning",
  paid: "bg-danger/10 text-danger",
  impossible: "bg-ink/10 text-ink-secondary",
};

const LABEL_TEXT: Record<ConnectLabel, string> = {
  "one-click": "One-click OAuth",
  token: "Token paste",
  manual: "Manual setup",
  paid: "Paid-only",
  impossible: "Impossible",
};

/** The company's Integrations Hub: live Vercel + GitHub status, deploy from
 * the workspace or a repo to a real preview URL, and the 42-tool catalog with
 * the honest label on each tool. Nothing is shown as connected unless it is. */
export function IntegrationsHub({ company, onChanged }: { company: CompanyRecord; onChanged: (next: CompanyRecord) => void }) {
  const [hub, setHub] = useState<IntegrationsHubState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [vercelToken, setVercelToken] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [repo, setRepo] = useState("");
  const [repos, setRepos] = useState<string[] | null>(null);
  const [filter, setFilter] = useState<ConnectLabel | "all">("all");

  const load = useCallback(async () => {
    try {
      setHub(await getIntegrationsHub());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load integrations.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const connectVercelNow = async () => {
    if (!vercelToken.trim()) return;
    setBusy("vercel");
    setError("");
    try {
      await connectVercel(vercelToken.trim());
      setVercelToken("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect Vercel.");
    } finally {
      setBusy("");
    }
  };

  const connectGitHubNow = async () => {
    if (!githubToken.trim()) return;
    setBusy("github");
    setError("");
    try {
      await connectGitHub(githubToken.trim());
      setGithubToken("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect GitHub.");
    } finally {
      setBusy("");
    }
  };

  const deploy = async (source: "workspace" | "repo") => {
    if (source === "repo" && !repo.trim()) {
      setError("Pick a repo first.");
      return;
    }
    setBusy(`deploy-${source}`);
    setError("");
    try {
      const { deployment, company: updated } = await deployCompany(company.id, source === "repo" ? { source, repo: repo.trim() } : { source });
      onChanged({ ...updated, deployments: [deployment, ...(updated.deployments ?? []).filter((entry) => entry.id !== deployment.id)] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Deploy failed.");
    } finally {
      setBusy("");
    }
  };

  const refresh = async (deploymentId: string) => {
    setBusy(`refresh-${deploymentId}`);
    try {
      const updated = await refreshCompanyDeployment(company.id, deploymentId);
      const deployments = await listCompanyDeployments(company.id);
      onChanged({ ...company, deployments });
      void updated;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh the deployment.");
    } finally {
      setBusy("");
    }
  };

  const showRepos = async () => {
    setBusy("repos");
    try {
      setRepos((await listGitHubRepos()).map((entry) => entry.nameWithOwner));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not list repos.");
    } finally {
      setBusy("");
    }
  };

  const deployments = company.deployments ?? [];
  const tools = (hub?.catalog ?? []).filter((entry) => filter === "all" || entry.label === filter);
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-lg bg-warning/10 px-2.5 py-2 text-[12px] leading-4 text-warning">
        Vercel Hobby is non-commercial only: a site that takes payments, runs ads, or earns money needs Pro ($20/month).
      </p>
      {error && <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
          <h4 className="text-[13px] font-medium text-ink">Vercel</h4>
          {hub?.vercel.connected ? (
            <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
              Connected{hub.vercel.user ? ` as ${hub.vercel.user.username}` : ""}. <button type="button" className="text-danger hover:underline disabled:opacity-50" disabled={busy === "vercel"} onClick={() => void (async () => { setBusy("vercel"); try { await disconnectVercel(); await load(); } finally { setBusy(""); } })()}>Disconnect</button>
            </p>
          ) : (
            <>
              <p className="mt-1 text-[12px] leading-4 text-ink-secondary">Not connected. Paste a token from vercel.com/account/tokens — it is sealed in the app, never shown again.</p>
              <div className="mt-2 flex gap-2">
                <input type="password" value={vercelToken} onChange={(event) => setVercelToken(event.target.value)} placeholder="Vercel token" autoComplete="off"
                  className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                <button type="button" className="ui-button ui-button-sm shrink-0" disabled={!vercelToken.trim() || busy === "vercel"} onClick={() => void connectVercelNow()}>Connect</button>
              </div>
            </>
          )}
        </div>
        <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
          <h4 className="text-[13px] font-medium text-ink">GitHub</h4>
          {hub?.github.signedIn ? (
            <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
              Signed in as {hub.github.account}. <button type="button" className="text-accent hover:underline disabled:opacity-50" disabled={busy === "repos"} onClick={() => void showRepos()}>List repos</button>
            </p>
          ) : (
            <p className="mt-1 text-[12px] leading-4 text-ink-secondary">Not signed in: run `gh auth login`, or paste a fine-grained PAT below.</p>
          )}
          <div className="mt-2 flex gap-2">
            <input type="password" value={githubToken} onChange={(event) => setGithubToken(event.target.value)} placeholder="Fine-grained PAT (optional)" autoComplete="off"
              className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
            <button type="button" className="ui-button ui-button-sm shrink-0" disabled={!githubToken.trim() || busy === "github"} onClick={() => void connectGitHubNow()}>Connect</button>
          </div>
          {repos && (
            <ul className="mt-2 flex flex-col gap-1">
              {repos.map((name) => (
                <li key={name} className="flex items-center gap-2 text-[12px] leading-4">
                  <span className="min-w-0 flex-1 truncate font-mono text-ink-secondary">{name}</span>
                  <button type="button" className="shrink-0 text-accent hover:underline" onClick={() => setRepo(name)}>Deploy this</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Ship it</h4>
        {deployments.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {deployments.map((deployment) => (
              <li key={deployment.id} className="flex items-center gap-2 text-[12px] leading-4">
                <a href={deployment.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-accent hover:underline">{deployment.url}</a>
                <span className="shrink-0 text-ink-secondary">{deployment.status}</span>
                <button type="button" className="shrink-0 text-accent hover:underline disabled:opacity-50" disabled={busy === `refresh-${deployment.id}`} onClick={() => void refresh(deployment.id)}>Refresh</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="ui-button ui-button-sm" disabled={!company.workspaceRoot || busy === "deploy-workspace" || !hub?.vercel.connected} onClick={() => void deploy("workspace")}>
            {company.workspaceRoot ? "Deploy workspace to Vercel" : "No workspace folder yet"}
          </button>
          <input value={repo} onChange={(event) => setRepo(event.target.value)} placeholder="owner/repo" autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 font-mono text-[12px] text-ink" />
          <button type="button" className="ui-button ui-button-sm" disabled={!repo.trim() || busy === "deploy-repo" || !hub?.vercel.connected} onClick={() => void deploy("repo")}>Deploy repo</button>
        </div>
        {!hub?.vercel.connected && <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">Connect Vercel above to deploy — every deploy is a real Vercel API call with a real preview URL.</p>}
      </div>
      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Composio</h4>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
          {hub?.composio.keyConfigured ? "Key configured." : "Key not set — add it in Settings → AI & models → Other services."} Polling triggers work while SanRemes is running; push triggers need a broker, which is not built yet.
        </p>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">Local MCP servers on by default: {hub?.mcp.local.map((server) => server.name).join(", ") ?? "—"}. Remote servers stay manual adds in Plugins → MCP servers.</p>
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <h4 className="me-1 text-[13px] font-medium text-ink">All tools ({hub?.catalog.length ?? 0})</h4>
          {(["all", "one-click", "token", "manual", "paid", "impossible"] as const).map((label) => (
            <button key={label} type="button" onClick={() => setFilter(label)}
              className={`rounded-full px-2 py-0.5 text-[11px] leading-4 ${filter === label ? "bg-accent text-white" : "bg-ink/[0.05] text-ink-secondary"}`}>
              {label === "all" ? "All" : LABEL_TEXT[label]}{label !== "all" && hub ? ` (${hub.counts[label]})` : ""}
            </button>
          ))}
        </div>
        <ul className="mt-2 flex flex-col gap-1.5">
          {tools.map((entry) => (
            <li key={entry.id} className="rounded-lg border border-hairline px-2.5 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{entry.name}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-4 ${LABEL_STYLE[entry.label]}`}>{LABEL_TEXT[entry.label]}</span>
              </div>
              <p className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{entry.connect} · {entry.cost}</p>
              <p className="text-[12px] leading-4 text-ink-tertiary">{entry.note}</p>
              <p className="text-[12px] leading-4 text-ink-tertiary">In SanRemes: {entry.sanremes}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
