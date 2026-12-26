import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../src/lib/seed.ts";
import { execute, publicState } from "../src/lib/auction.ts";
import { drawTimeLeft } from "../src/lib/projector.ts";
import { publishAuction, subscribeAuction } from "../src/lib/live-auction.ts";

test("all screens share a server draw deadline; late arrivals do not replay or extend it", () => {
  const state = seed();
  execute(state, {type:"draw", competition:"male"});
  const drawn = publicState(state);
  const timing = drawn.competitions[0].drawAnimation!;
  assert.equal(timing.revealsAt - timing.startsAt, 900);
  assert.equal(drawTimeLeft(drawn, "male", timing.startsAt), 900);
  assert.equal(drawTimeLeft(drawn, "male", timing.startsAt + 200), 700);
  assert.equal(drawTimeLeft(drawn, "male", timing.revealsAt + 1), 0);
  assert.equal(drawTimeLeft(drawn, "female", timing.startsAt), 0);
  const correction = structuredClone(drawn);
  correction.competitions[0].currentPlayerId = "another-player";
  assert.equal(drawTimeLeft(correction, "male", timing.startsAt), 0);
  correction.competitions[0].currentPlayerId = null;
  assert.equal(drawTimeLeft(correction, "male", timing.startsAt), 0);
});

test("live subscribers receive versions immediately and unsubscribe cleanly", () => {
  const versions: number[] = [];
  const unsubscribe = subscribeAuction((version) => versions.push(version));
  const broken = subscribeAuction(() => { throw new Error("Disconnected viewer"); });
  publishAuction(42);
  publishAuction(43);
  unsubscribe();
  broken();
  publishAuction(44);
  assert.deepEqual(versions, [42, 43]);
});
