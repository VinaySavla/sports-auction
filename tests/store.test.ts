import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { scryptSync } from "node:crypto";

const dir = mkdtempSync(path.join(tmpdir(), "sports-auction-test-"));
process.env.DATA_DIR = dir;
const { db, mutate, readState } = await import("../src/lib/store.ts");
const { authenticate, validSession, revoke, sameOrigin } = await import(
  "../src/lib/auth.ts"
);
test("transaction commits once, rejects stale writes and rolls back invalid sales", () => {
  const before = readState();
  mutate(
    { type: "draw", competition: "male" },
    before.version,
    "Test operator",
  );
  const drawn = readState();
  assert.equal(drawn.version, 1);
  assert.ok(drawn.competitions[0].currentPlayerId);
  assert.throws(
    () =>
      mutate(
        {
          type: "unsold",
          competition: "male",
          playerId: drawn.competitions[0].currentPlayerId!,
        },
        0,
        "Stale operator",
      ),
    /operator updated/i,
  );
  assert.throws(
    () =>
      mutate(
        {
          type: "sell",
          competition: "male",
          playerId: drawn.competitions[0].currentPlayerId!,
          teamId: "m1",
          points: 400000,
        },
        1,
        "Test",
      ),
    /reserve/i,
  );
  assert.deepEqual(readState(), drawn);
});
test("sessions require configured hashed password and revoke correctly", async () => {
  const password = "test-password-only";
  process.env.ADMIN_PASSWORD_HASH = `salt:${scryptSync(password, "salt", 64).toString("hex")}`;
  await assert.rejects(authenticate("wrong"), /Incorrect/);
  const token = await authenticate(password);
  assert.equal(validSession(token), true);
  assert.equal(validSession("not-a-session"), false);
  revoke(token);
  assert.equal(validSession(token), false);
  assert.equal(
    sameOrigin(
      new Request("http://localhost:3000/api/auction", {
        headers: { origin: "https://evil.example" },
      }),
    ),
    false,
  );
  assert.equal(
    sameOrigin(
      new Request("http://localhost:3000/api/auction", {
        headers: { origin: "http://localhost:3000" },
      }),
    ),
    true,
  );
  assert.equal(
    sameOrigin(
      new Request("http://localhost:3000/api/auction", {
        headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
      }),
    ),
    true,
  );
});
test.after(() => {
  db().close();
  rmSync(dir, { recursive: true, force: true });
});

test("one connection's failed logins do not lock out another organizer connection", async () => {
  const password = "test-password-only";
  for (let i = 0; i < 10; i++)
    await assert.rejects(authenticate("wrong", "198.51.100.1"), /Incorrect/);
  await assert.rejects(
    authenticate(password, "198.51.100.1"),
    (e) => e instanceof Error && "status" in e && e.status === 429,
  );
  const token = await authenticate(password, "198.51.100.2");
  assert.equal(validSession(token), true);
  process.env.ADMIN_PASSWORD_HASH = `rotated:${scryptSync("different-password", "rotated", 64).toString("hex")}`;
  assert.equal(
    validSession(token),
    false,
    "Credential changes invalidate previous sessions",
  );
});
