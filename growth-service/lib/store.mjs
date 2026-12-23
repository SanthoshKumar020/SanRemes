// State store: Upstash Redis (REST) when configured, in-memory fallback for
// local dev/tests. Vercel functions are stateless and NOT always-on, so all
// durable state must live outside the function (Redis/KV/Postgres).
const mem = (globalThis.__growthMem ??= new Map());

function redisEnv() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redis(cmd) {
  const env = redisEnv();
  const res = await fetch(`${env.url}/${cmd.map(encodeURIComponent).join("/")}`, {
    headers: { Authorization: `Bearer ${env.token}` },
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  return (await res.json()).result;
}

export const store = {
  durable: () => Boolean(redisEnv()),
  async get(key) {
    if (redisEnv()) {
      const raw = await redis(["get", key]);
      return raw ? JSON.parse(raw) : null;
    }
    return mem.has(key) ? structuredClone(mem.get(key)) : null;
  },
  async set(key, value) {
    if (redisEnv()) await redis(["set", key, JSON.stringify(value)]);
    else mem.set(key, structuredClone(value));
    return value;
  },
  /** Append to a JSON list stored under key, capped. */
  async push(key, item, cap = 500) {
    const list = (await this.get(key)) ?? [];
    list.unshift(item);
    await this.set(key, list.slice(0, cap));
    return item;
  },
  async list(key) {
    return (await this.get(key)) ?? [];
  },
  _clear() { mem.clear(); },
};
