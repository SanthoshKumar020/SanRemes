// SanRemes Jarvis phone PWA: ears + mouth + remote. Laptop is brain+hands.
// Same-origin API only (LAN / private mesh — never port-forward the agent).
// Voice today = browser Web Speech; laptop engines plug in server-side.
"use strict";
const deviceId = localStorage.getItem("jarvis-device") || ("phone-" + Math.random().toString(36).slice(2, 8));
localStorage.setItem("jarvis-device", deviceId);
const $ = (id) => document.getElementById(id);
const log = (who, text) => {
  const div = document.createElement("div"); div.className = who;
  const span = document.createElement("span"); span.textContent = text;
  div.append(span); $("log").append(div); div.scrollIntoView({ behavior: "smooth" });
};
async function api(path, body) {
  const res = await fetch("/api/next-agent/" + path, body
    ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  if (!res.ok) throw new Error(path + " " + res.status);
  return res.json();
}
function speak(chunks) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel(); // barge-in: new reply replaces old speech
  for (const chunk of chunks || []) {
    const u = new SpeechSynthesisUtterance(chunk); u.lang = "en-IN"; u.rate = 1.05;
    speechSynthesis.speak(u);
  }
}
async function send(transcript, final, source) {
  const r = await api("jarvis/voice", { deviceId, transcript, final, source });
  if (final) {
    log("me", transcript);
    if (r.reply) { log("jarvis", r.reply); speak(r.speak); }
    refresh();
  }
  return r;
}
async function refresh() {
  try {
    const s = await api("jarvis/status");
    $("state").textContent = (s.session ? s.session.state + " · " + (s.session.goal || "") : "ready")
      + " · devices: " + s.devices.map((d) => d.kind).join("+");
    const latest = s.screen && s.screen.latest;
    $("screen-meta").textContent = latest
      ? "Laptop: " + (latest.app || "?") + " — " + (latest.title || "") + (s.screen.settled ? " (settled)" : " (changing…)")
      : "Laptop screen: waiting for frames";
    $("overlay").innerHTML = (s.screen && s.screen.overlaySvg) || "";
    const box = $("confirms"); box.innerHTML = "";
    for (const cp of s.pendingConfirms || []) { // existing approvals, unchanged
      const div = document.createElement("div"); div.className = "confirm";
      div.textContent = "Confirm: " + cp.summary;
      for (const [label, approve] of [["Approve", true], ["Reject", false]]) {
        const b = document.createElement("button"); b.textContent = label;
        b.onclick = async () => { await api("jarvis/control", { action: "confirm", confirmId: cp.id, approve }); refresh(); };
        div.append(" ", b);
      }
      box.append(div);
    }
  } catch { $("state").textContent = "Laptop unreachable — same Wi-Fi / mesh?"; }
}
$("stop").onclick = async () => {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  await api("jarvis/control", { action: "stop", reason: "phone stop button" });
  log("jarvis", "Stop panniten machi."); refresh();
};
$("text-form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("text").value.trim(); if (!text) return;
  $("text").value = ""; await send(text, true, "text");
};
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
$("talk").onclick = () => {
  if (!Recognition) { log("jarvis", "Indha browser la voice recognition illa machi, type pannu."); return; }
  if ("speechSynthesis" in window) speechSynthesis.cancel(); // barge-in
  const rec = new Recognition();
  rec.lang = "en-IN"; rec.interimResults = true; rec.continuous = false;
  $("talk").classList.add("listening"); $("talk").textContent = "Listening… pesu machi";
  rec.onresult = (e) => {
    let interim = "", finalText = "";
    for (const r of e.results) { if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
    if (interim) send(interim, false, "voice").catch(() => {}); // speculative prep
    if (finalText) send(finalText, true, "voice").catch(() => {});
  };
  rec.onend = () => { $("talk").classList.remove("listening"); $("talk").textContent = "🎙 Hold / tap to talk"; };
  rec.onerror = rec.onend;
  rec.start();
};
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/jarvis/sw.js").catch(() => {});
api("jarvis/devices", { id: deviceId, kind: "phone", label: "phone PWA" }).catch(() => {}).finally(refresh);
setInterval(refresh, 3000);
