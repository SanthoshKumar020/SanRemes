import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CLOUD_ORIGIN, STAGING_CLOUD_ORIGIN, checkoutDestination, cloudOrigin, cloudTarget, createCloudAccountClient } from "./cloud-account.mjs";

const accessToken = `omc_${"S".repeat(43)}`;

test("SANREMES_CLOUD_STAGING=1, and only that, points the app at the fixed staging Admin with its own token file", () => {
  assert.deepEqual(cloudTarget({}), { origin: CLOUD_ORIGIN, staging: false, file: "cloud-account.bin", saved: "cloud-accounts.bin", places: "account-places.json", environments: "environments.json", sync: "cloud-sync", look: "cloud-home-look.json" });
  assert.deepEqual(cloudTarget({ SANREMES_CLOUD_STAGING: "1" }), { origin: "https://sanremes-cloud-staging.fly.dev", staging: true, file: "cloud-account-staging.bin", saved: "cloud-accounts-staging.bin", places: "account-places-staging.json",
    environments: "environments-staging.json", sync: "cloud-sync-staging", look: "cloud-home-look-staging.json" });
  const production = Object.values(cloudTarget({})), staging = Object.values(cloudTarget({ SANREMES_CLOUD_STAGING: "1" }));
  assert.ok(staging.filter(value => typeof value === "string").every(name => !production.includes(name)), "no file or address shared with production");
  assert.equal(STAGING_CLOUD_ORIGIN, "https://sanremes-cloud-staging.fly.dev");
  for (const value of ["0", "true", "yes", " 1", "1 ", "01", "2", "", "https://evil.example.test", "https://sanremes-cloud-staging.fly.dev"]) {
    assert.deepEqual(cloudTarget({ SANREMES_CLOUD_STAGING: value }), cloudTarget({}), JSON.stringify(value));
  }
  assert.deepEqual(cloudTarget({ SANREMES_CLOUD_ORIGIN: "https://evil.example.test", SANREMES_CLOUD_STAGING_URL: "https://evil.example.test" }), cloudTarget({}), "no address is ever read from the environment");
  assert.deepEqual(cloudTarget(undefined).origin, process.env.SANREMES_CLOUD_STAGING === "1" ? STAGING_CLOUD_ORIGIN : CLOUD_ORIGIN);
});

test("the staging address is the one exact https origin; staging checkouts are only Dodo's test page", () => {
  assert.equal(cloudOrigin(STAGING_CLOUD_ORIGIN), STAGING_CLOUD_ORIGIN);
  for (const value of ["http://sanremes-cloud-staging.fly.dev", `${STAGING_CLOUD_ORIGIN}/`, `${STAGING_CLOUD_ORIGIN}:8443`, "https://sanremes-cloud-staging.fly.dev.evil.test", "https://evil.fly.dev"]) {
    assert.throws(() => cloudOrigin(value), /Invalid SanRemes Cloud address/, value);
  }
  const test = "https://test.checkout.dodopayments.com/session/cks_1", live = "https://checkout.dodopayments.com/session/cks_1";
  assert.equal(checkoutDestination(test, { staging: true }), test);
  assert.equal(checkoutDestination(live, { staging: true }), null, "staging never opens a live checkout");
  assert.equal(checkoutDestination(test), null, "production never opens a test checkout");
  assert.equal(checkoutDestination(live), live);
  assert.equal(checkoutDestination(`${test}#x`, { staging: true }), null);
});

