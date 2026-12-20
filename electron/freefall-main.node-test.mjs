import assert from "node:assert/strict";
import test from "node:test";
import {
  FREEFALL_ACCELERATOR,
  createPushToTalkToggle,
  diffFrames,
  diffTileHashes,
  freefallOverlayDataUrl,
  freefallOverlayHtml,
  installFreefall,
  normalizeOverlayState,
  tileHashes,
} from "./freefall-main.mjs";

const frame = (width, height, fill = 0) => Buffer.alloc(width * height * 4, fill);
const paint = (bitmap, width, x, y, value) => { bitmap[(y * width + x) * 4] = value; };

test("push-to-talk toggles listening on each press", () => {
  let tick = 0;
  const toggle = createPushToTalkToggle({ now: () => ++tick });
  assert.deepEqual(toggle.state(), { listening: false, presses: 0, changedAt: null });
  assert.deepEqual(toggle.press(), { listening: true, presses: 1, changedAt: 1 });
  assert.deepEqual(toggle.press(), { listening: false, presses: 2, changedAt: 2 });
  toggle.press();
  assert.equal(toggle.reset().listening, false);
});

test("identical frames diff to no changed tiles", () => {
  const a = frame(128, 128, 7), b = frame(128, 128, 7);
  const diff = diffFrames(a, b, 128, 128, { tile: 64 });
  assert.equal(diff.total, 4);
  assert.equal(diff.changedCount, 0);
  assert.equal(diff.ratio, 0);
  assert.equal(diff.firstFrame, false);
});

test("one changed pixel marks only its tile, with edge tiles clipped", () => {
  const before = frame(100, 70);
  const after = frame(100, 70);
  paint(after, 100, 99, 69, 255);
  const diff = diffFrames(before, after, 100, 70, { tile: 64 });
  assert.equal(diff.total, 4);
  assert.deepEqual(diff.changed, [{ index: 3, col: 1, row: 1, x: 64, y: 64, width: 36, height: 6 }]);
  assert.equal(diff.ratio, 0.25);
});

test("a first frame and a reshaped frame count every tile as changed", () => {
  const first = diffFrames(null, frame(64, 64), 64, 64, { tile: 64 });
  assert.equal(first.firstFrame, true);
  assert.equal(first.changedCount, 1);
  const small = tileHashes(frame(64, 64), 64, 64, { tile: 64 });
  const big = tileHashes(frame(128, 64), 128, 64, { tile: 64 });
  const reshaped = diffTileHashes(small, big);
  assert.equal(reshaped.firstFrame, true);
  assert.equal(reshaped.changedCount, 2);
});

test("tileHashes rejects a short bitmap", () => {
  assert.throws(() => tileHashes(Buffer.alloc(8), 64, 64), /bitmap/);
});

test("overlay state keeps only a known status, short text and a finite rect", () => {
  const state = normalizeOverlayState({
    visible: true, status: "bogus", text: `  ${"x".repeat(300)}  `,
    target: { x: 10.4, y: -5, width: 100, height: 40, label: " Save " },
  });
  assert.equal(state.status, "idle");
  assert.equal(state.text.length, 200);
  assert.deepEqual(state.target, { x: 10, y: -5, width: 100, height: 40, label: "Save" });
  assert.equal(normalizeOverlayState({ target: { x: NaN, y: 0, width: 10, height: 10 } }).target, null);
  assert.equal(normalizeOverlayState({ target: null }, state).target, null);
  assert.deepEqual(normalizeOverlayState({}, state), state);
});

test("overlay html escapes text and offsets the target by the display origin", () => {
  const html = freefallOverlayHtml(
    { visible: true, status: "acting", text: "<script>alert(1)</script>", target: { x: 210, y: 120, width: 80, height: 30, label: "<Save>" } },
    { x: 200, y: 100 },
  );
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("left:10px;top:20px;width:80px;height:30px"));
  assert.ok(freefallOverlayDataUrl({ status: "idle" }).startsWith("data:text/html;charset=utf-8,"));
});

