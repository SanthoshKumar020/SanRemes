import { _electron as electron, expect, type ElectronApplication, type Page } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export interface LaunchedApp {
  app: ElectronApplication;
  window: Page;
  userDataDir: string;
  close: () => Promise<void>;
}

// The NSIS installer is per-user (electron-builder.yml: oneClick, perMachine false),
// so the exe lives under %LOCALAPPDATA%\Programs. SANREMES_EXE overrides it.
function packagedExePath(): string {
  if (process.env.SANREMES_EXE) return process.env.SANREMES_EXE;
  if (process.platform !== "win32") {
    throw new Error("Packaged run needs Windows, or SANREMES_EXE pointing at an installed SanRemes.exe.");
  }
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) {
    throw new Error("LOCALAPPDATA is not set; set SANREMES_EXE to the installed SanRemes.exe.");
  }
  return path.join(localAppData, "Programs", "SanRemes", "SanRemes.exe");
}

// The first window is the startup splash (a data: URL saying "Opening your
// workspace…", electron/startup-screen.mjs); it is destroyed once the main
// window replaces it, so firstWindow() hands back a page that closes. Wait for
// the window that loads the renderer instead.
async function mainWindow(app: ElectronApplication): Promise<Page> {
  const started = Date.now();
  for (;;) {
    const win = app.windows().find((candidate) => !candidate.url().startsWith("data:"));
    if (win) return win;
    if (Date.now() - started > 60_000) {
      throw new Error(`Main window did not appear within 60s; open windows: ${app.windows().map((candidate) => candidate.url()).join(", ")}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

// A fresh profile shows a one-time "Move from Grok Bot" import dialog over Home;
// its scrim blocks every click until dismissed. Call after Home has rendered.
export async function dismissFirstRunDialogs(window: Page): Promise<void> {
  const dialog = window.getByRole("dialog", { name: "Move from Grok Bot" });
  await dialog.waitFor({ state: "visible", timeout: 5_000 }).catch(() => {});
  if (await dialog.isVisible()) {
    await dialog.getByRole("button", { name: "Not now" }).click();
    await expect(dialog).toHaveCount(0);
  }
}

// Launches the real app. The app's data lives in the throwaway folder the
// config made at load (playwright.config.ts), shared by the dev server and
// every launch; Electron's own files get a fresh folder per launch. The guard
// below is the backstop: without that folder the server would fall back to
// the person's real data, so refuse instead of launching.
export async function launchSanRemes(): Promise<LaunchedApp> {
  const mode = process.env.E2E_MODE ?? "dev";
  const dataDir = process.env.SANREMES_DATA_DIR;
  if (!dataDir || dataDir === path.join(os.homedir(), ".sanremes")) {
    throw new Error("Refusing to launch: SANREMES_DATA_DIR is not a throwaway folder. Run through pnpm test:e2e, which sets it in playwright.config.ts.");
  }
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), "sanremes-e2e-user-"));
  const env = { ...process.env, SANREMES_DATA_DIR: dataDir };
  // E2E_ELECTRON_ARGS is an escape hatch for flags the suite does not own, e.g.
  // --no-sandbox when Electron runs as root under Xvfb on Linux.
  const extraArgs = process.env.E2E_ELECTRON_ARGS?.split(" ").filter(Boolean) ?? [];
  const app =
    mode === "packaged"
      ? await electron.launch({ executablePath: packagedExePath(), args: [`--user-data-dir=${userDataDir}`, ...extraArgs], env })
      : await electron.launch({ args: [`--user-data-dir=${userDataDir}`, ...extraArgs, "."], env });
  const window = await mainWindow(app);
  // The primary rail hides below 768px; give the window room.
  await window.setViewportSize({ width: 1440, height: 900 });
  return {
    app,
    window,
    userDataDir,
    close: async () => {
      await app.close().catch(() => {});
      await rm(userDataDir, { recursive: true, force: true });
    },
  };
}
