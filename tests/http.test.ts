import { test } from "node:test";
import assert from "node:assert/strict";
import { readBody } from "../src/lib/http.ts";

test("bounded body reader rejects oversized streamed and declared payloads", async () => {
  await assert.rejects(
    readBody(
      new Request("http://localhost", { method: "POST", body: "x".repeat(40) }),
      32,
    ),
    /too large/,
  );
  await assert.rejects(
    readBody(
      new Request("http://localhost", {
        method: "POST",
        headers: { "content-length": "40" },
        body: "x",
      }),
      32,
    ),
    /too large/,
  );
  assert.equal(
    await readBody(
      new Request("http://localhost", { method: "POST", body: '{"ok":true}' }),
      32,
    ),
    '{"ok":true}',
  );
});
