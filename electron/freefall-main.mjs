export const FREEFALL_ACCELERATOR = "Control+Shift+Space";
export const FREEFALL_STATUSES = Object.freeze(["idle", "listening", "thinking", "acting", "done", "error"]);
export const DEFAULT_TILE_PX = 64;

const clampInt = (value, min, max, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Push-to-talk as a toggle: one press starts listening, the next stops it. */
export function createPushToTalkToggle({ now = () => Date.now() } = {}) {
  let listening = false, presses = 0, changedAt = null;
  const state = () => ({ listening, presses, changedAt });
  return {
    state,
    press() {
      listening = !listening;
      presses += 1;
      changedAt = now();
      return state();
    },
    reset() {
      listening = false;
      changedAt = now();
      return state();
    },
  };
}

function tileGrid(width, height, tile) {
  return { cols: Math.ceil(width / tile), rows: Math.ceil(height / tile) };
}

/** One FNV-1a hash per tile over a BGRA/RGBA bitmap (Electron NativeImage.toBitmap() order). */
export function tileHashes(bitmap, width, height, { tile = DEFAULT_TILE_PX, bytesPerPixel = 4 } = {}) {
  const w = clampInt(width, 0, 16384, 0), h = clampInt(height, 0, 16384, 0);
  const size = clampInt(tile, 1, 4096, DEFAULT_TILE_PX);
  if (!bitmap || w === 0 || h === 0 || bitmap.length < w * h * bytesPerPixel) {
    throw new Error("tileHashes needs a bitmap of width*height*bytesPerPixel bytes");
  }
  const { cols, rows } = tileGrid(w, h, size);
  const hashes = new Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let hash = 0x811c9dc5;
      const x1 = Math.min(w, (col + 1) * size), y1 = Math.min(h, (row + 1) * size);
      for (let y = row * size; y < y1; y += 1) {
        let offset = (y * w + col * size) * bytesPerPixel;
        const end = (y * w + x1) * bytesPerPixel;
        for (; offset < end; offset += 1) {
          hash ^= bitmap[offset];
          hash = Math.imul(hash, 0x01000193);
        }
      }
      hashes[row * cols + col] = hash >>> 0;
    }
  }
  return { hashes, cols, rows, tile: size, width: w, height: h };
}

/** Tiles whose hash changed; a missing or reshaped previous frame counts every tile as changed. */
export function diffTileHashes(previous, next) {
  if (!next || !Array.isArray(next.hashes)) throw new Error("diffTileHashes needs the next frame's tile hashes");
  const sameShape = previous && Array.isArray(previous.hashes)
    && previous.width === next.width && previous.height === next.height
    && previous.tile === next.tile && previous.hashes.length === next.hashes.length;
  const changed = [];
  for (let index = 0; index < next.hashes.length; index += 1) {
    if (sameShape && previous.hashes[index] === next.hashes[index]) continue;
    const col = index % next.cols, row = Math.floor(index / next.cols);
    changed.push({
      index, col, row,
      x: col * next.tile, y: row * next.tile,
      width: Math.min(next.tile, next.width - col * next.tile),
      height: Math.min(next.tile, next.height - row * next.tile),
    });
  }
  const total = next.hashes.length;
  return { changed, changedCount: changed.length, total, ratio: total ? changed.length / total : 0, firstFrame: !sameShape };
}

export function diffFrames(previousBitmap, nextBitmap, width, height, options = {}) {
  const next = tileHashes(nextBitmap, width, height, options);
  const previous = previousBitmap ? tileHashes(previousBitmap, width, height, options) : null;
  return { ...diffTileHashes(previous, next), tiles: next };
}

const cleanText = (value, limit) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "");

