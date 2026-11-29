// Assert the first-run workflow against a handle from `control-sanremes ui launch`.
// The handle gate refuses live-app URLs and stopped fixtures. All profile,
// bot and onboarding writes below stay inside that launch's disposable home.
//
// Launch the fixture with a routed table reply for the sample, or the first job
// cannot honestly count as Done: a reply with no tidy table is not a result.
//   printf '%s' '{"messy-sales.csv": "Here is your tidy table:\n\n| order_id | amount |\n| --- | --- |\n| 1 | 10 |\n"}' > /tmp/first-win-routes.json
//   FAKE_CLAUDE_TEXT_ROUTES=/tmp/first-win-routes.json node --experimental-strip-types scripts/control-sanremes.ts ui launch
// The last section then breaks only the sample fetch and asserts nothing is
// sent and Home asks for the file instead.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { runControlOmb } from "./control-sanremes.ts";
import { TOUR_STEPS } from "../src/lib/guided-tour.ts";

const handle = process.argv[2];
if (!handle) throw new Error("Usage: node --experimental-strip-types scripts/verify-onboarding-ui.ts /path/to/fixture/ui.json");
const ui = (verb: string, ...args: string[]) => runControlOmb(["ui", verb, "--ui", handle, ...args]) as Promise<Record<string, any>>;
const evaluate = async (js: string) => (await ui("eval", "--js", js)).result;
const click = async (name: string) => {
  // Let the 320ms spotlight transition land before sending a real pointer
  // click; the browser CLI does not wait for moving controls to stabilize.
  await delay(400);
  return ui("click", "--name", name);
};
const type = (name: string, text: string) => ui("type", "--name", name, "--text", text);
const snapshot = async () => (await ui("snapshot")).snapshot as string;
const config = () => evaluate("fetch('/api/config').then(r => r.json())");
const poll = async (read: () => Promise<unknown>, expected: unknown, label: string) => {
  const end = Date.now() + 15_000;
  let result;
  do {
    result = await read();
    if (JSON.stringify(result) === JSON.stringify(expected)) return;
    await delay(100);
  } while (Date.now() < end);
  assert.deepEqual(result, expected, label);
};
const textVisible = (text: string) => poll(async () => (await snapshot()).includes(text), true, text);
const evidence = resolve(".sanremes-scratch/verify-evidence/onboarding");
mkdirSync(evidence, { recursive: true });
const screenshot = (name: string) => ui("screenshot", "--out", resolve(evidence, `${name}.png`));
const openSettings = async () => {
  await click("Onboarding fixture");
  await click("Settings");
  // Simple Settings keeps the replays with the version, on Updates; it reopens on the page it was left on.
  await delay(400);
  if (!(await snapshot()).includes("Replay welcome tour")) await click("Updates");
  await textVisible("Replay welcome tour");
};
const holdConfigWrite = () => evaluate(`(() => {
  const original = window.fetch.bind(window);
  window.heldWrites = 0;
  window.fetch = (input, init) => {
    if (String(input) === '/api/config' && init?.method === 'PUT') {
      window.heldWrites++;
      window.fetch = original;
      return new Promise(resolve => { window.releaseWrite = () => resolve(original(input, init)); });
    }
    return original(input, init);
  };
  return true;
})()`);

// The standard fixture suppresses onboarding. This opt-in entry skips that
// suppression; only this fixture browser's localStorage is cleared. The name
// is the one the person already gave (the welcome no longer asks for it).
await evaluate("fetch('/api/config', {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({profile:{name:'Onboarding fixture'}})}).then(r => r.ok)");
// The standard fixture has SanRemes met already (no first-launch card); a new install's has met nobody yet.
await evaluate("fetch('/api/bots').then(r => r.json()).then(data => Promise.all(data.bots.filter(bot => bot.defaultBot).map(bot => fetch('/api/bots/' + bot.id, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({welcomed:false})}).then(r => r.ok)))).then(oks => oks.length > 0 && oks.every(Boolean))");
// A new install opens in Default; this page's own writes after the clear would otherwise read as an earlier run.
await evaluate("localStorage.clear(); sessionStorage.clear(); localStorage.setItem('sanremes-power-mode', '0'); setTimeout(() => { location.search = '?onboarding=1'; }, 0); true");
await textVisible("Meet SanRemes");
await evaluate("document.documentElement.dataset.reducedMotion = 'true'; true");
await screenshot("welcome");
// Three screens, no form: the first asks nothing and shows no steps, Back or Skip.
assert.equal(await evaluate("document.querySelectorAll('[data-welcome] input').length"), 0, "no field on the first screen");
for (const gone of ["Step 1", "Back", "Skip", "Your name"]) assert.equal((await snapshot()).includes(gone), false, gone);
await click("Next");
await textVisible("Introducing your Chief of Staff");
// A reload on the second screen comes back to it.
await evaluate("setTimeout(() => location.reload(), 0); true");
await textVisible("Introducing your Chief of Staff");
await screenshot("chief");
console.log("PASS the first run is three screens, and a reload keeps the second");