function fakeElectron({ taken = false } = {}) {
  const handlers = new Map(), windows = [], sent = [];
  let shortcutFn = null, bitmap = frame(128, 64, 3);
  class FakeWindow {
    constructor(options) {
      this.options = options; this.destroyed = false; this.visible = false; this.loaded = null;
      this.webContents = {
        send: (channel, payload) => sent.push({ win: this, channel, payload }),
        setWindowOpenHandler: () => {}, on: () => {},
      };
      windows.push(this);
    }
    static getAllWindows() { return windows; }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    setAlwaysOnTop() {} setIgnoreMouseEvents() {} setVisibleOnAllWorkspaces() {} setBounds() {}
    loadURL(url) { this.loaded = url; return Promise.resolve(); }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    destroy() { this.destroyed = true; this.visible = false; }
    on() {}
  }
  const renderer = new FakeWindow({});
  return {
    handlers, windows, sent, renderer,
    setBitmap(next) { bitmap = next; },
    pressShortcut: () => shortcutFn?.(),
    deps: {
      ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
      localOnly: (_channel, fn) => fn,
      BrowserWindow: FakeWindow,
      screen: { getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
      desktopCapturer: {
        getSources: async () => [{
          id: "screen:0", display_id: "1", name: "Entire Screen",
          thumbnail: { getSize: () => ({ width: 128, height: 64 }), toBitmap: () => bitmap, toDataURL: () => "data:image/png;base64,x" },
        }],
      },
      globalShortcut: {
        register: (accelerator, fn) => {
          assert.equal(accelerator, FREEFALL_ACCELERATOR);
          if (taken) return false;
          shortcutFn = fn;
          return true;
        },
        unregister: () => { shortcutFn = null; },
      },
      now: () => 42,
    },
  };
}

test("install registers the hotkey, broadcasts toggles and drives the overlay", async () => {
  const fake = fakeElectron();
  const freefall = installFreefall(fake.deps);
  assert.deepEqual([...fake.handlers.keys()], ["freefall:overlay", "freefall:capture", "freefall:hotkey"]);
  assert.equal(freefall.start().registered, true);
  assert.equal(FREEFALL_ACCELERATOR, "Control+Shift+Space");

  fake.pressShortcut();
  assert.equal(freefall.state().hotkey.listening, true);
  assert.deepEqual(fake.sent.map(({ channel, payload }) => [channel, payload.listening]), [["freefall:push-to-talk", true]]);
  const overlay = fake.windows.at(-1);
  assert.notEqual(overlay, fake.renderer);
  assert.equal(overlay.visible, true);
  assert.ok(decodeURIComponent(overlay.loaded).includes("Listening"));

  const shown = await fake.handlers.get("freefall:overlay")({}, { visible: true, status: "acting", text: "Clicking Save", target: { x: 5, y: 6, width: 70, height: 20, label: "Save" } });
  assert.equal(shown.status, "acting");
  assert.ok(decodeURIComponent(overlay.loaded).includes("Clicking Save"));

  const off = await fake.handlers.get("freefall:hotkey")({}, { enabled: false });
  assert.deepEqual([off.enabled, off.registered], [false, false]);
  freefall.close();
  assert.equal(overlay.destroyed, true);
});

test("a taken accelerator is reported, not thrown", () => {
  const fake = fakeElectron({ taken: true });
  const freefall = installFreefall(fake.deps);
  const state = freefall.start();
  assert.deepEqual([state.registered, state.taken], [false, true]);
  freefall.close();
});

test("capture diffs against the previous capture and can omit the image", async () => {
  const fake = fakeElectron();
  const freefall = installFreefall(fake.deps);
  const capture = fake.handlers.get("freefall:capture");
  const first = await capture({}, {});
  assert.equal(first.dataUrl, "data:image/png;base64,x");
  assert.equal(first.diff.firstFrame, true);
  assert.equal(first.diff.changedCount, 2);

  const again = await capture({}, { includeImage: false });
  assert.equal("dataUrl" in again, false);
  assert.equal(again.diff.changedCount, 0);

  const changed = frame(128, 64, 3);
  paint(changed, 128, 100, 10, 200);
  fake.setBitmap(changed);
  const third = await capture({}, {});
  assert.deepEqual(third.diff.changed.map(({ index }) => index), [1]);
  freefall.close();
});