/** Renderer input is untrusted: only a known status, short text and a finite rect reach the overlay. */
export function normalizeOverlayState(input, previous = {}) {
  const status = FREEFALL_STATUSES.includes(input?.status) ? input.status : (previous.status ?? "idle");
  const raw = input?.target;
  let target = previous.target ?? null;
  if (raw === null) target = null;
  else if (raw && typeof raw === "object") {
    const x = Number(raw.x), y = Number(raw.y), width = Number(raw.width), height = Number(raw.height);
    target = [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0
      ? { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), label: cleanText(raw.label, 80) }
      : null;
  }
  return {
    visible: typeof input?.visible === "boolean" ? input.visible : (previous.visible ?? false),
    status,
    text: input?.text === undefined ? (previous.text ?? "") : cleanText(input.text, 200),
    target,
  };
}

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function freefallOverlayHtml(state, origin = { x: 0, y: 0 }) {
  const view = normalizeOverlayState(state);
  const target = view.target;
  const box = target
    ? `<div id="target" style="left:${target.x - origin.x}px;top:${target.y - origin.y}px;width:${target.width}px;height:${target.height}px">${target.label ? `<span>${escapeHtml(target.label)}</span>` : ""}</div>`
    : "";
  const label = view.text || view.status;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>SanRemes Freefall</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;font:13px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;-webkit-user-select:none;user-select:none;pointer-events:none}