// The completion write failing never keeps the person out of the chat.
await evaluate(`(() => {
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (String(input) === '/api/config' && init?.method === 'PUT') {
      window.fetch = original;
      return Promise.resolve(new Response(JSON.stringify({error:'Fixture save rejected'}), {status:503}));
    }
    return original(input, init);
  };
  return true;
})()`);
await click("Create Chief of Staff");
// The third screen is a first job: the messy-file job first, with its sample really the file.
await textVisible("Start with a win");
await textVisible("Clean up a messy CSV");
assert.equal(await evaluate("fetch('/samples/messy-sales.csv').then(r => r.headers.get('content-type'))"), "text/csv", "the sample is served as CSV");
assert.equal(await evaluate("fetch('/samples/messy-sales.csv').then(r => r.text()).then(t => t.startsWith('order_id,'))"), true, "the sample is the file");
assert.equal(await evaluate("fetch('/samples/no-such.csv').then(r => r.headers.get('content-type'))"), "text/html", "a missing sample still falls back to the app page");
await screenshot("first-win");
console.log("PASS the first run has a third screen, a first job, and its sample served as CSV");
await click("I'll explore on my own");
await poll(() => evaluate("document.querySelectorAll('[data-welcome]').length"), 0, "Create lands in the chat");
// The welcome lands in the chat with the Chief (the server's first bot): its first messages, no AI asked.
const first = await evaluate("fetch('/api/bots').then(r => r.json()).then(data => data.bots.find(bot => bot.chiefOfStaff && !bot.hidden))");
assert.ok(first?.name, "the Chief");
assert.equal(first.welcomed, true, "SanRemes is introduced, so its old first-launch card never comes");
const composer = `Message ${first.name}`;
await textVisible(composer);
await textVisible(`Hey! I'm ${first.name}. I'm new here.`);
await textVisible("I looked around");
const followups = await evaluate(`fetch('/api/threads/${first.threadId}/messages?limit=20').then(r => r.json()).then(data => data.messages.filter(message => message.helperFollowup).length)`);
assert.equal(followups, 1, "its follow-up is written once, as a message the model reads");
assert.equal((await config()).profile.email, "", "the welcome saves no email");
console.log("PASS Create lands in the Chief's chat with its first messages, though the save failed");

const starter = await evaluate("fetch('/api/bots').then(r => r.json()).then(data => data.bots.find(bot => bot.name === 'Pepper'))");
assert.ok(starter?.modelSelection?.instanceId && starter.modelSelection.model, "starter has a model without opening the picker");
const engines = await evaluate("fetch('/api/instances').then(r => r.json()).then(data => data.instances)");
const selected = engines.find((engine: any) => engine.instanceId === starter.modelSelection.instanceId);
assert.equal(selected?.snapshot.state, "available", "starter uses an available provider");
assert.notEqual(selected?.snapshot.authenticated, false, "starter uses a connected account");
assert.equal(starter.modelSelection.model, selected.models.default);
// The failed save left the server's record empty: a browser without this one's local mark shows the welcome again,
// and this time it is saved.
// SanRemes has met the person by now, so the Chief step is not shown again: Next shows the first job screen,
// and skipping it lands in the Chief's chat.
await evaluate("localStorage.removeItem('sanremes-email-gate'); setTimeout(() => location.reload(), 0); true");
await textVisible("Meet SanRemes");
await click("Next");
await textVisible("Start with a win");
await click("I'll explore on my own");
await poll(() => evaluate("document.querySelectorAll('[data-welcome]').length"), 0, "Next lands in the chat");
await textVisible(composer);
await poll(async () => Boolean((await config()).onboarding.completedAt), true, "welcome completion saved");
assert.ok((await config()).onboarding.hintsSeen.includes("met-chief-v1"), "the first chat is marked to stay quiet");
await delay(1500);
assert.equal(await evaluate("document.querySelectorAll('[data-welcome], [data-tour-card]').length"), 0, "no app tour after the welcome");
await evaluate("setTimeout(() => location.reload(), 0); true");
await textVisible(composer);
await delay(1500);
assert.equal(await evaluate("document.querySelectorAll('[data-welcome], [data-tour-card]').length"), 0, "no app tour after a reload");
assert.equal((await config()).onboarding.hintsSeen.filter((id: string) => id.startsWith("tour.")).length, 0, "no tour step was shown");
await screenshot("chat");
console.log("PASS the first run lands in the chat with the Chief; the app tour never starts by itself, nor after a reload");

