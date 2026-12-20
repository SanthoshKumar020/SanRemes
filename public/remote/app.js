// SanRemes Remote: phone mic + chat driving the same Freefall session as the
// desktop. Same-origin only (LAN / private mesh — never port-forward the agent).
// Voice is the browser's Web Speech (en-IN, continuous); Tanglish works because
// the planner, not this page, interprets the transcript.
"use strict";
const $ = (id) => document.getElementById(id);
const PAIR_KEY = "sanremes-remote-pairing";
const MODE_KEY = "sanremes-remote-mode";
const MODES = ["drive", "background", "dry-run", "guide"];
let mode = MODES.includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : "drive";

function log(who, text) {
  const div = document.createElement("div");
  div.className = who;
  div.textContent = text;
  $("log").prepend(div);
  while ($("log").children.length > 60) $("log").lastChild.remove();
}

async function api(path, body) {
  const pair = (localStorage.getItem(PAIR_KEY) || "").trim();
  const res = await fetch("/api/next-agent/freefall/" + path, {
    credentials: "same-origin",
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(pair ? { "x-sanremes-pairing": pair } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("server " + res.status));
  return data;
}

function showStatus(s) {
  if (!s) return;
  if (s.mode) {
    mode = s.mode;
    $("mode-badge").textContent = s.mode;
    document.querySelectorAll("#modes button").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.mode === s.mode)));
  }
  if (s.state) $("state").textContent = s.state;
  const planned = s.companion && s.companion.plannedAction;
  if (planned && !micActive) $("planned").textContent = planned;
  for (const cp of s.pendingConfirms || [])
    log("agent", "⏸ Paused before " + cp.kind + ": " + cp.summary + " — approve in SanRemes (payment/OTP eppovum nee dhaan).");
}

async function refresh() {
  try { showStatus(await api("status")); }
  catch { $("state").textContent = "laptop unreachable — same Wi-Fi / mesh?"; }
}

async function setMode(next) {
  mode = next;
  localStorage.setItem(MODE_KEY, next);
  try { showStatus(await api("mode", { mode: next })); log("agent", "Mode: " + next); }
  catch (e) { log("agent", "Mode set panna mudiyala: " + e.message); }
}
document.querySelectorAll("#modes button").forEach((b) =>
  b.addEventListener("click", () => setMode(b.dataset.mode)));

// One queue for every goal so back-to-back voice finals never race the session.
let queue = Promise.resolve();
function enqueue(job) { queue = queue.then(job, job); return queue; }

const STOP_RE = /\b(niruthu|niruthunga|stop)\b/i;
async function stopAgent(source) {
  try {
    showStatus(await api("stop", {}));
    $("planned").textContent = "Niruthiten machi. Mic innum on la dhaan irukku — adutha velai sollu.";
    log("agent", "🛑 Niruthiten (" + source + ").");
  } catch (e) { log("agent", "Stop panna mudiyala: " + e.message); }
}
$("stop").addEventListener("click", () => enqueue(() => stopAgent("button")));

function reportResults(results) {
  for (const r of results || []) log("agent", (r.executed ? "✓ " : "• ") + r.reason);
  if (!results || !results.length) log("agent", "Ketachu machi, aana seiyya onnum illa — konjam clear-a sollu.");
}

function sendGoal(text, source) {
  const goal = String(text || "").trim();
  if (!goal) return;
  log("me", goal);
  if (STOP_RE.test(goal) && goal.split(/\s+/).length <= 4) { enqueue(() => stopAgent(source)); return; }
  enqueue(async () => {
    $("planned").textContent = "Seiren machi: " + goal;
    try {
      // Voice goes through talk press/release (partial prep + not-for-me check);
      // typed chat is a direct goal on the same session.
      let r;
      if (source === "voice") {
        await api("talk", { phase: "press" });
        r = await api("talk", { phase: "release", transcript: goal });
      } else {
        r = await api("task", { goal });
      }
      reportResults(r.results);
      showStatus(r.status);
    } catch (e) { log("agent", "Mudiyala machi: " + e.message); }
    refresh();
  });
}

$("chat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("chat").value.trim();
  if (!text) return;
  $("chat").value = "";
  sendGoal(text, "chat");
});
document.querySelectorAll(".hint").forEach((b) =>
  b.addEventListener("click", () => sendGoal(b.textContent, "chat")));

// Pairing code: kept only in this phone's local storage, sent as a header on
// every Freefall call so the laptop can tell this phone from another client.
$("pair").value = localStorage.getItem(PAIR_KEY) || "";
$("pair-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const code = $("pair").value.trim();
  if (code) localStorage.setItem(PAIR_KEY, code); else localStorage.removeItem(PAIR_KEY);
  log("agent", code ? "Pairing code save panniten indha phone la." : "Pairing code clear panniten.");
  refresh();
});
$("pair-clear").addEventListener("click", () => {
  localStorage.removeItem(PAIR_KEY);
  $("pair").value = "";
  log("agent", "Pairing code clear panniten.");
});

// Continuous voice: stays active until the mic button is tapped off. Browsers
// end recognition on silence/timeouts, so onend restarts it while active.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let micActive = false;
let rec = null;
let restartTimer = null;
let lastPartialAt = 0;

function setMicUi() {
  $("mic").classList.toggle("listening", micActive);
  $("mic").setAttribute("aria-pressed", String(micActive));
  $("mic").textContent = micActive ? "🔴 Kekuren machi… pesu (off panna tap)" : "🎙 Mic on pannu";
  if (micActive) $("planned").textContent = "Kekuren… 'YouTube open panni play pannu' nu sollu. Nirutha 'niruthu' sollu.";
}

function startRecognition() {
  if (!micActive || rec) return;
  rec = new Recognition();
  rec.lang = "en-IN";
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) sendGoal(r[0].transcript, "voice");
      else interim += r[0].transcript;
    }
    if (interim) {
      $("planned").textContent = "🎙 " + interim;
      const now = Date.now();
      if (now - lastPartialAt > 500) { // reversible prep only, throttled
        lastPartialAt = now;
        api("talk", { phase: "partial", transcript: interim }).catch(() => {});
      }
    }
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      micActive = false;
      setMicUi();
      log("agent", "Mic permission illa machi — browser settings la allow pannu, illa type pannu.");
    }
    // no-speech / network / aborted: onend restarts while mic stays active.
  };
  rec.onend = () => {
    rec = null;
    if (micActive) restartTimer = setTimeout(startRecognition, 350);
  };
  try { rec.start(); } catch { rec = null; restartTimer = setTimeout(startRecognition, 600); }
}

$("mic").addEventListener("click", () => {
  if (!Recognition) {
    log("agent", "Indha browser la voice recognition illa machi (Chrome la try pannu) — ippo type pannu.");
    return;
  }
  micActive = !micActive;
  setMicUi();
  if (micActive) {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    startRecognition();
  } else {
    clearTimeout(restartTimer);
    try { rec && rec.stop(); } catch { /* already stopped */ }
    rec = null;
    $("planned").textContent = "Mic off. Type pannu, illa mic on panni pesu.";
  }
});

document.addEventListener("visibilitychange", () => {
  // Android Chrome kills recognition in the background; revive on return.
  if (!document.hidden && micActive && !rec) startRecognition();
  if (!document.hidden) refresh();
});

// Drive is the remote's default mode; a mode picked here last time wins.
setMode(mode).then(refresh);
setInterval(refresh, 2000);
