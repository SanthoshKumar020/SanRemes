import { expect, test, type Page } from "@playwright/test";
import { dismissFirstRunDialogs, launchSanRemes, type LaunchedApp } from "./helpers/launch";

// Prompt-send end to end: create a bot, type into its chat, send, and assert
// the user message and a bot reply both render. The reply comes from the
// fixture instance the config registers (playwright.config.ts): the repo's
// fake ACP CLI, so no real model, account or network is involved.
const SERVER_URL = `http://127.0.0.1:${process.env.SANREMES_PORT ?? "18799"}`;
const PROMPT_TEXT = "Hello from the prompt-send test";
const FAKE_REPLY = "hello from fake acp";
const FIXTURE_MODEL = "fixture/prompt";

let launched: LaunchedApp;
let page: Page;

test.beforeEach(async () => {
  launched = await launchSanRemes();
  page = launched.window;
  await expect(page.getByRole("button", { name: "Start a company" })).toBeVisible({ timeout: 90_000 });
  await dismissFirstRunDialogs(page);
  await dismissWelcomeOverlay(page);
});

test.afterEach(async () => {
  await launched?.close();
});

// The SanRemes welcome overlay (customize-your-helper) sits over the whole
// window until dismissed; it comes back on a relaunch once a bot has
// answered, which is exactly the state a retry lands in.
async function dismissWelcomeOverlay(window: Page): Promise<void> {
  const later = window.locator("[data-sanremes-welcome-later]");
  await later.waitFor({ state: "visible", timeout: 5_000 }).catch(() => {});
  if (await later.isVisible()) {
    await later.click();
    await expect(window.locator("[data-sanremes-welcome]")).toHaveCount(0);
  }
}

// The harness server API, as the server e2e tests call it: JSON with an
// origin header, so the dev server treats this machine's requests as the owner.
async function api(method: string, path: string, body?: unknown): Promise<any> {
  const response = await fetch(`${SERVER_URL}${path}`, {
    method,
    headers: { "content-type": "application/json", origin: SERVER_URL },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
  });
  const value = await response.json().catch(() => ({}));
  expect(response.status, `${method} ${path}: ${JSON.stringify(value)}`).toBe(200);
  return value;
}

function composer(botName: string) {
  return page.getByRole("textbox", { name: `Message ${botName}` });
}

async function createBot(botName: string) {
  await page.getByRole("button", { name: "New or share" }).click();
  await page.getByRole("menuitem", { name: "New bot" }).click();
  const dialog = page.getByRole("dialog", { name: "New bot" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(botName);
  await expect(dialog.getByRole("button", { name: "Create bot" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Create bot" }).click();
  // Creating a bot opens its chat; if the Computer panel opened instead, open
  // the chat from the new bot's sidebar row.
  if (!(await composer(botName).isVisible({ timeout: 5_000 }).catch(() => false))) {
    await page.locator("[data-sidebar-bot-row]", { hasText: botName }).click();
  }
  await expect(composer(botName)).toBeVisible({ timeout: 60_000 });
}

test("sends a prompt and shows the reply", async () => {
  // The bot name is unique per attempt: a retry shares the fixture data, so
  // a fixed name would leave two identical sidebar rows behind.
  const botName = `E2E prompt ${Date.now()}`;

  // The fixture model must be offered before the bot can use it.
  const refreshed = await api("POST", "/api/instances/myAgent/refresh-models", {});
  const fixture = refreshed.instances.find((entry: any) => entry.instanceId === "myAgent");
  expect(fixture.models.options.map((option: any) => option.id)).toContain(FIXTURE_MODEL);

  await createBot(botName);
  const bots = (await api("GET", "/api/bots")).bots as any[];
  const bot = bots.find((entry) => entry.name === botName);
  expect(bot, "created bot listed by the API").toBeDefined();
  const threadId = bot.threadId as string;
  expect(typeof threadId, "created bot has an open thread").toBe("string");
  await api("PATCH", `/api/bots/${bot.id}/tasks/${threadId}`, {
    modelSelection: { instanceId: "myAgent", model: FIXTURE_MODEL },
  });

  await composer(botName).fill(PROMPT_TEXT);
  await page.getByRole("button", { name: "Send message" }).click();

  // Scoped to the conversation: the same words also show as the bot's
  // sidebar preview, which would trip strict mode on a page-wide lookup.
  const conversation = page.getByRole("log", { name: `Conversation with ${botName}` });
  await expect(conversation.getByText(PROMPT_TEXT)).toBeVisible({ timeout: 60_000 });
  await expect(conversation.getByText(FAKE_REPLY)).toBeVisible({ timeout: 60_000 });
});