await type(composer, "FIRST_MESSAGE_AFTER_ONBOARDING_7J");
await ui("press", "--keys", "Enter");
await poll(() => evaluate(`fetch('/api/threads/${first.threadId}/messages?limit=20').then(r => r.json()).then(data => data.messages.some(message => message.role === 'bot' && message.kind === 'text' && message.turnSucceeded === true))`), true, "first onboarding message completes");
console.log("PASS connected default selected automatically; first message succeeds without a model pick");

// The app tour still runs from Settings. Complete every live-interface step and verify its server record. A missing
// optional browser tab may skip itself, but every required anchor must work.
await openSettings();
await click("Replay app tour");
for (const step of TOUR_STEPS) {
  if ((await config()).onboarding.hintsSeen.includes(step.id)) continue;
  await poll(() => evaluate("Boolean(document.querySelector('[data-tour-card] button'))"), true, step.id);
  await screenshot(step.id);
  await click(step.id === "tour.done" ? "Finish" : "Next");
  await poll(async () => (await config()).onboarding.hintsSeen.includes(step.id), true, `saved ${step.id}`);
}
await poll(() => evaluate("document.querySelectorAll('[data-tour-card]').length"), 0, "tour closed");
await evaluate("setTimeout(() => location.reload(), 0); true");
await textVisible(composer);
assert.equal(await evaluate("document.querySelectorAll('[data-welcome], [data-tour-card]').length"), 0);
console.log("PASS full app tour from Settings, saved progress, reload stays dismissed");

await openSettings();
await click("Replay app tour");
await textVisible("This is where you talk to your bots");
await holdConfigWrite();
await click("Next");
await poll(() => evaluate("window.heldWrites"), 1, "Next pending");
await click("Skip tour");
await poll(() => evaluate("document.querySelectorAll('[data-tour-card]').length"), 0, "Skip closes immediately");
await evaluate("window.releaseWrite(); true");
await poll(async () => (await config()).onboarding.hintsSeen.filter((id: string) => id.startsWith("tour.")).length, TOUR_STEPS.length, "Skip survives in-flight Next");
console.log("PASS Settings replay and Skip queued behind slow Next");

await openSettings();
await click("Replay welcome tour");
await textVisible("Meet SanRemes");
await holdConfigWrite();
await click("Next");
await poll(() => evaluate("document.querySelectorAll('[data-welcome]').length"), 0, "slow completion cannot trap welcome");
await evaluate("window.releaseWrite(); true");
console.log("PASS welcome replay can close while persistence is pending");
await poll(async () => Boolean((await config()).onboarding.completedAt), true, "welcome save completed");

// An upgraded install can have only the legacy browser gate. Replay still
// works without a new welcome completion, and failures keep Settings open.
await evaluate("fetch('/api/config', {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({onboarding:{completedAt:'', version:0}})}).then(r=>r.ok)");
await evaluate("setTimeout(() => location.reload(), 0); true");
await textVisible(composer);
await openSettings();
await evaluate(`(() => {
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (String(input) === '/api/config' && init?.method === 'PUT') {
      window.fetch = original;
      return Promise.resolve(new Response('{}', {status:503}));
    }
    return original(input, init);
  };
  return true;
})()`);
await click("Replay app tour");
await textVisible("Couldn't save your progress");
await click("Replay app tour");
await textVisible("This is where you talk to your bots");
await click("Skip tour");
await poll(async () => (await config()).onboarding.hintsSeen.filter((id: string) => id.startsWith("tour.")).length, TOUR_STEPS.length, "legacy replay saved");
console.log("PASS legacy-install replay and failed replay retry");

