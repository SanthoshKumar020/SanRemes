/** The Hub view: one tabbed panel for the sixteen sections. This module
 * never imports "vscode", so plain-Node tests can render it. The host
 * (hub.ts) loads each section over the Bot API and posts
 * {type:'hubState'} — except Dev bots, whose data is bundled in the
 * extension; the panel renders with textContent only, so server data
 * cannot inject markup. VS Code has no stable screenshot API, so Vision
 * takes a picked image file only — the panel says so. */

import { SHARED_CSS } from "./design";

export interface HubSection {
  id: string;
  label: string;
  icon: string;
  blurb: string;
}

export const HUB_SECTIONS: HubSection[] = [
  { id: "approvals", label: "Approvals", icon: "shield", blurb: "Decisions waiting on you — allow, deny, or answer with a message." },
  { id: "systems", label: "Systems", icon: "layers", blurb: "Reusable systems and bot presets from the desktop app." },
  { id: "needs-you", label: "Needs you", icon: "bell", blurb: "Everything asking for your attention, across bots." },
  { id: "apps", label: "Apps", icon: "plug", blurb: "Connected apps. Authorising opens the provider in your browser — OAuth stays out of the extension." },
  { id: "image", label: "Image", icon: "image", blurb: "Generate images on the desktop's engines. Save the result into this workspace." },
  { id: "bots", label: "Bots", icon: "bot", blurb: "All bots — create, duplicate, change model, delete." },
  { id: "devbots", label: "Dev bots", icon: "code", blurb: "Development bots built into the extension — pick one and chat with it. No desktop needed." },
  { id: "memory", label: "Memory", icon: "brain", blurb: "One bot's memory, goals and artifacts." },
  { id: "usage", label: "Cost", icon: "wallet", blurb: "Usage by bot, model, day or channel. Channel shows as “unknown” for older rows — the desktop never recorded one for them." },
  { id: "vision", label: "Vision", icon: "eye", blurb: "Ask the desktop's vision model about a picked image file." },
  { id: "video", label: "Video", icon: "video", blurb: "Generate a short video on the desktop. Generation runs synchronously — it takes a while." },
  { id: "jobs", label: "Job Bot", icon: "briefcase", blurb: "The Job Bot, read-first. Pause, resume or stop a run here; auto-apply itself stays in the desktop app." },
  { id: "computer", label: "Computer", icon: "monitor", blurb: "Saved step recipes and computer frames — view-only, nothing here drives a computer." },
  { id: "mcp", label: "MCP", icon: "terminal", blurb: "The desktop's MCP servers — turn one on or off. Needs the desktop replay; until then this section says so." },
  { id: "handoffs", label: "Hand-offs", icon: "message-square", blurb: "Chats handed off between bots. Copy one into the chat to pick it up." },
  { id: "audit", label: "Audit", icon: "activity", blurb: "Auto-applied edits, shell runs and checkpoint restores from this panel, plus the desktop's activity log when its replay exists." },
];

export const HUB_NEEDS_SERVER_COPY = "Needs a newer desktop server";
export const HUB_NEEDS_SERVER_TEXT =
  "This feature needs a newer SanRemes desktop app than the one running on this machine. Update the desktop app and it appears here — nothing is broken.";

