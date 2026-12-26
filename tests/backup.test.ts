import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createBackup, verifyBackup } from "../scripts/backup.mjs";
import { restoreBackup } from "../scripts/restore.mjs";
const root = mkdtempSync(path.join(tmpdir(), "sports-auction-recovery-"));
process.env.DATA_DIR = path.join(root, "data");
const { db, mutate, readState } = await import("../src/lib/store.ts");
test("verified backup restores a historical revision into a new environment and never overwrites active data", async () => {
  let state = readState();
  mutate({ type: "draw", competition: "male" }, state.version, "Test");
  state = readState();
  const historical = state.version;
  const player = state.competitions[0].currentPlayerId!;
  mutate(
    { type: "unsold", competition: "male", playerId: player },
    state.version,
    "Test",
  );
  const directory = await createBackup(
    process.env.DATA_DIR,
    path.join(root, "backups"),
  );
  const before = readState();
  await assert.rejects(
    restoreBackup(directory, process.env.DATA_DIR),
    /separate directory/,
  );
  const target = path.join(root, "restored");
  await restoreBackup(directory, target, { revision: historical });
  const restored = new DatabaseSync(path.join(target, "auction.sqlite"));
  const s = JSON.parse(
    String(restored.prepare("SELECT data FROM auction WHERE id=1").get()!.data),
  );
  assert.equal(s.competitions[0].currentPlayerId, player);
  assert.ok(s.version > before.version);
  assert.equal(
    restored.prepare("SELECT count(*) AS n FROM sessions").get()!.n,
    0,
  );
  restored.close();
  assert.deepEqual(readState(), before);
  await assert.rejects(restoreBackup(directory, target), /EEXIST/);
  const file = path.join(directory, "auction.sqlite");
  writeFileSync(
    file,
    Buffer.concat([readFileSync(file), Buffer.from("tamper")]),
  );
  await assert.rejects(verifyBackup(directory), /checksum/);
});
test("backup retention removes only old verified snapshots and preserves unrelated directories", async () => {
  const parent = path.join(root, "retention");
  mkdirSync(parent);
  mkdirSync(path.join(parent, "operator-notes"));
  const first = await createBackup(process.env.DATA_DIR, parent, { keep: 2 });
  const second = await createBackup(process.env.DATA_DIR, parent, { keep: 2 });
  const third = await createBackup(process.env.DATA_DIR, parent, { keep: 2 });
  assert.equal(existsSync(first), false);
  assert.ok(existsSync(second) && existsSync(third));
  assert.ok(readdirSync(parent).includes("operator-notes"));
});
test.after(() => {
  db().close();
  rmSync(root, { recursive: true, force: true });
});
