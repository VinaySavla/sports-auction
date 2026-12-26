import sharp from 'sharp';
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes, scryptSync } from "node:crypto";
import assert from "node:assert/strict";
const directory = await mkdtemp(path.join(tmpdir(), "sports-auction-production-smoke-"));
const password = randomBytes(24).toString("hex"),
  salt = randomBytes(16).toString("hex");
const origin = "https://auction.example.com";
const base = "http://127.0.0.1:3583";
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3583",
  ],
  {
    env: {
      ...process.env,
      NODE_ENV: "production",
      APP_ORIGIN: origin,
      DATA_DIR: directory,
      SITE_ENV: "staging",
      TRUST_PROXY: "true",
      ALLOW_SAMPLE_DATA: "true",
      ADMIN_PASSWORD_HASH: `${salt}:${scryptSync(password, salt, 64).toString("hex")}`,
      PORT: "3583",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let startup = "";
child.stdout.on("data", (bytes) => {
  startup = (startup + bytes.toString()).slice(-4000);
});
child.stderr.on("data", (bytes) => {
  startup = (startup + bytes.toString()).slice(-4000);
});
let cookie = "";
async function req(route, options = {}) {
  return fetch(base + route, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    ...options,
    headers: {
      Origin: origin,
      "X-Real-IP": "198.51.100.2",
      ...options.headers,
    },
  });
}
async function json(
  route,
  body,
  { source = "198.51.100.2", auth = true } = {},
) {
  return req(route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Real-IP": source,
      ...(auth ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}
async function state() {
  const r = await req("/api/auction?admin=1", { headers: { Cookie: cookie } });
  assert.equal(r.status, 200);
  return r.json();
}
async function command(value) {
  const s = await state();
  return json("/api/auction", { version: s.version, command: value });
}
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await req("/api/health");
      if (r.status === 200) {
        ready = true;
        break;
      }
    } catch {}
    if (child.exitCode !== null)
      throw new Error("Production server exited during startup.");
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(ready, "Production server did not become ready.");
  const home = await req("/");
  assert.equal(home.status, 200);
  const html = await home.text();
  const csp = home.headers.get("content-security-policy");
  assert.ok(csp?.includes("'strict-dynamic'"));
  assert.ok(!csp.includes("unsafe-eval"));
  const nonce = html.match(/nonce="([^"]+)"/)?.[1];
  assert.ok(nonce && csp.includes(`nonce-${nonce}`));
  assert.equal(home.headers.get("x-robots-tag"), "noindex, nofollow");
  const publicResponse = await req("/api/auction");
  const etag = publicResponse.headers.get("etag");
  assert.equal(publicResponse.headers.get("cache-control"), "no-store");
  const data = await publicResponse.json();
  assert.equal("phone" in data.players[0], false);
  assert.equal(
    (await req("/api/auction", { headers: { "If-None-Match": etag } })).status,
    304,
  );
  assert.equal((await req("/api/auction?admin=1")).status, 401);
  for (const path of [
    "/admin",
    "/admin/desk",
    "/admin/players",
    "/admin/teams",
  ])
    assert.equal((await req(path)).status, 307);
  assert.equal(
    (
      await json(
        "/api/auction",
        { command: { type: "draw", competition: "male" }, version: 0 },
        { auth: false },
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await req("/api/session", {
        method: "POST",
        headers: { Origin: "https://wrong.example" },
      })
    ).status,
    403,
  );
  for (let i = 0; i < 10; i++)
    assert.equal(
      (
        await json(
          "/api/session",
          { password: "wrong-password" },
          { source: "198.51.100.1", auth: false },
        )
      ).status,
      401,
    );
  const blocked = await json(
    "/api/session",
    { password },
    { source: "198.51.100.1", auth: false },
  );
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  const login = await json("/api/session", { password }, { auth: false });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  for (const flag of ["HttpOnly", "Secure", "SameSite=strict"])
    assert.ok(setCookie.includes(flag));
  cookie = setCookie.split(";")[0];
  const bad = await json("/api/auction", null);
  assert.equal(bad.status, 400);
  const badBody = await bad.json();
  assert.ok(badBody.requestId);
  assert.ok(!badBody.error.includes("destructure"));
  assert.equal((await req("/api/auction/live", { method: "HEAD" })).status, 204);
  const live = await req("/api/auction/live", { signal: AbortSignal.timeout(8000) });
  assert.equal(live.status, 200);
  assert.equal(live.headers.get("content-type"), "text/event-stream");
  assert.equal(live.headers.get("x-accel-buffering"), "no");
  const reader = live.body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /"version":0/);
  const notification = reader.read();
  assert.equal(
    (await command({ type: "draw", competition: "male" })).status,
    200,
  );
  assert.match(new TextDecoder().decode((await notification).value), /"version":1/);
  await reader.cancel();
  let s = await state();
  const player = s.competitions[0].currentPlayerId;
  assert.equal(s.competitions[0].drawAnimation.playerId, player);
  assert.equal(s.competitions[0].drawAnimation.revealsAt - s.competitions[0].drawAnimation.startsAt, 900);
  assert.equal(
    (
      await command({
        type: "sell",
        competition: "male",
        playerId: player,
        teamId: "f1",
        points: 1000,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await command({
        type: "sell",
        competition: "male",
        playerId: player,
        teamId: "m1",
        points: 1000,
      })
    ).status,
    200,
  );
  assert.equal(
    (await command({ type: "draw", competition: "male" })).status,
    200,
  );
  assert.equal(
    (await command({ type: "back", competition: "male", playerId: player }))
      .status,
    200,
  );
  s = await state();
  assert.equal(s.competitions[0].currentPlayerId, player);
  assert.ok(!s.players.some((p) => p.status === "sold"));
  const form = new FormData();
  form.set(
    "file",
    new File([await sharp({ create: { width: 2, height: 2, channels: 3, background: "#224488" } }).png().toBuffer()], "sample.png", {
      type: "image/png",
    }),
  );
  const media = await req("/api/media", {
    method: "POST",
    headers: { Cookie: cookie },
    body: form,
  });
  assert.equal(media.status, 200);
  const { url } = await media.json();
  assert.ok(url.endsWith(".webp"));
  assert.equal((await req(url)).headers.get("content-type"), "image/webp");
  assert.equal(
    (
      await command({
        type: "reset-auction",
        competition: "male",
        confirmation: "RESET",
      })
    ).status,
    200,
  );
  assert.equal((await state()).competitions[0].started, false);
  assert.equal((await req("/robots.txt")).status, 200);
  assert.equal((await req("/sitemap.xml")).status, 200);
  for (const path of ["/privacy", "/terms"]) {
    const response = await req(path);
    assert.equal(response.status, 200);
    assert.ok(
      (await response.text()).includes("Privacy Policy"),
    );
  }
  assert.equal((await req("/not-a-page")).status, 404);
  assert.equal(
    (
      await req("/api/session", {
        method: "DELETE",
        headers: { Cookie: cookie },
      })
    ).status,
    200,
  );
  assert.equal(
    (await req("/api/auction?admin=1", { headers: { Cookie: cookie } })).status,
    401,
  );
  console.log(
    JSON.stringify({
      productionSmoke: "passed",
      checks: [
        "nonce-CSP",
        "staging-noindex",
        "server-authorization",
        "cookie-flags",
        "per-source-throttling",
        "ETag-304",
        "safe-errors",
        "draw-sale-back-reset",
        "live-stream",
        "shared-draw-deadlines",
        "decoded-image-upload",
        "health",
        "metadata",
        "404",
        "logout",
      ],
    }),
  );
} catch (error) {
  console.error(error.message);
  console.error(startup);
  process.exitCode = 1;
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
  // Only the unique temporary directory created by this test is removed.
  const resolved = path.resolve(directory);
  if (!resolved.startsWith(path.resolve(tmpdir()) + path.sep))
    throw new Error("Unsafe test cleanup directory.");
  await rm(resolved, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
