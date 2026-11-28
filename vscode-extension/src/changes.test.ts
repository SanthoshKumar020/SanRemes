import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import test from "node:test";
import {
  checkpointFromChanges,
  diffSnapshots,
  restoreCheckpoint,
  snapshotDir,
} from "./changes";

async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "sanremes-changes-"));
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, "utf8");
  }
  return root;
}

test("diffSnapshots reports added, modified and deleted files", async () => {
  const root = await makeTree({ "a.ts": "one", "b.ts": "two", "sub/c.ts": "three" });
  try {
    const before = await snapshotDir(root);
    await writeFile(path.join(root, "a.ts"), "ONE", "utf8");
    await writeFile(path.join(root, "d.ts"), "four", "utf8");
    await rm(path.join(root, "b.ts"));
    const after = await snapshotDir(root);
    assert.deepEqual(diffSnapshots(before, after), [
      { path: "a.ts", kind: "modified", before: "one", after: "ONE" },
      { path: "b.ts", kind: "deleted", before: "two", after: null },
      { path: "d.ts", kind: "added", before: null, after: "four" },
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("snapshotDir skips node_modules and .git", async () => {
  const root = await makeTree({ "a.ts": "one", "node_modules/x/index.js": "x", ".git/config": "g" });
  try {
    const snapshot = await snapshotDir(root);
    assert.deepEqual([...snapshot.keys()], ["a.ts"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("restoreCheckpoint undoes a turn: modified back, added removed", async () => {
  const root = await makeTree({ "a.ts": "one", "b.ts": "two" });
  try {
    const before = await snapshotDir(root);
    await writeFile(path.join(root, "a.ts"), "ONE", "utf8");
    await writeFile(path.join(root, "d.ts"), "four", "utf8");
    await rm(path.join(root, "b.ts"));
    const after = await snapshotDir(root);
    const checkpoint = checkpointFromChanges("cp-1", "test turn", diffSnapshots(before, after));
    const result = await restoreCheckpoint(root, checkpoint);
    assert.deepEqual(result, { restored: ["a.ts", "b.ts", "d.ts"], skipped: [] });
    const restored = await snapshotDir(root);
    assert.deepEqual(diffSnapshots(before, restored), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("restoreCheckpoint skips a file that was already binary before the turn", async () => {
  const root = await makeTree({ "a.ts": "one" });
  try {
    await writeFile(path.join(root, "img.bin"), Buffer.from([0x00, 0x01, 0x02]));
    const before = await snapshotDir(root);
    await writeFile(path.join(root, "img.bin"), Buffer.from([0x03, 0x04, 0x05]));
    const after = await snapshotDir(root);
    const checkpoint = checkpointFromChanges("cp-2", "binary turn", diffSnapshots(before, after));
    const result = await restoreCheckpoint(root, checkpoint);
    assert.deepEqual(result, { restored: [], skipped: ["img.bin"] });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("restoreCheckpoint refuses a path that escapes the workspace", async () => {
  const root = await makeTree({ "a.ts": "one" });
  try {
    const result = await restoreCheckpoint(root, {
      id: "cp-3",
      at: 0,
      label: "escape",
      files: [{ path: "../outside.ts", existed: true, before: "x" }],
    });
    assert.deepEqual(result, { restored: [], skipped: ["../outside.ts"] });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
