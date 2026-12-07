import type { InstanceInfo } from "@/state/store";

/** A server added from Settings → AI & models → Other services → Other; matches the server's ADDED_ENDPOINT_PREFIX. */
export function isAddedServer(instance: InstanceInfo): boolean {
  return instance.driverKind === "openai-compat" && instance.instanceId.startsWith("openai-compat-");
}

/** A server on this machine or a home or office network: the only kind a thinking-token cap reaches. */
export function isLocalServerUrl(url: string | undefined): boolean {
  if (!url) return false;
  let host: string;
  try { host = new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase(); } catch { return false; }
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local")
    || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

export function addedServers(instances: readonly InstanceInfo[]): Array<InstanceInfo & {
  url?: string; managedModels?: string[];
  /** Its saved key is Ollama's placeholder, which the server keeps on any address. */
  placeholderKey?: boolean;
}> {
  return instances.filter(isAddedServer);
}