// The first job, started from the welcome's third screen, lands as a win on Home.
await evaluate("fetch('/api/config', {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({onboarding:{completedAt:'', version:0, hintsSeen:[]}})}).then(r=>r.ok)");
await evaluate("localStorage.removeItem('sanremes-email-gate'); setTimeout(() => location.reload(), 0); true");
await textVisible("Meet SanRemes");
await click("Next");
await textVisible("Start with a win");
// The messy-file job is first: one tap starts it in its own chat.
await evaluate(`(() => { const row = [...document.querySelectorAll('[data-first-win] li')].find(li => li.textContent.includes('Clean up a messy CSV')); row?.querySelector('button')?.click(); return Boolean(row); })()`);
await poll(() => evaluate(`(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === 'Create bot'); return Boolean(b && !b.disabled); })()`), true, "the review is ready to create");
await evaluate(`(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === 'Create bot'); b?.click(); return Boolean(b); })()`);
await poll(() => evaluate(`fetch('/api/bots').then(r => r.json()).then(async data => {
  const bot = data.bots.find(b => !b.hidden && b.name === 'Data Engineer');
  if (!bot) return false;
  const messages = await fetch('/api/threads/' + bot.threadId + '/messages?limit=20').then(r => r.json()).then(d => d.messages);
  const sent = messages.some(m => m.role === 'user' && (m.text ?? '').includes('messy-sales.csv'));
  const answered = messages.some(m => m.role === 'bot' && m.kind === 'text' && m.turnSucceeded === true);
  return sent && answered;
})`), true, "the first job starts with its sample attached and its bot answers");
// Done needs a result to open, not just any reply: the bot's answer must carry the tidy table. Without the routed
// reply (FAKE_CLAUDE_TEXT_ROUTES, see the header) the fake answers with plain text and this fails on purpose.
const tableReply = await evaluate(`fetch('/api/bots').then(r => r.json()).then(async data => {
  const bot = data.bots.find(b => !b.hidden && b.name === 'Data Engineer');
  const messages = await fetch('/api/threads/' + bot.threadId + '/messages?limit=20').then(r => r.json()).then(d => d.messages);
  const reply = messages.find(m => m.role === 'bot' && m.kind === 'text' && (m.text ?? '').includes('|'));
  if (!reply) return false;
  const lines = (reply.text ?? '').split('\\n');
  const isRow = (line) => { const t = line.trim(); return t.startsWith('|') && t.endsWith('|') && t.split('|').length > 2; };
  const isSep = (line) => { const t = line.trim(); return t.startsWith('|') && t.endsWith('|') && t.includes('-') && /^[\\s|:|-]+$/.test(t); };
  return lines.some((line, i) => isRow(line) && isSep(lines[i + 1] ?? ''));
})`);
assert.equal(tableReply, true, "the bot's reply carries the tidy table — launch with FAKE_CLAUDE_TEXT_ROUTES (see the header)");
const win = (await config()).onboarding.firstWin;
assert.ok(win?.threadId, "the first job is recorded");
assert.equal(win.templateId, "clean-csv", "the recorded job is the messy-file one");
await click("Home");
await poll(() => evaluate("document.querySelectorAll('[data-home-section=\"first-win\"]').length"), 1, "the win card is on Home");
await textVisible("Done — your messy file is now a tidy table.");
await textVisible("Here is your tidy table:");
await textVisible("Try your own CSV");
await textVisible("Start another job");
await screenshot("first-win-done");
console.log("PASS the first job starts with its sample attached and lands as a win on Home");

// The sample failing to load is not a win: nothing is sent, and Home asks for the file instead of claiming Done.
await evaluate("fetch('/api/config', {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({onboarding:{completedAt:'', version:0, hintsSeen:[]}})}).then(r=>r.ok)");
await evaluate("localStorage.removeItem('sanremes-email-gate'); setTimeout(() => location.reload(), 0); true");
await textVisible("Meet SanRemes");
await click("Next");
await textVisible("Start with a win");
// Break only the sample fetch: the app page still loads and every other call passes through.
await evaluate(`(() => {
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (String(input).startsWith('/samples/messy-sales.csv')) {
      return Promise.resolve(new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } }));
    }
    return original(input, init);
  };
  return true;
})()`);
await evaluate(`(() => { const row = [...document.querySelectorAll('[data-first-win] li')].find(li => li.textContent.includes('Clean up a messy CSV')); row?.querySelector('button')?.click(); return Boolean(row); })()`);
await poll(() => evaluate(`(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === 'Create bot'); return Boolean(b && !b.disabled); })()`), true, "the review is ready to create");
await evaluate(`(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === 'Create bot'); b?.click(); return Boolean(b); })()`);
await poll(async () => Boolean((await config()).onboarding.firstWin?.threadId), true, "the job without its sample is recorded");
const missing = (await config()).onboarding.firstWin;
assert.equal(missing.templateId, "clean-csv", "the recorded job is the messy-file one");
assert.equal(missing.sampleExpected, true, "the job expected the sample");
assert.equal(missing.sampleAttached, false, "the sample did not load");
await poll(() => evaluate(`fetch('/api/threads/${missing.threadId}/messages?limit=20').then(r => r.json()).then(d => d.messages.some(m => m.role === 'user'))`), false, "nothing was sent without the sample");
await click("Home");
await poll(() => evaluate("document.querySelectorAll('[data-home-section=\"first-win\"]').length"), 1, "the needs-input card is on Home");
await textVisible("Your first job needs your file.");
await textVisible("The sample file couldn't load, so nothing was sent yet. Attach your CSV to start the job.");
await textVisible("Attach your CSV");
assert.equal((await snapshot()).includes("Done — your messy file is now a tidy table."), false, "no Done claim without a result");
await screenshot("first-win-missing-sample");
console.log("PASS the sample failing to load sends nothing and Home asks for the file");
await screenshot("complete");
console.log(JSON.stringify({ ok: true, evidence, config: (await config()).onboarding }));
