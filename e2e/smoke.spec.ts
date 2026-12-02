import { expect, test, type Page } from "@playwright/test";
import { dismissFirstRunDialogs, launchSanRemes, type LaunchedApp } from "./helpers/launch";

// First end-to-end suite: the real app, a throwaway profile, no accounts, no
// network beyond the app's own local servers. Each test launches a fresh app.
let launched: LaunchedApp;
let page: Page;

test.beforeEach(async () => {
  launched = await launchSanRemes();
  page = launched.window;
  // First launch on a slow machine takes a while to hydrate; the retry budget
  // below is for the launch itself, not for the assertions in the tests.
  await expect(page.getByRole("button", { name: "Start a company" })).toBeVisible({ timeout: 90_000 });
  await dismissFirstRunDialogs(page);
});

test.afterEach(async () => {
  await launched?.close();
});

function rail() {
  return page.getByRole("navigation", { name: "Main navigation" });
}

function sidebarBotCount() {
  return page
    .getByRole("complementary", { name: "Bots and navigation" })
    .getByRole("button", { name: /Hi, I'm/ })
    .count();
}

// The "+" menu's New bot opens the New Bot dialog (pre-filled from the New
// bot defaults); nothing is created until "Create bot" is clicked.
async function createBot() {
  const before = await sidebarBotCount();
  await page.getByRole("button", { name: "New or share" }).click();
  await page.getByRole("menuitem", { name: "New bot" }).click();
  const dialog = page.getByRole("dialog", { name: "New bot" });
  await expect(dialog).toBeVisible();
  // The name comes pre-filled from the New bot defaults, so Create is
  // enabled from the start; fill a distinct name for this run.
  await dialog.getByLabel("Name").fill("E2E bot");
  await expect(dialog.getByRole("button", { name: "Create bot" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Create bot" }).click();
  await expect.poll(async () => sidebarBotCount(), { timeout: 60_000 }).toBe(before + 1);
}

test("launches to Home with no welcome overlay", async () => {
  await expect(page.locator("[data-welcome]")).toHaveCount(0);
  await expect(page.locator('[data-home-section="flagship"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Start a company" })).toBeVisible();
});

test("Start a company opens the company wizard", async () => {
  await page.getByRole("button", { name: "Start a company" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Start a company" })).toBeVisible();
});

test("Find a bot opens the Templates gallery", async () => {
  await page.getByRole("button", { name: "Find a bot" }).click();
  await expect(page.getByRole("heading", { name: "Templates" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ready-made bots" })).toBeVisible();
});

test("Computer panel opens after creating a bot", async () => {
  await createBot();
  // Creating a bot can open the panel on its own; only click the rail if it did not.
  const tabs = page.getByTestId("computer-tabs");
  if (!(await tabs.isVisible())) {
    await rail().getByRole("button", { name: "Computer" }).click();
  }
  await expect(tabs).toBeVisible();
});

test("Team Meeting opens from a group chat", async () => {
  await createBot();
  await page.getByRole("button", { name: "New or share" }).click();
  await page.getByRole("menuitem", { name: "New group chat" }).click();
  await page.getByLabel("Group chat name").fill("E2E room");
  await page.locator("div.fixed.inset-0").getByRole("checkbox").first().click();
  await page.getByRole("button", { name: "Create group chat · 1 bot" }).click();
  // A new room opens on its setup screen; the header meeting button appears
  // once setup is done. In Default mode the room header is the simple one,
  // and it now carries the Team meeting button directly.
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("button", { name: "Team meeting" }).click();
  await expect(page.getByTestId("team-meeting")).toBeVisible();
});

test("Settings → AI & models → Connector Hub", async () => {
  await rail().getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  // Connector Hub is a Power section, found from Default by search: choosing
  // the hit opens it in place, marked, without turning Power mode on.
  await settings.getByLabel("Search settings").fill("connector hub");
  await settings.locator('[data-settings-hit="connector-hub"]').click();
  await expect(settings.getByRole("heading", { name: "Connector Hub (268 apps)" })).toBeVisible({ timeout: 30_000 });
});

test("rail navigation switches views", async () => {
  await rail().getByRole("button", { name: "Team" }).click();
  await expect(rail().getByRole("button", { name: "Team" })).toHaveAttribute("aria-current", "page");
  await rail().getByRole("button", { name: "Chats" }).click();
  await expect(rail().getByRole("button", { name: "Chats" })).toHaveAttribute("aria-current", "page");
  await rail().getByRole("button", { name: "Home" }).click();
  await expect(rail().getByRole("button", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Start a company" })).toBeVisible();
});