test("a staging client talks only to the staging Admin, says it is staging, and opens only test checkouts", async () => {
  const requests = [], browsers = [], states = [];
  let checkoutUrl = "https://test.checkout.dodopayments.com/session/cks_staging", saved = null;
  const identity = { cloudContractVersion: 1, expiresAt: Date.now() + 86400_000, device: { id: "staging-device" }, account: { id: "staging-account", email: "tester@example.test" } };
  const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetch = async (url, init) => {
    requests.push(url);
    const path = new URL(url).pathname;
    if (path === "/api/cloud/app/sign-in/start") return answer(200, { cloudContractVersion: 1, attempt: "b".repeat(43), expiresIn: 600, resendAfter: 30 });
    if (path === "/api/cloud/app/sign-in/verify") return answer(200, { ...identity, accessToken });
    if (path === "/api/cloud/desktop/session" && init.headers.authorization === `Bearer ${accessToken}`) return answer(200, { ...identity, entitlement: { plan: "free", status: "inactive", expiresAt: null, version: 0 } });
    if (path === "/api/cloud/desktop/checkout") return answer(200, { cloudContractVersion: 1, url: checkoutUrl });
    return answer(404, { error: "not_found" });
  };
  const client = createCloudAccountClient({ origin: cloudTarget({ SANREMES_CLOUD_STAGING: "1" }).origin, fetch, deviceName: "Staging VM", platform: "linux", appVersion: "0.1.113",
    store: { read: async () => saved, write: async value => { saved = value; } }, openBrowser: async url => { browsers.push(url); }, onState: state => states.push(state),
    setTimer: () => 1, clearTimer: () => {} });
  try {
    assert.equal((await client.start()).staging, true, "the page can tell it is staging from the first state");
    assert.equal((await client.emailStart("tester@example.test")).outcome, "sent");
    const signedIn = await client.emailVerify("12345678");
    assert.equal(signedIn.outcome, "signed-in"); assert.equal(signedIn.state.staging, true);
    assert.equal(saved.origin, STAGING_CLOUD_ORIGIN, "the stored sign-in names the staging Admin, so production never takes it");
    assert.equal((await client.checkout("pro", "app_menu")).outcome, "opened");
    assert.deepEqual(browsers, ["https://test.checkout.dodopayments.com/session/cks_staging"]);
    checkoutUrl = "https://checkout.dodopayments.com/session/cks_live";
    assert.equal((await client.checkout("pro", "app_menu")).outcome, "failed");
    assert.equal(browsers.length, 1);
    assert.ok(requests.every(url => url.startsWith(`${STAGING_CLOUD_ORIGIN}/`)), "every request went to staging");
    assert.ok(states.every(state => state.staging === true));
  } finally { client.close(); }
  const production = createCloudAccountClient({ fetch, deviceName: "Mac", platform: "darwin", store: { read: async () => null, write: async () => {} }, openBrowser: async () => {}, setTimer: () => 1, clearTimer: () => {} });
  try { assert.equal("staging" in (await production.start()), false, "production states never carry the marker"); } finally { production.close(); }
});

test("with no Cloud configured, the client never reaches for an address: no site, no sign-in, no offer, no dashboard", async () => {
  assert.equal(cloudTarget({}).origin, "", "production ships with no Cloud address until a real Admin exists");
  const requests = [], browsers = [];
  const client = createCloudAccountClient({ fetch: async url => { requests.push(url); throw new Error("must not fetch"); },
    deviceName: "Mac", platform: "darwin", appVersion: "0.1.fixture",
    store: { read: async () => null, write: async () => {} }, openBrowser: async url => { browsers.push(url); },
    warn: () => {}, setTimer: () => 1, clearTimer: () => {} });
  try {
    const started = await client.start();
    assert.equal(started.status, "signed-out");
    assert.equal("site" in started, false, "the page hides its Cloud links without a site");
    assert.equal((await client.begin()).status, "signed-out");
    assert.equal(await client.offer(), null);
    assert.equal((await client.openDashboard()).status, "signed-out");
    assert.equal((await client.emailStart("person@example.test")).outcome, "failed");
    assert.deepEqual(requests, [], "no request is attempted to any address");
    assert.deepEqual(browsers, [], "no browser page is opened");
  } finally { client.close(); }
  const configured = createCloudAccountClient({ origin: "http://127.0.0.1:9", fixture: true, fetch: async () => { throw new Error("offline"); },
    deviceName: "Mac", platform: "darwin", appVersion: "0.1.fixture",
    store: { read: async () => null, write: async () => {} }, openBrowser: async () => {}, warn: () => {}, setTimer: () => 1, clearTimer: () => {} });
  try { assert.equal((await configured.start()).site, "http://127.0.0.1:9", "a configured Admin names its site in the state"); }
  finally { configured.close(); }
});

test("main keeps each Admin's sign-in, saved servers, Files state and Cloud name in their own files, and gives the client the chosen Admin", () => {
  const main = readFileSync(new URL("./main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(main, /function environmentsFile\(\) \{\n  return path\.join\(app\.getPath\("userData"\), cloudTarget\(process\.env\)\.environments\);/);
  assert.match(main, /stateDir: cloudTarget\(process\.env\)\.sync,/);
  assert.match(main, /lookFile\(\(\) => path\.join\(app\.getPath\("userData"\), cloudTarget\(process\.env\)\.look\), fs\)/);
  for (const name of ['"environments.json"', '"cloud-home-look.json"']) assert.equal(main.includes(name), false, `no fixed ${name}`);
  const ensure = main.slice(main.indexOf("function ensureCloudAccount() {"), main.indexOf("\n}\n", main.indexOf("function ensureCloudAccount() {")));
  assert.match(ensure, /store: cloudAccountStore\(\),/);
  assert.match(main, /const cloudAccountStore = \(\) => \(activeSignIn \?\?= createCloudAccountStore\(\{ file: path\.join\(app\.getPath\("userData"\), cloudTarget\(process\.env\)\.file\)/);
  assert.match(main, /createCloudAccountStore\(\{ file: path\.join\(app\.getPath\("userData"\), cloudTarget\(process\.env\)\.saved\)/);
  assert.match(ensure, /origin: cloudTarget\(process\.env\)\.origin,/);
  assert.equal(main.includes('"cloud-account.bin"'), false, "no second, fixed token file");
});
