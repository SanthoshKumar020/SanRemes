/** The audit log: append-only entries, row rendering, shared shapes, and the server-row mapping. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  AUDIT_ACTION_LABELS,
  AuditLog,
  SERVER_AUDIT_ROUTE,
  auditActionLabel,
  auditLogRows,
  createAuditEntry,
  isAuditEntry,
  isSharedCheckpoint,
  isSharedRuleSet,
  serverAuditRow,
  type AuditEntry,
} from "./auditLog";

function memoryStore() {
  const data = new Map<string, unknown>();
  return {
    data,
    get: (key: string) => data.get(key),
    update: async (key: string, value: unknown) => { data.set(key, value); },
  };
}

describe("audit log", () => {
  test("entries carry the action, target, permission mode and thread", () => {
    const entry = createAuditEntry(
      { action: "edit-applied", file: "src/a.ts", permissionMode: "always", threadId: "t1", botId: "b1" },
      new Date("2026-11-29T10:00:00.000Z"),
    );
    assert.equal(entry.at, "2026-11-29T10:00:00.000Z");
    assert.equal(entry.id.startsWith("audit-"), true);
    assert.equal(auditActionLabel("edit-applied"), "Edit auto-applied");
    assert.equal(auditActionLabel("shell-run"), "Shell auto-run");
    assert.equal(auditActionLabel("checkpoint-restored"), "Checkpoint restored");
    assert.equal(isAuditEntry(entry), true);
    assert.equal(isAuditEntry({ ...entry, permissionMode: "maybe" }), false);
    assert.deepEqual(Object.keys(AUDIT_ACTION_LABELS).sort(), ["checkpoint-restored", "edit-applied", "shell-run"]);
  });

  test("the log appends newest first, caps at two hundred, and filters by thread", async () => {
    const log = new AuditLog(memoryStore());
    for (let i = 0; i < 205; i += 1) {
      await log.append(createAuditEntry(
        { action: i % 2 === 0 ? "edit-applied" : "shell-run", file: `f${i}.ts`, command: i % 2 === 0 ? undefined : "npm test", permissionMode: "full", threadId: i % 2 === 0 ? "t1" : "t2" },
        new Date(1000 + i),
      ));
    }
    assert.equal(log.list().length, 200);
    assert.equal(log.list()[0]!.file, "f204.ts");
    assert.ok(log.listForThread("t1").every((entry) => entry.threadId === "t1"));
    const rows = auditLogRows(log.list());
    assert.equal(rows[0]!.action, "Edit auto-applied");
    assert.equal(rows[0]!.target, "f204.ts");
    assert.equal(rows[0]!.mode, "full");
    await log.clear();
    assert.deepEqual(log.list(), []);
  });

  test("rows prefer the file, then the command, then the detail", () => {
    const entries: AuditEntry[] = [
      createAuditEntry({ action: "shell-run", command: "npm test", permissionMode: "full" }, new Date(3000)),
      createAuditEntry({ action: "checkpoint-restored", file: "src/a.ts", permissionMode: "always" }, new Date(2000)),
    ];
    const rows = auditLogRows(entries);
    assert.equal(rows[0]!.target, "npm test");
    assert.equal(rows[1]!.target, "src/a.ts");
  });

  test("shared rule sets and checkpoints validate their shapes", () => {
    assert.equal(isSharedRuleSet({ version: 1, rules: ["No force pushes."], updatedAt: "2026-11-29T00:00:00.000Z" }), true);
    assert.equal(isSharedRuleSet({ version: 1, rules: [42], updatedAt: "x" }), false);
    assert.equal(isSharedCheckpoint({
      id: "c1", threadId: "t1", botId: "b1", label: "Before refactor", at: "2026-11-29T00:00:00.000Z",
      files: [{ path: "src/a.ts", hash: "abc" }],
    }), true);
    assert.equal(isSharedCheckpoint({ id: "c1", files: [{ path: "a" }] }), false);
  });

  test("server admin rows map to display rows verbatim, never to a panel action", () => {
    const row = serverAuditRow({
      type: "admin", at: "2026-11-29T09:00:00.000Z", who: "ada@example.test", what: "bot",
      action: "bot.update", target: { kind: "bot", id: "b1", name: "Scout" },
    });
    assert.deepEqual(row, {
      at: "2026-11-29T09:00:00.000Z",
      action: "bot.update",
      target: "Scout",
      mode: "server",
      thread: "",
    });
    assert.equal(serverAuditRow({ type: "approval", at: "x", action: "allow" }), null);
    assert.equal(serverAuditRow(null), null);
    assert.equal(SERVER_AUDIT_ROUTE, "/api/admin-activity");
  });
});
