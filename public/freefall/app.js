// Freefall companion: push-to-talk (Web Speech), mode switch, live overlay
// showing the planned action + target before anything executes.
const $ = (id) => document.getElementById(id);
const api = async (path, body) => {
  const r = await fetch(`/api/next-agent/freefall/${path}`, body
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  return r.json();
};
const log = (text) => { $("log").textContent = `${text}\n${$("log").textContent}`.slice(0, 4000); };

async function refresh() {
  try {
    const s = await api("status");
    $("mode-badge").textContent = s.mode;
    $("state").textContent = s.state;
    document.querySelectorAll("#modes button").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.mode === s.mode)));
    const c = await api("companion");
    $("overlay").innerHTML = c.svg || "";
    if (c.companion.plannedAction) $("planned").textContent = c.companion.plannedAction;
    for (const cp of s.pendingConfirms || []) log(`Paused before ${cp.kind}: ${cp.summary} (approve in SanRemes)`);
  } catch { $("state").textContent = "offline"; }
}
document.querySelectorAll("#modes button").forEach((b) =>
  b.addEventListener("click", async () => { await api("mode", { mode: b.dataset.mode }); refresh(); }));
$("stop").addEventListener("click", async () => { await api("stop", {}); refresh(); });

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, finalText = "";
async function press() {
  $("talk").classList.add("listening");
  finalText = "";
  await api("talk", { phase: "press" });
  if (!SR) { log("No Web Speech in this browser — type via Jarvis/chat instead."); return; }
  rec = new SR();
  rec.interimResults = true;
  rec.onresult = (e) => {
    let interim = "";
    for (const r of e.results) (r.isFinal ? (finalText += r[0].transcript) : (interim += r[0].transcript));
    const text = finalText || interim;
    $("planned").textContent = text;
    api("talk", { phase: "partial", transcript: text });
  };
  rec.start();
}
async function release() {
  $("talk").classList.remove("listening");
  try { rec?.stop(); } catch { /* already stopped */ }
  const r = await api("talk", { phase: "release", transcript: finalText });
  for (const x of r.results || []) log(`${x.executed ? "✓" : "•"} ${x.reason}`);
  refresh();
}
$("talk").addEventListener("pointerdown", press);
$("talk").addEventListener("pointerup", release);
$("talk").addEventListener("pointerleave", () => { if ($("talk").classList.contains("listening")) release(); });
refresh();
setInterval(refresh, 1500);