#status{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:8px 14px;border:1px solid #ffffff2e;border-radius:999px;background:#111111e6;color:#fcfcfc;white-space:nowrap}
#dot{width:9px;height:9px;border-radius:50%;background:#8a8a8a;flex:none}
body.listening #dot{background:#ff5667;animation:pulse 1.2s ease-out infinite}
body.thinking #dot,body.acting #dot{background:#1084fe}
body.done #dot{background:#34c759}body.error #dot{background:#ff9800}
#target{position:absolute;border:2px solid #1084fe;border-radius:6px;box-shadow:0 0 0 2px #1084fe33}
#target span{position:absolute;left:-2px;top:-24px;padding:2px 8px;border-radius:6px;background:#1084fe;color:#fff;font-size:11px;white-space:nowrap}
@keyframes pulse{from{box-shadow:0 0 0 0 #ff566780}to{box-shadow:0 0 0 10px #ff566700}}
@media (prefers-reduced-motion: reduce){body.listening #dot{animation:none}}
</style></head><body class="${view.status}">${box}<div id="status" role="status"><span id="dot"></span><span>${escapeHtml(label)}</span></div></body></html>`;
}

export const freefallOverlayDataUrl = (state, origin) =>
  `data:text/html;charset=utf-8,${encodeURIComponent(freefallOverlayHtml(state, origin))}`;

/**
 * Freefall's desktop layer: the Ctrl+Shift+Space push-to-talk toggle, the click-through companion overlay and
 * screen capture with a tile-hash diff against the previous capture. Dependencies are injected (talk-main.mjs's
 * pattern) so the pure logic above runs under plain node. IPC answers only the local UI via `localOnly`.
 */
export function installFreefall({ ipcMain, localOnly, BrowserWindow, screen, desktopCapturer, globalShortcut, log = () => {}, now = () => Date.now() }) {
  const toggle = createPushToTalkToggle({ now });
  let overlay = null, overlayState = normalizeOverlayState({ visible: false, status: "idle" });
  let enabled = true, registered = false, taken = false, started = false;
  let previousTiles = null;

  const hotkeyState = () => ({ accelerator: FREEFALL_ACCELERATOR, enabled, registered, taken, ...toggle.state() });
  const live = (win) => win && !win.isDestroyed();

  const broadcast = (channel, payload) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win !== overlay && live(win)) win.webContents.send(channel, payload);
    }
  };

  function renderOverlay() {
    if (!overlayState.visible) {
      if (live(overlay)) overlay.hide();
      return overlayState;
    }
    const display = screen.getPrimaryDisplay();
    if (!live(overlay)) {
      overlay = new BrowserWindow({
        ...display.bounds,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        focusable: false,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        show: false,
        hiddenInMissionControl: true,
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
      });
      overlay.excludedFromShownWindowsMenu = true;
      overlay.setAlwaysOnTop(true, "screen-saver");
      // Electron: forward keeps mouse-move reaching the page under a click-through window.
      overlay.setIgnoreMouseEvents(true, { forward: true });
      overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
      overlay.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      overlay.webContents.on("will-navigate", (event) => event.preventDefault());
      overlay.on("closed", () => { overlay = null; });
    } else {
      overlay.setBounds(display.bounds);
    }
    overlay.loadURL(freefallOverlayDataUrl(overlayState, display.bounds)).catch((error) => log(`freefall overlay failed: ${error?.message ?? error}`));
    overlay.showInactive();
    return overlayState;
  }

  function press() {
    const state = toggle.press();
    overlayState = normalizeOverlayState(
      { visible: true, status: state.listening ? "listening" : "idle", text: state.listening ? "Listening…" : "" },
      overlayState,
    );
    renderOverlay();
    broadcast("freefall:push-to-talk", { ...state, accelerator: FREEFALL_ACCELERATOR });
    return hotkeyState();
  }

  function applyHotkey() {
    if (registered) globalShortcut.unregister(FREEFALL_ACCELERATOR);
    registered = false;
    taken = false;
    if (!started || !enabled) return;
    // Electron: register returns false when another app (or this app's talk key) already holds the accelerator.
    registered = globalShortcut.register(FREEFALL_ACCELERATOR, () => {
      try { press(); } catch (error) { log(`freefall hotkey failed: ${error?.message ?? error}`); }
    });
    taken = !registered;
    if (taken) log(`freefall hotkey ${FREEFALL_ACCELERATOR} is already taken`);
  }

  async function capture(options = {}) {
    const width = clampInt(options?.width, 320, 2560, 1280);
    const height = clampInt(options?.height, 240, 1600, 800);
    const tile = clampInt(options?.tile, 16, 256, DEFAULT_TILE_PX);
    const wasVisible = live(overlay) && overlay.isVisible();
    if (wasVisible) overlay.hide();
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width, height } });
      const source = sources[0];
      if (!source) return null;
      const size = source.thumbnail.getSize();
      const tiles = tileHashes(source.thumbnail.toBitmap(), size.width, size.height, { tile });
      const diff = diffTileHashes(previousTiles, tiles);
      previousTiles = tiles;
      return {
        sourceId: source.id,
        displayId: source.display_id ?? null,
        name: source.name,
        width: size.width,
        height: size.height,
        capturedAt: now(),
        ...(options?.includeImage === false ? {} : { dataUrl: source.thumbnail.toDataURL() }),
        tiles: { cols: tiles.cols, rows: tiles.rows, tile: tiles.tile },
        diff,
      };
    } finally {
      if (wasVisible && overlayState.visible) renderOverlay();
    }
  }

  ipcMain.handle("freefall:overlay", localOnly("freefall:overlay", (_event, input) => {
    overlayState = normalizeOverlayState(input && typeof input === "object" ? input : {}, overlayState);
    return renderOverlay();
  }));
  ipcMain.handle("freefall:capture", localOnly("freefall:capture", (_event, options) =>
    capture(options && typeof options === "object" ? options : {})));
  ipcMain.handle("freefall:hotkey", localOnly("freefall:hotkey", (_event, input) => {
    if (input?.action === "toggle") return press();
    if (typeof input?.enabled === "boolean") {
      enabled = input.enabled;
      applyHotkey();
    }
    return hotkeyState();
  }));

  return {
    /** Call once the app is ready: globalShortcut registration before that throws in Electron. */
    start() {
      if (started) return hotkeyState();
      started = true;
      applyHotkey();
      return hotkeyState();
    },
    press,
    capture,
    state: () => ({ hotkey: hotkeyState(), overlay: overlayState }),
    close() {
      started = false;
      applyHotkey();
      if (live(overlay)) overlay.destroy();
      overlay = null;
      previousTiles = null;
    },
  };
}
