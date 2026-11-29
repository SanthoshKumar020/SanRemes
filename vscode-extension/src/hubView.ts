/** The Hub view: one tabbed panel for three local sections. This module
 * never imports "vscode", so plain-Node tests can render it. The host
 * (hub.ts) loads each section locally and posts {type:'hubState'} — the
 * panel renders with textContent only, so stored data cannot inject
 * markup. */

import { SHARED_CSS } from "./design";

export interface HubSection {
  id: string;
  label: string;
  icon: string;
  blurb: string;
}

export const HUB_SECTIONS: HubSection[] = [
  { id: "devbots", label: "Dev bots", icon: "code", blurb: "Development bots built into the extension — pick one and chat with it. No desktop needed." },
  { id: "handoffs", label: "Hand-offs", icon: "message-square", blurb: "Chats handed off between bots. Copy one into the chat to pick it up." },
  { id: "audit", label: "Audit", icon: "activity", blurb: "Auto-applied edits, shell runs and checkpoint restores from this panel." },
];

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
  let section = 'devbots';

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

  function showLoading() {
    bodyEl.textContent = '';
    bodyEl.appendChild(el('div', 'hub-loading', 'Loading…'));
  }
  function showState(status, message) {
    bodyEl.textContent = '';
    const wrap = el('div');
    if (status === 'error') {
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
    head('Audit', 'Every auto-applied action from this panel, newest first.');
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
  }

  const RENDERERS = {
    devbots: renderDevBots, handoffs: renderHandoffs, audit: renderAudit,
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
    } else if (m.type === 'hubSelect') {
      select(m.section || 'devbots', true);
    }
  });

  select('devbots', false);
  vscode.postMessage({ type: 'hub', action: 'ready' });
</script>
</body>
</html>`;
}