export function hubHtml(icons: Record<string, string>, nonce: string, cspSource: string): string {
  const icon = (name: string): string => icons[name] ?? "";
  const tabs = HUB_SECTIONS.map(
    (section) => `<button class="hub-tab" data-section="${section.id}" title="${section.blurb}">${icon(section.icon)}<span>${section.label}</span></button>`,
  ).join("");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${cspSource} data:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; padding: 0; }
  body { background: var(--vscode-sideBar-background); color: var(--vscode-sideBar-foreground);
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  ${SHARED_CSS}
  .hub-opt { display: inline-block; margin: 2px 4px 2px 0; }
</style>
</head>
<body>
<div class="hub">
  <div class="hub-tabs" id="tabs">${tabs}</div>
  <div class="hub-body" id="body"></div>
</div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const bodyEl = document.getElementById('body');
  const tabsEl = document.getElementById('tabs');
  const SECTIONS = ${JSON.stringify(HUB_SECTIONS)};
  let section = 'approvals';
  let visionName = '';
  let lastImage = null;
  let lastVideo = null;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function post(msg) { vscode.postMessage(Object.assign({ type: 'hub' }, msg)); }
  function btn(label, action, data, secondary, danger) {
    const b = el('button', 'hub-btn' + (secondary ? ' secondary' : '') + (danger ? ' danger' : ''), label);
    b.addEventListener('click', () => post(Object.assign({ action }, data || {})));
    return b;
  }
  function card(title) {
    const c = el('div', 'hub-card');
    if (title) c.appendChild(el('h3', null, title));
    return c;
  }
  function meta(text) { return el('div', 'hub-meta', text); }
  function para(text) { return el('p', null, text); }
  function pill(text, cls) { return el('span', 'hub-pill' + (cls ? ' ' + cls : ''), text); }

  function showLoading() {
    bodyEl.textContent = '';
    bodyEl.appendChild(el('div', 'hub-loading', 'Loading…'));
  }
  function showState(status, message) {
    bodyEl.textContent = '';
    const wrap = el('div');
    if (status === 'needs-server') {
      const box = el('div', 'hub-empty');
      box.appendChild(el('h3', null, 'Needs a newer desktop server'));
      box.appendChild(para('This feature needs a newer SanRemes desktop app than the one running on this machine. Update the desktop app and it appears here — nothing is broken.'));
      wrap.appendChild(box);
    } else if (status === 'offline') {
      const box = el('div', 'hub-empty');
      box.appendChild(el('h3', null, 'SanRemes isn\\'t running'));
      box.appendChild(para('The desktop app did not answer. Open SanRemes on your laptop, or run pnpm sanremes serve from the repo, then refresh.'));
      wrap.appendChild(box);
    } else if (status === 'error') {
      wrap.appendChild(el('div', 'hub-error', message || 'Something went wrong.'));
    } else if (status === 'empty') {
      const box = el('div', 'hub-empty');
      box.appendChild(el('h3', null, 'Nothing here yet'));
      box.appendChild(para(message || 'There is nothing to show in this section yet.'));
      wrap.appendChild(box);
    } else if (status === 'loading') {
      wrap.appendChild(el('div', 'hub-loading', 'Loading…'));
    }
    const row = el('div', 'hub-actions');
    row.appendChild(btn('Refresh', 'refresh', {}, true));
    wrap.appendChild(row);
    bodyEl.appendChild(wrap);
  }
  function head(title, sub) {
    const h = el('div', 'hub-head');
    h.appendChild(el('h2', null, title));
    const r = el('button', 'hub-btn secondary', 'Refresh');
    r.addEventListener('click', () => post({ action: 'refresh' }));
    h.appendChild(r);
    bodyEl.appendChild(h);
    if (sub) bodyEl.appendChild(para(sub));
  }
  function note(text) {
    bodyEl.appendChild(el('div', 'hub-note', text));
  }

  function renderApprovals(data) {
    const list = data.approvals || [];
    head('Approvals', 'Decisions waiting on you. Allow or deny, or answer with a message — “Always” remembers the choice for this tool.');
    if (list.length === 0) { showState('empty', 'No approvals waiting. When a bot needs a decision, it shows up here.'); return; }
    list.forEach((item) => {
      const c = card(item.title || 'Approval');
      if (item.subtitle) c.appendChild(para(item.subtitle));
      c.appendChild(meta([item.botName || item.botId, item.tool, item.requestType].filter(Boolean).join(' · ')));
      const input = el('input', 'hub-input');
      input.placeholder = 'Message with your answer (optional)…';
      input.setAttribute('aria-label', 'Message with your answer');
      c.appendChild(input);
      const alwaysRow = el('div', 'hub-row');
      const always = document.createElement('input');
      always.type = 'checkbox';
      always.id = 'always-' + item.requestId;
      const alwaysLabel = document.createElement('label');
      alwaysLabel.setAttribute('for', always.id);
      alwaysLabel.textContent = 'Always allow this tool';
      alwaysLabel.style.cssText = 'font-size:12px;color:var(--vscode-descriptionForeground);';
      alwaysRow.appendChild(always);
      alwaysRow.appendChild(alwaysLabel);
      c.appendChild(alwaysRow);
      const row = el('div', 'hub-actions');
      const allowBtn = el('button', 'hub-btn', 'Allow');
      allowBtn.addEventListener('click', () => post({ action: 'answerApproval', requestId: item.requestId, behavior: 'allow', message: input.value || undefined, always: always.checked || undefined }));
      const denyBtn = el('button', 'hub-btn danger', 'Deny');
      denyBtn.addEventListener('click', () => post({ action: 'answerApproval', requestId: item.requestId, behavior: 'deny', message: input.value || undefined, always: always.checked || undefined }));
      row.appendChild(allowBtn);
      row.appendChild(denyBtn);
      (item.options || []).forEach((opt) => {
        const b = el('button', 'hub-btn secondary hub-opt', opt.label || opt.value || opt.id);
        b.addEventListener('click', () => post({ action: 'answerApproval', requestId: item.requestId, behavior: 'answer', message: opt.value || opt.label || opt.id }));
        row.appendChild(b);
      });
      c.appendChild(row);
      bodyEl.appendChild(c);
    });
  }

  function renderSystems(data) {
    head('Systems', 'Reusable systems from the desktop app. Attach one to the current bot.');
    const systems = data.systems || [];
    if (systems.length === 0) { showState('empty', 'No systems yet. Systems are built in the desktop app.'); }
    systems.forEach((s) => {
      const c = card(s.name || s.id);
      if (s.description) c.appendChild(para(s.description));
      if (s.objective) c.appendChild(meta('Objective: ' + s.objective));
      const row = el('div', 'hub-actions');
      row.appendChild(btn('Attach to this bot', 'attachSystem', { systemId: s.id }));
      c.appendChild(row);
      bodyEl.appendChild(c);
    });
    const presets = data.presets || [];
    const h = el('h2', null, 'Bot presets');
    h.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h);
    if (presets.length === 0) bodyEl.appendChild(para('No bot presets yet.'));
    presets.forEach((p) => {
      const c = card(p.name || p.id);
      if (p.description) c.appendChild(para(p.description));
      bodyEl.appendChild(c);
    });
  }

  function renderNeedsYou(data) {
    const items = data.items || [];
    head('Needs you', 'Everything asking for your attention, across bots.');
    if (items.length === 0) { showState('empty', 'Nothing needs you right now.'); return; }
    items.forEach((item) => {
      const c = card(item.text || item.kind || item.id);
      c.appendChild(meta([item.kind, item.botId, item.threadId, item.at].filter(Boolean).join(' · ')));
      bodyEl.appendChild(c);
    });
  }

  function renderApps(data) {
    head('Apps', 'Connected apps. Authorising opens the provider in your browser — sign-in stays there, never in this panel.');
    const services = data.services || {};
    const cards = data.cards || [];
    const names = cards.length > 0 ? cards.map((c) => (typeof c === 'string' ? c : (c.slug || c.id || c.name))) : Object.keys(services);
    if (names.length === 0) { showState('empty', 'No apps listed. Connect an app in the desktop app first.'); return; }
    names.forEach((name) => {
      const slug = String(name);
      const svc = services[slug] || {};
      const cardInfo = cards.find((c) => typeof c === 'object' && c && (c.slug === slug || c.id === slug || c.name === slug)) || {};
      const c = card(cardInfo.name || slug);
      if (cardInfo.description) c.appendChild(para(cardInfo.description));
      const row = el('div', 'hub-row');
      row.appendChild(pill(svc.connected ? 'Connected' : 'Not connected', svc.connected ? 'ok' : ''));
      if (svc.accounts) row.appendChild(meta((svc.accounts.length || 0) + ' account(s)'));
      c.appendChild(row);
      const actions = el('div', 'hub-actions');
      actions.appendChild(btn(svc.connected ? 'Reconnect' : 'Connect', 'authorizeApp', { slug }));
      c.appendChild(actions);
      bodyEl.appendChild(c);
    });
  }

  function renderImage(data) {
    head('Image', 'Generate images on the desktop\\'s engines. The result can be saved into this workspace.');
    const status = data.status || {};
    const kv = el('dl', 'hub-kv');
    if (status.hardware) { kv.appendChild(el('dt', null, 'Hardware')); kv.appendChild(el('dd', null, status.hardware)); }
    if (status.selected) { kv.appendChild(el('dt', null, 'Selected engine')); kv.appendChild(el('dd', null, status.selected)); }
    if (status.engines) { kv.appendChild(el('dt', null, 'Engines')); kv.appendChild(el('dd', null, Array.isArray(status.engines) ? status.engines.join(', ') : String(status.engines))); }
    if (kv.children.length) bodyEl.appendChild(kv);
    const models = status.models || [];
    const label = el('label', 'hub-label', 'Prompt');
    bodyEl.appendChild(label);
    const prompt = el('textarea', 'hub-textarea');
    prompt.id = 'imagePrompt';
    prompt.placeholder = 'Describe the image…';
    bodyEl.appendChild(prompt);
    if (models.length) {
      bodyEl.appendChild(el('label', 'hub-label', 'Model'));
      const sel = el('select', 'hub-select');
      sel.id = 'imageModel';
      models.forEach((m) => {
        const o = document.createElement('option');
        o.value = m.id || m.name || '';
        o.textContent = m.name || m.id || '';
        sel.appendChild(o);
      });
      bodyEl.appendChild(sel);
    }
    const row = el('div', 'hub-actions');
    const gen = el('button', 'hub-btn', 'Generate image');
    gen.addEventListener('click', () => {
      const modelSel = document.getElementById('imageModel');
      post({ action: 'generateImage', prompt: prompt.value, modelId: modelSel ? modelSel.value : undefined });
      gen.disabled = true;
      gen.textContent = 'Generating…';
    });
    row.appendChild(gen);
    bodyEl.appendChild(row);
    const result = data.result;
    if (result) {
      if (result.needsDownload) {
        const c = card('Model not downloaded yet');
        c.appendChild(para((result.error || 'That model needs downloading first.') + (result.model ? ' Model: ' + result.model : '')));
        const r = el('div', 'hub-actions');
        if (result.downloadUrl) r.appendChild(btn('Open download', 'openExternal', { url: result.downloadUrl }));
        c.appendChild(r);
        bodyEl.appendChild(c);
      } else {
        lastImage = result;
        const c = card(result.file || 'Image ready');
        c.appendChild(meta([result.engine, result.model, result.width && result.height ? result.width + '×' + result.height : '', result.ms ? result.ms + ' ms' : ''].filter(Boolean).join(' · ')));
        if (result.file) {
          const img = document.createElement('img');
          img.className = 'hub-thumb';
          img.alt = 'Generated image: ' + result.file;
          img.src = result.downloadUrl || '';
          if (result.downloadUrl) c.appendChild(img);
        }
        const r = el('div', 'hub-actions');
        r.appendChild(btn('Save to workspace', 'saveImage', { file: result.file, downloadUrl: result.downloadUrl }));
        c.appendChild(r);
        bodyEl.appendChild(c);
      }
    }
  }

  function renderBots(data) {
    head('Bots', 'All bots on the desktop. Creating one here uses a preset when you pick one.');
    const row = el('div', 'hub-actions');
    row.appendChild(btn('New bot', 'createBot'));
    bodyEl.appendChild(row);
    const bots = data.bots || [];
    if (bots.length === 0) { showState('empty', 'No bots yet. Create the first one above, or in the desktop app.'); return; }
    bots.forEach((b) => {
      const c = card(b.name || b.id);
      c.appendChild(meta(['ID ' + b.id, b.model ? 'Model ' + b.model : ''].filter(Boolean).join(' · ')));
      const r = el('div', 'hub-actions');
      r.appendChild(btn('Change model', 'editBotModel', { botId: b.id }, true));
      r.appendChild(btn('Duplicate', 'duplicateBot', { botId: b.id }, true));
      r.appendChild(btn('Delete', 'deleteBot', { botId: b.id }, true, true));
      c.appendChild(r);
      bodyEl.appendChild(c);
    });
  }

  function renderDevBots(data) {
    head('Development bots', '66 development bots built into the extension — pick one and chat with it. No desktop app needed: the bot\u2019s instructions set the system prompt for this chat.');
    const search = el('input', 'hub-input');
    search.id = 'devBotSearch';
    search.placeholder = 'Search development bots…';
    search.setAttribute('aria-label', 'Search development bots');
    bodyEl.appendChild(search);
    const bots = data.bots || [];
    if (bots.length === 0) { showState('empty', 'No development bots bundled.'); return; }
    const list = el('div');
    bodyEl.appendChild(list);
    bots.forEach((b) => {
      const c = card(b.name || b.id);
      c.className += ' dev-bot-card';
      if (b.title) c.appendChild(meta(b.title));
      if (b.description) c.appendChild(para(b.description));
      if (b.tryAsking && b.tryAsking[0]) c.appendChild(meta('Try asking: ' + b.tryAsking[0]));
      const r = el('div', 'hub-actions');
      r.appendChild(btn('Chat', 'chatDevBot', { id: b.id }));
      c.appendChild(r);
      list.appendChild(c);
    });
    search.addEventListener('input', () => {
      const needle = search.value.trim().toLowerCase();
      list.querySelectorAll('.dev-bot-card').forEach((cardEl) => {
        cardEl.style.display = !needle || (cardEl.textContent || '').toLowerCase().includes(needle) ? '' : 'none';
      });
    });
  }

  function renderMemory(data) {
    head('Memory', 'One bot\\'s memory, goals and artifacts — read the memory, work the goals, open the artifacts.');
    if (data.memory !== undefined) {
      const pre = el('pre', 'hub-pre', typeof data.memory === 'string' ? data.memory : JSON.stringify(data.memory, null, 2));
      bodyEl.appendChild(pre);
    }
    if (data.memoryFile) bodyEl.appendChild(el('pre', 'hub-pre', data.memoryFile));
    const h = el('h2', null, 'Goals');
    h.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h);
    const title = el('input', 'hub-input');
    title.id = 'goalTitle';
    title.placeholder = 'New goal title…';
    bodyEl.appendChild(title);
    const addRow = el('div', 'hub-actions');
    const add = el('button', 'hub-btn', 'Add goal');
    add.addEventListener('click', () => post({ action: 'createGoal', title: title.value }));
    addRow.appendChild(add);
    bodyEl.appendChild(addRow);
    const goals = data.goals || [];
    if (goals.length === 0) bodyEl.appendChild(para('No goals yet.'));
    goals.forEach((g) => {
      const c = card(g.title || g.id);
      if (g.description) c.appendChild(para(g.description));
      const r = el('div', 'hub-row');
      r.appendChild(pill(g.status || 'active', g.status === 'done' ? 'ok' : g.status === 'paused' ? 'warn' : ''));
      if (g.updatedAt) r.appendChild(meta('Updated ' + g.updatedAt));
      c.appendChild(r);
      const actions = el('div', 'hub-actions');
      if (g.status !== 'done') actions.appendChild(btn('Mark done', 'updateGoal', { goalId: g.id, status: 'done' }));
      if (g.status !== 'paused') actions.appendChild(btn('Pause', 'updateGoal', { goalId: g.id, status: 'paused' }, true));
      if (g.status === 'paused') actions.appendChild(btn('Resume', 'updateGoal', { goalId: g.id, status: 'active' }, true));
      c.appendChild(actions);
      bodyEl.appendChild(c);
    });
    const h2 = el('h2', null, 'Artifacts');
    h2.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h2);
    const artifacts = data.artifacts || [];
    if (artifacts.length === 0) bodyEl.appendChild(para('No artifacts yet.'));
    artifacts.forEach((a) => {
      const c = card(a.name || a.url);
      c.appendChild(meta([a.mime, a.bytes ? (a.bytes / 1024).toFixed(1) + ' KB' : '', a.at].filter(Boolean).join(' · ')));
      const r = el('div', 'hub-actions');
      r.appendChild(btn('Open', 'openExternal', { url: a.url }));
      c.appendChild(r);
      bodyEl.appendChild(c);
    });
  }

  function renderUsage(data) {
    head('Cost', 'Usage by bot, model, day or channel. Channel shows as “unknown” for older rows — the desktop never recorded one for them, so no per-channel numbers are invented.');
    const row = el('div', 'hub-row');
    const from = el('input', 'hub-input');
    from.type = 'date'; from.id = 'usageFrom'; from.value = data.from || '';
    const to = el('input', 'hub-input');
    to.type = 'date'; to.id = 'usageTo'; to.value = data.to || '';
    row.appendChild(from); row.appendChild(to);
    bodyEl.appendChild(row);
    const sel = el('select', 'hub-select');
    sel.id = 'usageGroupBy';
    ['bot', 'model', 'day', 'channel'].forEach((g) => {
      const o = document.createElement('option');
      o.value = g; o.textContent = 'Group by ' + g;
      if (data.groupBy === g) o.selected = true;
      sel.appendChild(o);
    });
    bodyEl.appendChild(sel);
    const load = el('button', 'hub-btn', 'Load usage');
    load.addEventListener('click', () => post({ action: 'loadUsage', from: from.value, to: to.value, groupBy: sel.value }));
    bodyEl.appendChild(load);
    if (data.usage !== undefined) {
      const u = data.usage;
      const rows = Array.isArray(u.rows) ? u.rows : Array.isArray(u) ? u : null;
      if (rows) {
        if (rows.length === 0) { bodyEl.appendChild(para('No usage in that range.')); return; }
        const table = el('table', 'hub-table');
        const keys = Object.keys(rows[0]);
        const thead = document.createElement('thead');
        const tr = document.createElement('tr');
        keys.forEach((k) => tr.appendChild(el('th', null, k)));
        thead.appendChild(tr); table.appendChild(thead);
        const tbody = document.createElement('tbody');
        rows.forEach((r) => {
          const tr2 = document.createElement('tr');
          keys.forEach((k) => tr2.appendChild(el('td', null, String(r[k] ?? ''))));
          tbody.appendChild(tr2);
        });
        table.appendChild(tbody);
        bodyEl.appendChild(table);
      } else {
        bodyEl.appendChild(el('pre', 'hub-pre', JSON.stringify(u, null, 2)));
      }
    }
  }

  function renderVision(data) {
    head('Vision', 'Ask the desktop\\'s vision model about an image. Pick a file — VS Code has no screenshot API, so capturing the editor directly is not available here.');
    note('Downloading the vision model is a separate, explicit step: it downloads a 363 MB model to the desktop. Only start it when you mean to.');
    const row = el('div', 'hub-actions');
    row.appendChild(btn(visionName ? 'Image: ' + visionName : 'Pick an image file', 'pickVisionImage'));
    row.appendChild(btn('Download vision model (363 MB)', 'downloadVision', {}, true));
    bodyEl.appendChild(row);
    bodyEl.appendChild(el('label', 'hub-label', 'Question (optional)'));
    const prompt = el('textarea', 'hub-textarea');
    prompt.id = 'visionPrompt';
    prompt.placeholder = 'What is in this image?…';
    bodyEl.appendChild(prompt);
    const ask = el('button', 'hub-btn', 'Ask about the image');
    ask.disabled = !visionName;
    ask.addEventListener('click', () => post({ action: 'askVision', prompt: prompt.value }));
    bodyEl.appendChild(ask);
    if (data.result) {
      if (data.result.ok) bodyEl.appendChild(el('pre', 'hub-pre', (data.result.text || '') + (data.result.ms ? '\\n\\n(' + data.result.ms + ' ms)' : '')));
      else bodyEl.appendChild(el('div', 'hub-error', data.result.reason || 'Vision could not answer that image.'));
    }
  }

  function renderVideo(data) {
    head('Video', 'Generate a short video on the desktop. Generation runs synchronously — it takes a while, so the panel shows its progress while it waits.');
    const status = data.status || {};
    const kv = el('dl', 'hub-kv');
    kv.appendChild(el('dt', null, 'Ready')); kv.appendChild(el('dd', null, status.ready ? 'Yes' : 'No'));
    if (status.provider) { kv.appendChild(el('dt', null, 'Provider')); kv.appendChild(el('dd', null, status.provider)); }
    if (status.paidEnabled !== undefined) { kv.appendChild(el('dt', null, 'Paid enabled')); kv.appendChild(el('dd', null, status.paidEnabled ? 'Yes' : 'No')); }
    if (status.reason) { kv.appendChild(el('dt', null, 'Note')); kv.appendChild(el('dd', null, status.reason)); }
    bodyEl.appendChild(kv);
    bodyEl.appendChild(el('label', 'hub-label', 'Prompt'));
    const prompt = el('textarea', 'hub-textarea');
    prompt.id = 'videoPrompt';
    prompt.placeholder = 'Describe the video…';
    bodyEl.appendChild(prompt);
    const row = el('div', 'hub-actions');
    const gen = el('button', 'hub-btn', status.ready === false ? 'Generate video (not ready)' : 'Generate video');
    gen.disabled = status.ready === false;
    gen.addEventListener('click', () => {
      post({ action: 'generateVideo', prompt: prompt.value });
      gen.disabled = true;
      gen.textContent = 'Generating video…';
    });
    row.appendChild(gen);
    bodyEl.appendChild(row);
    if (data.result) {
      lastVideo = data.result;
      const c = card(data.result.file || 'Video ready');
      if (data.result.provider) c.appendChild(meta('Provider: ' + data.result.provider));
      const r = el('div', 'hub-actions');
      r.appendChild(btn('Save to workspace', 'saveVideo', { file: data.result.file, downloadUrl: data.result.downloadUrl }));
      c.appendChild(r);
      bodyEl.appendChild(c);
    }
  }

  function renderJobs(data) {
    head('Job Bot', 'Read-first. Pause, resume or stop a run here; the auto-apply itself stays in the desktop app, and browser sign-ins are never moved here.');
    const state = data.state || {};
    const kv = el('dl', 'hub-kv');
    if (state.appliedToday !== undefined) { kv.appendChild(el('dt', null, 'Applied today')); kv.appendChild(el('dd', null, String(state.appliedToday))); }
    if (state.profile) { kv.appendChild(el('dt', null, 'Profile')); kv.appendChild(el('dd', null, JSON.stringify(state.profile))); }
    if (kv.children.length) bodyEl.appendChild(kv);
    const jobs = state.jobs || data.tracker || [];
    const jobList = Array.isArray(jobs) ? jobs : (jobs.jobs || []);
    const h = el('h2', null, 'Jobs');
    h.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h);
    if (jobList.length === 0) bodyEl.appendChild(para('No jobs tracked yet.'));
    jobList.slice(0, 20).forEach((j) => {
      const c = card(typeof j === 'string' ? j : (j.title || j.id || JSON.stringify(j)));
      if (typeof j === 'object' && j) c.appendChild(meta([j.company, j.status, j.location].filter(Boolean).join(' · ')));
      bodyEl.appendChild(c);
    });
    const runs = state.runs || data.runs || [];
    const h2 = el('h2', null, 'Runs');
    h2.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h2);
    if (runs.length === 0) bodyEl.appendChild(para('No runs yet.'));
    runs.forEach((r) => {
      const id = typeof r === 'string' ? r : (r.id || '');
      const c = card(typeof r === 'string' ? r : (r.name || r.id || 'Run'));
      if (typeof r === 'object' && r) c.appendChild(meta([r.status, r.startedAt, r.finishedAt].filter(Boolean).join(' · ')));
      const actions = el('div', 'hub-actions');
      actions.appendChild(btn('Pause', 'pauseRun', { runId: id }, true));
      actions.appendChild(btn('Resume', 'resumeRun', { runId: id }, true));
      actions.appendChild(btn('Stop', 'stopRun', { runId: id }, true, true));
      c.appendChild(actions);
      bodyEl.appendChild(c);
    });
  }

  function renderComputer(data) {
    head('Computer', 'Saved step recipes and computer frames — view-only. Nothing here drives a computer.');
    const recipes = data.recipes || [];
    const h = el('h2', null, 'Saved steps');
    h.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h);
    if (recipes.length === 0) bodyEl.appendChild(para('No saved step recipes yet.'));
    recipes.forEach((r) => {
      const c = card(r.name || r.id);
      c.appendChild(meta([(r.steps ? r.steps.length + ' steps' : ''), r.updatedAt].filter(Boolean).join(' · ')));
      bodyEl.appendChild(c);
    });
    const computers = data.computers || [];
    const h2 = el('h2', null, 'Computers');
    h2.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h2);
    if (computers.length === 0) bodyEl.appendChild(para('No computers reporting frames.'));
    computers.forEach((comp) => {
      const c = card(comp.name || comp.id);
      c.appendChild(meta([comp.kind, comp.state].filter(Boolean).join(' · ')));
      if (comp.frame) {
        const img = document.createElement('img');
        img.className = 'hub-thumb';
        img.alt = 'Latest frame from ' + (comp.name || comp.id);
        img.src = comp.frame;
        c.appendChild(img);
      }
      bodyEl.appendChild(c);
    });
  }

  function renderMcp(data) {
    head('MCP', 'The desktop\\'s MCP servers. Turning one off stops every bot using it — the desktop route answers the full list back.');
    const servers = data.servers || [];
    const botServers = data.botServers || [];
    if (servers.length === 0) { showState('empty', 'No MCP servers on the desktop yet. Register one in the desktop app first.'); return; }
    servers.forEach((s) => {
      const botEntry = botServers.find((b) => b.name === s.name);
      const c = card(s.name);
      const row = el('div', 'hub-row');
      row.appendChild(pill(s.enabled ? 'Enabled' : 'Disabled', s.enabled ? 'ok' : ''));
      if (botEntry) row.appendChild(pill(botEntry.on ? 'On for this bot' : 'Off for this bot', botEntry.on ? 'ok' : 'warn'));
      if (s.scope) row.appendChild(meta('Scope: ' + s.scope));
      c.appendChild(row);
      if (s.hasApps) c.appendChild(meta('Has apps attached'));
      const actions = el('div', 'hub-actions');
      actions.appendChild(btn(s.enabled ? 'Disable' : 'Enable', 'setMcpServer', { name: s.name, enabled: !s.enabled }, !s.enabled, !!s.enabled));
      c.appendChild(actions);
      bodyEl.appendChild(c);
    });
  }

  function renderHandoffs(data) {
    head('Hand-offs', 'Chats handed off between bots. Copy one, paste it into a chat, and the bot picks up where the other left off. Nothing is shared with the server — hand-offs live in this workspace.');
    const notes = data.notes || [];
    if (notes.length === 0) { showState('empty', 'No hand-offs yet. Use /handoff in the chat, or the SanRemes: New Hand-off command, to save one.'); return; }
    notes.forEach((n) => {
      const c = card(n.title || 'Hand-off');
      c.appendChild(meta(['From ' + (n.fromBotName || n.fromBotId), n.toBotId ? 'To ' + n.toBotId : 'For any bot', n.createdAt].filter(Boolean).join(' · ')));
      if (n.summary) c.appendChild(para(n.summary.length > 300 ? n.summary.slice(0, 297) + '…' : n.summary));
      const actions = el('div', 'hub-actions');
      actions.appendChild(btn('Copy into chat', 'copyHandoff', { id: n.id }));
      actions.appendChild(btn('Delete', 'deleteHandoff', { id: n.id }, true, true));
      c.appendChild(actions);
      bodyEl.appendChild(c);
    });
  }

  function renderAudit(data) {
    head('Audit', 'Every auto-applied action from this panel, newest first. The desktop\\'s own activity log shows below it when the desktop replay exists.');
    const rows = data.rows || [];
    if (rows.length === 0) bodyEl.appendChild(para('No auto-applied actions yet. Edits and commands the panel applies on its own — in Build mode under Always allow or Full control — are logged here.'));
    rows.forEach((r) => {
      const c = card(r.label || r.action || 'Action');
      c.appendChild(meta([r.at, r.file || r.command || '', r.permissionMode ? 'Mode: ' + r.permissionMode : ''].filter(Boolean).join(' · ')));
      bodyEl.appendChild(c);
    });
    if (rows.length > 0) {
      const actions = el('div', 'hub-actions');
      actions.appendChild(btn('Clear log', 'clearAudit', {}, true, true));
      bodyEl.appendChild(actions);
    }
    const h = el('h2', null, 'Desktop activity');
    h.style.cssText = 'font-size:13px;margin:12px 0 8px;';
    bodyEl.appendChild(h);
    if (data.serverRows === undefined) {
      bodyEl.appendChild(para('The desktop activity log needs a newer desktop server — it appears here once the replay lands.'));
    } else {
      const serverRows = data.serverRows || [];
      if (serverRows.length === 0) bodyEl.appendChild(para('No desktop activity in this range.'));
      serverRows.forEach((r) => {
        const c = card(r.what || 'Activity');
        c.appendChild(meta([r.at, r.who, r.target, r.detail].filter(Boolean).join(' · ')));
        bodyEl.appendChild(c);
      });
    }
  }

  const RENDERERS = {
    approvals: renderApprovals, systems: renderSystems, 'needs-you': renderNeedsYou,
    apps: renderApps, image: renderImage, bots: renderBots, devbots: renderDevBots, memory: renderMemory,
    usage: renderUsage, vision: renderVision, video: renderVideo, jobs: renderJobs, computer: renderComputer,
    mcp: renderMcp, handoffs: renderHandoffs, audit: renderAudit,
  };

  function select(id, reload) {
    section = id;
    tabsEl.querySelectorAll('.hub-tab').forEach((t) => t.classList.toggle('on', t.dataset.section === id));
    if (reload) { showLoading(); post({ action: 'select', section: id }); }
  }

  tabsEl.addEventListener('click', (e) => {
    const tab = e.target.closest('.hub-tab');
    if (tab) select(tab.dataset.section, true);
  });

  window.addEventListener('message', (event) => {
    const m = event.data || {};
    if (m.type === 'hubState') {
      if (m.section && m.section !== section) return;
      bodyEl.textContent = '';
      if (m.status === 'ready' || m.status === 'empty') {
        const render = RENDERERS[section];
        if (render) render(m.data || {});
        else showState(m.status, m.message);
      } else {
        showState(m.status, m.message);
      }
    } else if (m.type === 'hubNotice') {
      const box = el('div', m.kind === 'error' ? 'hub-error' : 'hub-note', m.text);
      bodyEl.prepend(box);
    } else if (m.type === 'hubVisionImage') {
      visionName = m.name || '';
      select('vision', false);
      showLoading();
      post({ action: 'select', section: 'vision' });
    } else if (m.type === 'hubSelect') {
      select(m.section || 'approvals', true);
    }
  });

  select('approvals', false);
  vscode.postMessage({ type: 'hub', action: 'ready' });
</script>
</body>
</html>`;
}
