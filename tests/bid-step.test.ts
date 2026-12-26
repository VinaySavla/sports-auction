import { test } from "node:test";
import assert from "node:assert/strict";
import { bidStep } from "../src/lib/bid-step.ts";

test("quick bid controls add and subtract points without crossing the base or team maximum", () => {
  assert.equal(bidStep("1000", 1000, 1000, 10000), "2000");
  assert.equal(bidStep("3000", 2000, 1000, 10000), "5000");
  assert.equal(bidStep("5000", 5000, 1000, 10000), "10000");
  assert.equal(bidStep("5000", -2000, 1000, 10000), "3000");
  assert.equal(bidStep("5000", 750, 1000, 10000), "5750");
  assert.equal(bidStep("", 1000, 1000, 10000), "2000");
  for (const [value, step] of [["1000", -1000], ["10000", 1000], ["bad", 1000], ["1000", 0], ["1000", 1.5], ["1000", NaN]] as const)
    assert.equal(bidStep(value, step, 1000, 10000), null);
});
