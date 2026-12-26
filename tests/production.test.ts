import { test } from "node:test";
import assert from "node:assert/strict";
import { productionConfig } from "../src/lib/config.ts";
import { HttpError, errorResponse } from "../src/lib/errors.ts";
import { readObject } from "../src/lib/http.ts";
import { canGoBack, execute } from "../src/lib/auction.ts";
import { seed } from "../src/lib/seed.ts";
import { assertState } from "../src/lib/state-validation.ts";
import path from "node:path";

test("production startup rejects missing origin, writable-release data and missing trusted proxy", () => {
  const env = {
    NODE_ENV: "production",
    APP_ORIGIN: "https://auction.example.com",
    DATA_DIR: path.resolve(process.cwd(), "..", "production-data-test"),
    ADMIN_PASSWORD_HASH: "a".repeat(32) + ":" + "b".repeat(128),
    SITE_ENV: "staging",
    TRUST_PROXY: "true",
  };
  assert.doesNotThrow(() => productionConfig(env));
  for (const patch of [
    { APP_ORIGIN: "http://auction.example.com" },
    { APP_ORIGIN: "https://auction.example.com/path" },
    { DATA_DIR: process.cwd() },
    { DATA_DIR: "" },
    { ADMIN_PASSWORD_HASH: "" },
    { SITE_ENV: "" },
    { TRUST_PROXY: "false" },
  ])
    assert.throws(() => productionConfig({ ...env, ...patch }));
});
test("unexpected errors are generic and known rate limits retain safe status and retry headers", async () => {
  const r = errorResponse(
    new Error("SECRET_PAYMENT_ID=private-value"),
    "test-request",
  );
  assert.equal(r.status, 500);
  assert.equal((await r.text()).includes("private-value"), false);
  assert.equal(r.headers.get("X-Request-ID"), "test-request");
  const limited = errorResponse(
    new HttpError(429, "Try again later.", 30),
    "retry",
  );
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "30");
});
test("JSON boundaries reject null, arrays, wrong media types and broken syntax", async () => {
  for (const body of ["null", "[]", "true", "{"])
    await assert.rejects(
      readObject(
        new Request("http://localhost", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
        1024,
      ),
    );
  await assert.rejects(
    readObject(
      new Request("http://localhost", { method: "POST", body: "{}" }),
      1024,
    ),
    /application\/json/,
  );
  assert.deepEqual(
    await readObject(
      new Request("http://localhost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"version":1}',
      }),
      1024,
    ),
    { version: 1 },
  );
});
test("Back fails safely after an older release records a different result", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "male" });
  const first = s.competitions[0].currentPlayerId!;
  execute(s, {
    type: "sell",
    competition: "male",
    playerId: first,
    teamId: "m1",
    points: 1000,
  });
  assert.equal(canGoBack(s, "male"), true);
  execute(s, { type: "draw", competition: "male" });
  const next = s.players.find(
    (p) => p.id === s.competitions[0].currentPlayerId,
  )!;
  next.status = "sold";
  next.teamId = "m2";
  next.soldPoints = 1000;
  s.competitions[0].currentPlayerId = null;
  s.events.push({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    competition: "male",
    actor: "Admin",
    message: `${next.name} selected by another team for 1000 points.`,
  });
  assert.equal(canGoBack(s, "male"), false);
  assert.throws(
    () => execute(s, { type: "back", competition: "male", playerId: first }),
    /no result/,
  );
});
test("state integrity rejects duplicate identities, broken team references and overspending", () => {
  assert.doesNotThrow(() => assertState(seed()));
  let s = seed();
  s.players[1].number = s.players[0].number;
  assert.throws(() => assertState(s));
  s = seed();
  s.players[0].status = "sold";
  s.players[0].teamId = "does-not-exist";
  s.players[0].soldPoints = 1000;
  assert.throws(() => assertState(s));
  s = seed();
  s.players[0].status = "sold";
  s.players[0].teamId = "m1";
  s.players[0].soldPoints = 500000;
  assert.throws(() => assertState(s));
});
