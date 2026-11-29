/** The chat panel's HTML. Message text is rendered with textContent only, never
 * innerHTML, so a bot reply cannot inject markup into the panel. Icons are the
 * extension's own Lucide files, inlined by the provider. The composer bar
 * carries the work-mode picker (Chat / Plan / Build) and the model picker
 * (one dropdown, grouped by provider, showing each provider's status), so
 * the person never has to hunt for a command or a header icon to change
 * what answers. */

import { SHARED_CSS } from "./design";

export function chatHtml(icons: Record<string, string>, nonce: string, cspSource: string): string {
  const icon = (name: string): string => icons[name] ?? "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${cspSource};">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; padding: 0; }
  body {
    display: flex; flex-direction: column; overflow: hidden;
    background: var(--vscode-sideBar-background);
    color: var(--vscode-sideBar-foreground);
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
  }
  header {
    display: flex; align-items: center; gap: 4px; padding: 8px 10px;
    border-bottom: 1px solid var(--vscode-sideBar-border);
  }
  header .title { font-weight: 600; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  header svg { width: 16px; height: 16px; flex: none; }
  .mode-label { font-size: 11px; font-weight: 600; color: var(--vscode-descriptionForeground); flex: none; }
  .chat-mode-btn {
    flex: none; border: 1px solid var(--vscode-sideBar-border); border-radius: 4px;
    background: transparent; color: var(--vscode-sideBar-foreground);
    font-family: inherit; font-size: 11px; font-weight: 600; padding: 2px 7px; cursor: pointer;
  }
  .chat-mode-btn:hover { background: var(--vscode-toolbar-hoverBackground); }
  .chat-mode-btn .seg { opacity: 0.55; }
  .chat-mode-btn .seg.on { opacity: 1; }
  .mode-btn.warn { color: var(--vscode-testing-iconFailed); }
  .warn-strip {
    display: none; padding: 6px 10px; font-size: 11px; line-height: 1.4;
    color: var(--vscode-errorForeground); background: var(--vscode-inputValidation-errorBackground);
    border-bottom: 1px solid var(--vscode-inputValidation-errorBorder, transparent);
  }
  .warn-strip.on { display: block; }
  .warn-strip button {
    border: none; background: none; color: inherit; font: inherit; font-weight: 600;
    text-decoration: underline; cursor: pointer; padding: 0;
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--vscode-charts-gray); }
  .dot.ok { background: var(--vscode-testing-iconPassed); }
  .dot.working { background: var(--vscode-charts-yellow); }
  .dot.error { background: var(--vscode-testing-iconFailed); }
  .icon-btn {
    display: inline-flex; align-items: center; justify-content: center;
    width: 26px; height: 26px; padding: 0; border: none; border-radius: 4px;
    background: transparent; color: var(--vscode-sideBar-foreground); cursor: pointer;
  }
  .icon-btn:hover { background: var(--vscode-toolbar-hoverBackground); }
  .icon-btn:disabled { opacity: 0.4; cursor: default; }
  .icon-btn.active { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-charts-blue); }
  .icon-btn svg { width: 16px; height: 16px; }
  #status {
    padding: 6px 10px; font-size: 12px; color: var(--vscode-descriptionForeground);
    border-bottom: 1px solid var(--vscode-sideBar-border);
  }
  #status:empty { display: none; }
  #messages { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 10px; }
  .msg { max-width: 100%; }
  .msg .who { display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; margin-bottom: 3px; color: var(--vscode-descriptionForeground); }
  .msg .who svg { width: 13px; height: 13px; }
  .msg .text { white-space: pre-wrap; word-break: break-word; line-height: 1.45; }
  .msg.user .text { background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, transparent); border-radius: 6px; padding: 7px 9px; }
  .msg.notice .text { color: var(--vscode-descriptionForeground); font-size: 12px; border-left: 2px solid var(--vscode-charts-yellow); padding-left: 8px; }
  .msg.error .text { color: var(--vscode-errorForeground); font-size: 12px; border-left: 2px solid var(--vscode-testing-iconFailed); padding-left: 8px; }
  .msg .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .frames { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
  .frames img { max-width: 100%; border-radius: 4px; border: 1px solid var(--vscode-sideBar-border); }
  .frames figcaption { font-size: 11px; color: var(--vscode-descriptionForeground); }
  .action-btn {
    border: 1px solid var(--vscode-button-border, transparent); border-radius: 4px;
    background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground);
    font-family: inherit; font-size: 11px; padding: 3px 9px; cursor: pointer;
  }
  .action-btn:hover { background: var(--vscode-button-secondaryHoverBackground); }
  .action-btn:disabled { opacity: 0.4; cursor: default; }
  .panel { margin: auto 0; padding: 16px 12px; text-align: center; color: var(--vscode-descriptionForeground); }
  .panel h2 { font-size: 13px; color: var(--vscode-sideBar-foreground); margin: 0 0 6px; }
  .panel p { font-size: 12px; line-height: 1.5; margin: 0 0 12px; }
  .panel .row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
  .setup-section { margin-bottom: 14px; }
  .setup-section + .setup-section { border-top: 1px solid var(--vscode-sideBar-border); padding-top: 12px; }
  .setup-section h3 { font-size: 12px; color: var(--vscode-sideBar-foreground); margin: 0 0 6px; }
  .btn {
    border: 1px solid var(--vscode-button-border, transparent); border-radius: 4px;
    background: var(--vscode-button-background); color: var(--vscode-button-foreground);
    font-family: inherit; font-size: 12px; padding: 5px 12px; cursor: pointer;
  }
  .btn:hover { background: var(--vscode-button-hoverBackground); }
  .btn.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .btn.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
  #providerSetup {
    padding: 8px 10px; border-top: 1px solid var(--vscode-sideBar-border);
    background: var(--vscode-input-background);
  }
  #providerSetup[hidden] { display: none; }
  #providerSetup .setup-title { font-size: 12px; font-weight: 600; margin-bottom: 3px; }
  #providerSetup .setup-text { font-size: 12px; color: var(--vscode-descriptionForeground); line-height: 1.5; margin-bottom: 6px; }
  #providerSetup .setup-row { display: flex; gap: 6px; align-items: center; }
  #providerSetup input {
    flex: 1; min-width: 0; padding: 5px 8px;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px;
    font-family: inherit; font-size: var(--vscode-font-size);
  }
  #providerSetup input:focus { outline: 1px solid var(--vscode-focusBorder); }
  #composer {
    display: flex; flex-direction: column; gap: 6px; padding: 8px 10px;
    border-top: 1px solid var(--vscode-sideBar-border);
  }
  #composerBar { display: flex; gap: 6px; align-items: center; }
  #composerBar select {
    min-width: 0; padding: 3px 4px; border-radius: 4px;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, transparent);
    font-family: inherit; font-size: 12px;
  }
  #composerBar select:focus { outline: 1px solid var(--vscode-focusBorder); }
  #workModeSelect { flex: none; max-width: 96px; }
  #modelSelect { flex: 1; }
  #botModeLabel {
    flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: 12px; color: var(--vscode-descriptionForeground);
  }
  #composerRow { display: flex; gap: 6px; align-items: flex-end; }
  #composer textarea {
    flex: 1; resize: none; min-height: 28px; max-height: 120px; padding: 5px 8px;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 4px;
    font-family: inherit; font-size: var(--vscode-font-size);
  }
  #composer textarea:focus { outline: 1px solid var(--vscode-focusBorder); }
  #composer textarea:disabled { opacity: 0.5; }
  #sendBtn {
    display: inline-flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border: none; border-radius: 4px; flex: none;
    background: var(--vscode-button-background); color: var(--vscode-button-foreground); cursor: pointer;
  }
  #sendBtn:hover { background: var(--vscode-button-hoverBackground); }
  #sendBtn:disabled { opacity: 0.4; cursor: default; }
  #sendBtn svg { width: 15px; height: 15px; }
  .spin { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  ${SHARED_CSS}
</style>
</head>
<body>
<header>
  <span class="dot" id="dot"></span>
  <span class="title">SanRemes</span>
  <button class="chat-mode-btn" id="chatModeBtn" title="Chat mode: Bot API (desktop app) or Direct (API key) — click to switch"><span class="seg on" data-mode="bot">Bot API</span><span class="seg-sep"> / </span><span class="seg" data-mode="direct">Direct</span></button>
  <button class="icon-btn mode-btn" id="modeBtn" title="Permission mode: what the panel may do without asking">${icon("shield")}</button>
  <span class="mode-label" id="modeLabel">Ask</span>
  <button class="icon-btn" id="docBtn" title="Make a document from this chat (PDF or Word)">${icon("file-text")}</button>
  <button class="icon-btn" id="videoBtn" title="Analyse a video">${icon("video")}</button>
  <button class="icon-btn" id="historyBtn" title="Earlier chats">${icon("history")}</button>
  <button class="icon-btn" id="attachBtn" title="Attach a file (@-mention)">${icon("paperclip")}</button>
  <button class="icon-btn" id="problemsBtn" title="Attach Problems panel diagnostics">${icon("bug")}</button>
  <button class="icon-btn" id="newBtn" title="New chat">${icon("plus")}</button>
  <button class="icon-btn" id="retryBtn" title="Retry connection">${icon("refresh-cw")}</button>
  <button class="icon-btn" id="keyBtn" title="Set Bot API key">${icon("key-round")}</button>
</header>
<div id="warnStrip" class="warn-strip">Full control is on — edits and commands run without asking. Dangerous commands still ask. <button id="warnModeBtn">Back to Ask</button></div>
<div id="status"></div>
<div id="messages"></div>
<div id="providerSetup" hidden>
  <div id="keyForm" hidden>
    <div class="setup-title" id="keyFormTitle">Add your API key</div>
    <div class="setup-text" id="keyFormText"></div>
    <div class="setup-row">
      <input id="keyInput" type="password" placeholder="Paste the API key…" aria-label="API key">
      <button class="btn" id="keySaveBtn">Save key</button>
      <button class="btn secondary" id="keyCancelBtn">Cancel</button>
    </div>
  </div>
  <div id="copilotSetup" hidden>
    <div class="setup-title">Sign in with GitHub Copilot</div>
    <div class="setup-text" id="copilotSetupText"></div>
    <div class="setup-row">
      <button class="btn" id="copilotInstallBtn">Install Copilot Chat</button>
      <button class="btn secondary" id="copilotCheckBtn">Check again</button>
    </div>
  </div>
</div>
<div id="composer">
  <div id="composerBar">
    <select id="workModeSelect" title="Chat answers only · Plan plans first, changes nothing · Build builds behind the permission mode" aria-label="Work mode">
      <option value="chat">Chat</option>
      <option value="plan">Plan</option>
      <option value="build" selected>Build</option>
    </select>
    <select id="modelSelect" title="Model — grouped by provider; each group shows whether its key is set" aria-label="Model"></select>
    <span id="botModeLabel" hidden>Bot API — the model is the bot's setting in the desktop app</span>
  </div>
  <div id="composerRow">
    <textarea id="input" rows="1" placeholder="Message your bot… (@file, /help)" aria-label="Message your bot"></textarea>
    <button id="sendBtn" title="Send">${icon("send")}</button>
  </div>
</div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const messagesEl = document.getElementById('messages');
  const inputEl = document.getElementById('input');
  const sendBtn = document.getElementById('sendBtn');
  const statusEl = document.getElementById('status');
  const dotEl = document.getElementById('dot');
  const modeBtn = document.getElementById('modeBtn');
  const modeLabel = document.getElementById('modeLabel');
  const warnStrip = document.getElementById('warnStrip');
  const chatModeBtn = document.getElementById('chatModeBtn');
  const keyBtn = document.getElementById('keyBtn');
  const workModeSelect = document.getElementById('workModeSelect');
  const modelSelect = document.getElementById('modelSelect');
  const botModeLabel = document.getElementById('botModeLabel');
  const providerSetupEl = document.getElementById('providerSetup');
  const keyFormEl = document.getElementById('keyForm');
  const keyFormTitle = document.getElementById('keyFormTitle');
  const keyFormText = document.getElementById('keyFormText');
  const keyInput = document.getElementById('keyInput');
  const copilotSetupEl = document.getElementById('copilotSetup');
  const copilotSetupText = document.getElementById('copilotSetupText');
  let chatMode = 'bot';
  let workMode = 'build';
  let keyProvider = null;
  const ICONS = ${JSON.stringify({ bot: icon("bot"), alert: icon("triangle-alert"), send: icon("send") })};
  const WORK_MODE_PLACEHOLDERS = {
    chat: 'Ask anything… (nothing changes, nothing runs)',
    plan: 'Plan with your bot… (no edits until you approve)',
    build: 'Message your bot… (@file, /help)'
  };

  function renderText(el, text) {
    el.textContent = '';
    const lines = String(text).split('\\n');
    lines.forEach((line, i) => {
      if (i > 0) el.appendChild(document.createElement('br'));
      el.appendChild(document.createTextNode(line));
    });
  }

  function addMessage(role, text, actions) {
    const wrap = document.createElement('div');
    wrap.className = 'msg ' + role;
    const who = document.createElement('div');
    who.className = 'who';
    if (role === 'bot') {
      who.innerHTML = ICONS.bot;
      who.appendChild(document.createTextNode('SanRemes'));
    } else if (role === 'user') {
      who.appendChild(document.createTextNode('You'));
    } else {
      who.innerHTML = ICONS.alert;
      who.appendChild(document.createTextNode(role === 'error' ? 'Error' : 'Note'));
    }
    const body = document.createElement('div');
    body.className = 'text';
    renderText(body, text);
    wrap.appendChild(who);
    wrap.appendChild(body);
    (actions || []).forEach((action) => {
      const row = wrap.querySelector('.actions') || (() => {
        const r = document.createElement('div');
        r.className = 'actions';
        wrap.appendChild(r);
        return r;
      })();
      const btn = document.createElement('button');
      btn.className = 'action-btn';
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        btn.disabled = true;
        vscode.postMessage({ type: 'action', id: action.id });
      });
      row.appendChild(btn);
    });
    messagesEl.appendChild(wrap);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function postCommand(command, arg) {
    const msg = { type: 'command', command };
    if (arg !== undefined) msg.arg = arg;
    vscode.postMessage(msg);
  }

  function setupButton(label, command, arg, secondary) {
    const btn = document.createElement('button');
    btn.className = 'btn' + (secondary ? ' secondary' : '');
    btn.textContent = label;
    btn.addEventListener('click', () => postCommand(command, arg));
    return btn;
  }

  function showSetupPanel() {
    messagesEl.textContent = '';
    const panel = document.createElement('div');
    panel.className = 'panel';
    const h = document.createElement('h2');
    h.textContent = 'Set up SanRemes chat';
    panel.appendChild(h);
    const botSection = document.createElement('div');
    botSection.className = 'setup-section';
    const botH = document.createElement('h3');
    botH.textContent = 'Bot API — desktop app';
    const botP = document.createElement('p');
    botP.textContent = 'Chat with a bot on your laptop: open the bot\\'s settings, open its Bot API card, mint a key, turn acts-as-owner on, and copy the bot ID shown there.';
    const botRow = document.createElement('div');
    botRow.className = 'row';
    botRow.appendChild(setupButton('Set Bot API key', 'sanremes.setApiKey'));
    botRow.appendChild(setupButton('Set bot ID', 'sanremes.setBotId', undefined, true));
    botSection.appendChild(botH);
    botSection.appendChild(botP);
    botSection.appendChild(botRow);
    panel.appendChild(botSection);
    const directSection = document.createElement('div');
    directSection.className = 'setup-section';
    const directH = document.createElement('h3');
    directH.textContent = 'Direct — API key, no desktop app';
    const directP = document.createElement('p');
    directP.textContent = 'Chat straight with Groq, Gemini, OpenAI, Claude, DeepSeek, xAI Grok, Mistral or GitHub Copilot. Pick a provider and set its key — Copilot signs in with GitHub instead. No desktop app, no bot setup.';
    const directRow = document.createElement('div');
    directRow.className = 'row';
    for (const entry of [
      ['Groq', 'groq'], ['Google Gemini', 'gemini'], ['OpenAI', 'openai'], ['Claude', 'anthropic'],
      ['DeepSeek', 'deepseek'], ['xAI Grok', 'xai'], ['Mistral', 'mistral'], ['GitHub Copilot', 'copilot'],
    ]) {
      directRow.appendChild(setupButton(entry[0], 'sanremes.setupDirect', entry[1], entry[1] === 'copilot'));
    }
    directSection.appendChild(directH);
    directSection.appendChild(directP);
    directSection.appendChild(directRow);
    panel.appendChild(directSection);
    messagesEl.appendChild(panel);
    setComposerEnabled(false);
  }

  function showPanel(kind, title, text, buttons) {
    messagesEl.textContent = '';
    const panel = document.createElement('div');
    panel.className = 'panel';
    const h = document.createElement('h2');
    h.textContent = title;
    const p = document.createElement('p');
    p.textContent = text;
    panel.appendChild(h);
    panel.appendChild(p);
    const row = document.createElement('div');
    row.className = 'row';
    (buttons || []).forEach((b) => {
      const btn = document.createElement('button');
      btn.className = 'btn' + (b.secondary ? ' secondary' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', () => postCommand(b.command, b.arg));
      row.appendChild(btn);
    });
    panel.appendChild(row);
    messagesEl.appendChild(panel);
    setComposerEnabled(false);
  }

  function setComposerEnabled(enabled) {
    inputEl.disabled = !enabled;
    sendBtn.disabled = !enabled;
    if (enabled) inputEl.focus();
  }

  function setWorkModeUI(mode) {
    workMode = mode || 'build';
    workModeSelect.value = workMode;
    inputEl.placeholder = WORK_MODE_PLACEHOLDERS[workMode] || WORK_MODE_PLACEHOLDERS.build;
  }

  function setMode(mode, label) {
    modeLabel.textContent = label || mode;
    modeBtn.classList.toggle('warn', mode === 'full');
    warnStrip.classList.toggle('on', mode === 'full');
  }

  function setModelPicker(groups, selected) {
    modelSelect.textContent = '';
    for (const group of groups || []) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = group.label + (group.status ? ' — ' + group.status : '');
      for (const model of group.models || []) {
        const option = document.createElement('option');
        option.value = group.id + ':' + model.id;
        option.textContent = model.label || model.id;
        optgroup.appendChild(option);
      }
      modelSelect.appendChild(optgroup);
    }
    if (selected) modelSelect.value = selected;
  }

  function hideProviderSetup() {
    providerSetupEl.hidden = true;
    keyFormEl.hidden = true;
    copilotSetupEl.hidden = true;
    keyProvider = null;
    keyInput.value = '';
  }

  function showKeyForm(provider, label, keyUrl) {
    keyProvider = provider;
    keyFormTitle.textContent = 'Add your ' + label + ' API key';
    keyFormText.textContent = 'Get one at ' + keyUrl + ' — it is stored in VS Code\\'s SecretStorage, never in a file.';
    keyInput.value = '';
    keyFormEl.hidden = false;
    copilotSetupEl.hidden = true;
    providerSetupEl.hidden = false;
    keyInput.focus();
  }

  function showCopilotSetup(text) {
    copilotSetupText.textContent = text || 'No Copilot model is available. Install the GitHub Copilot Chat extension and sign in with GitHub.';
    keyFormEl.hidden = true;
    copilotSetupEl.hidden = false;
    providerSetupEl.hidden = false;
  }

  function showFrames(file, frames) {
    const wrap = document.createElement('div');
    wrap.className = 'msg notice';
    const who = document.createElement('div');
    who.className = 'who';
    who.innerHTML = ICONS.alert;
    who.appendChild(document.createTextNode('Keyframes from ' + file));
    wrap.appendChild(who);
    const grid = document.createElement('div');
    grid.className = 'frames';
    (frames || []).forEach((frame) => {
      const figure = document.createElement('figure');
      figure.style.margin = '0';
      const img = document.createElement('img');
      img.src = frame.uri;
      img.alt = 'Keyframe at ' + frame.at + 's';
      const caption = document.createElement('figcaption');
      caption.textContent = frame.at + 's into the video';
      figure.appendChild(img);
      figure.appendChild(caption);
      grid.appendChild(figure);
    });
    wrap.appendChild(grid);
    messagesEl.appendChild(wrap);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function send() {
    const text = inputEl.value.trim();
    if (!text) return;
    inputEl.value = '';
    vscode.postMessage({ type: 'send', text });
  }

  sendBtn.addEventListener('click', send);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  workModeSelect.addEventListener('change', () => vscode.postMessage({ type: 'setWorkMode', mode: workModeSelect.value }));
  modelSelect.addEventListener('change', () => vscode.postMessage({ type: 'pickModel', value: modelSelect.value }));
  document.getElementById('keySaveBtn').addEventListener('click', () => {
    const key = keyInput.value.trim();
    if (!key || !keyProvider) return;
    vscode.postMessage({ type: 'saveKey', provider: keyProvider, key });
    keyInput.value = '';
  });
  keyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('keySaveBtn').click(); }
  });
  document.getElementById('keyCancelBtn').addEventListener('click', () => {
    hideProviderSetup();
    vscode.postMessage({ type: 'cancelKey' });
  });
  document.getElementById('copilotInstallBtn').addEventListener('click', () => postCommand('sanremes.openCopilotChat'));
  document.getElementById('copilotCheckBtn').addEventListener('click', () => postCommand('sanremes.testDirectConnection'));
  modeBtn.addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.setPermissionMode' }));
  document.getElementById('docBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.makeDocument' }));
  document.getElementById('videoBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.analyseVideo' }));
  document.getElementById('warnModeBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.setPermissionMode' }));
  document.getElementById('historyBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.showHistory' }));
  document.getElementById('attachBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.attachFile' }));
  document.getElementById('problemsBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.attachProblems' }));
  document.getElementById('newBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.newChat' }));
  document.getElementById('retryBtn').addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.retryConnection' }));
  chatModeBtn.addEventListener('click', () => vscode.postMessage({ type: 'command', command: 'sanremes.switchChatMode' }));
  keyBtn.addEventListener('click', () => vscode.postMessage({ type: 'command', command: chatMode === 'direct' ? 'sanremes.setDirectKey' : 'sanremes.setApiKey' }));

  window.addEventListener('message', (event) => {
    const m = event.data || {};
    if (m.type === 'restore') {
      messagesEl.textContent = '';
      (m.entries || []).forEach((e) => addMessage(e.role, e.text, e.actions));
      setComposerEnabled(!!m.composerEnabled);
    } else if (m.type === 'append') {
      addMessage(m.role, m.text, m.actions);
    } else if (m.type === 'setStatus') {
      statusEl.textContent = m.text || '';
      dotEl.className = 'dot' + (m.kind ? ' ' + m.kind : '');
    } else if (m.type === 'setBusy') {
      setComposerEnabled(!m.busy);
      document.getElementById('retryBtn').classList.toggle('spin', !!m.busy);
    } else if (m.type === 'setWorkMode') {
      setWorkModeUI(m.mode);
    } else if (m.type === 'setModelPicker') {
      setModelPicker(m.groups, m.selected);
    } else if (m.type === 'setMode') {
      setMode(m.mode, m.label);
    } else if (m.type === 'setChatMode') {
      chatMode = m.mode || 'bot';
      chatModeBtn.querySelectorAll('.seg').forEach((s) => s.classList.toggle('on', s.dataset.mode === chatMode));
      chatModeBtn.title = 'Chat mode: ' + (m.label || 'Bot API / Direct') + ' — click to switch';
      keyBtn.title = chatMode === 'direct' ? 'Set Direct API key' : 'Set Bot API key';
      modelSelect.hidden = chatMode !== 'direct';
      botModeLabel.hidden = chatMode === 'direct';
    } else if (m.type === 'showDirectSetup') {
      showPanel('direct', m.title || 'Set up Direct chat', m.text || '', m.buttons || []);
    } else if (m.type === 'showKeyForm') {
      showKeyForm(m.provider, m.label, m.keyUrl);
    } else if (m.type === 'showCopilotSetup') {
      showCopilotSetup(m.text);
    } else if (m.type === 'hideProviderSetup') {
      hideProviderSetup();
    } else if (m.type === 'showFrames') {
      showFrames(m.file, m.frames);
    } else if (m.type === 'insertText') {
      inputEl.value = (inputEl.value + (inputEl.value && !inputEl.value.endsWith(' ') ? ' ' : '') + m.text);
      inputEl.focus();
    } else if (m.type === 'showSetup') {
      showSetupPanel();
    } else if (m.type === 'showOffline') {
      showPanel('offline', 'SanRemes isn\\'t running', 'The Bot API did not answer on this machine. Open the SanRemes desktop app, or run pnpm sanremes serve from the repo, then retry.', [
        { label: 'Retry connection', command: 'sanremes.retryConnection' },
      ]);
    } else if (m.type === 'showEmpty') {
      messagesEl.textContent = '';
      const panel = document.createElement('div');
      panel.className = 'panel';
      const h = document.createElement('h2');
      h.textContent = m.mode === 'direct' ? 'Chat directly with ' + (m.providerLabel || 'your provider') : 'Chat with your bot';
      const p = document.createElement('p');
      p.textContent = m.mode === 'direct'
        ? 'Pick a model below — the list shows which providers have a key. Mention files with @path, attach the open file and selection automatically, or use Plan to plan before building.'
        : 'Messages go to the bot on your laptop. Mention files with @path, attach the open file and selection automatically, or use Plan to plan before building. Long answers can take a minute; approvals are answered in the desktop app.';
      panel.appendChild(h);
      panel.appendChild(p);
      messagesEl.appendChild(panel);
      setComposerEnabled(true);
    }
  });

  vscode.postMessage({ type: 'ready' });
</script>
</body>
</html>`;
}
