import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Packaged run: the installed SanRemes exe, no vite dev server.
// Run with: pnpm test:e2e:packaged
// The base config sets E2E_MODE to "dev" on import; this overrides it, and
// drops the dev-server port so the installed app picks its own server port.
process.env.E2E_MODE = "packaged";
delete process.env.SANREMES_PORT;
export default defineConfig({
  ...base,
  webServer: undefined,
  projects: [{ name: "packaged" }],
});
