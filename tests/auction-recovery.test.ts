import { test } from "node:test";
import assert from "node:assert/strict";
import { canGoBack, execute, publicState, teamSummary } from "../src/lib/auction.ts";
import { seed } from "../src/lib/seed.ts";

test("Back refunds a sale, cancels its preview and restores the same current player", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "male" });
  const id = s.competitions[0].currentPlayerId!;
  execute(s, {
    type: "sell",
    competition: "male",
    playerId: id,
    teamId: "m1",
    points: 24000,
  });
  assert.equal(canGoBack(s, "male"), true);
  execute(s, { type: "back", competition: "male", playerId: id });
  assert.equal(s.competitions[0].currentPlayerId, id);
  assert.equal(s.players.find((p) => p.id === id)!.status, "current");
  assert.equal(teamSummary(s, "m1").remaining, 400000);
  assert.equal(teamSummary(s, "m1").elite, 0);
  assert.equal(s.notifications[0].status, "cancelled");
  assert.equal(canGoBack(s, "male"), false);
  assert.equal(s.competitions[1].started, false);
});

test("Back survives reload and parks the next draw without skipping or duplicating players", () => {
  let s = seed();
  execute(s, { type: "draw", competition: "female" });
  const id = s.competitions[1].currentPlayerId!;
  execute(s, { type: "unsold", competition: "female", playerId: id });
  execute(s, { type: "draw", competition: "female" });
  const next = s.competitions[1].currentPlayerId!;
  s = JSON.parse(JSON.stringify(s));
  execute(s, { type: "back", competition: "female", playerId: id });
  assert.equal(s.competitions[1].currentPlayerId, id);
  assert.equal(s.players.find((p) => p.id === next)!.status, "pending");
  assert.equal(
    s.players.filter(
      (p) => p.competition === "female" && p.status === "current",
    ).length,
    1,
  );
  assert.equal(s.players.filter((p) => p.status === "unsold").length, 0);
  assert.throws(
    () => execute(s, { type: "back", competition: "female", playerId: id }),
    /no result/,
  );
});

test("Back targets only the most recent result and cannot cross the elite round boundary", () => {
  const s = seed();
  const ids: string[] = [];
  for (const teamId of ["m1", "m2", "m3"]) {
    execute(s, { type: "draw", competition: "male" });
    const id = s.competitions[0].currentPlayerId!;
    ids.push(id);
    execute(s, {
      type: "sell",
      competition: "male",
      playerId: id,
      teamId,
      points: 1000,
    });
  }
  assert.throws(
    () => execute(s, { type: "back", competition: "male", playerId: ids[0] }),
    /last result changed/,
  );
  assert.equal(teamSummary(s, "m1").count, 1);
  execute(s, { type: "advance", competition: "male" });
  assert.equal(canGoBack(s, "male"), false);
  assert.throws(
    () => execute(s, { type: "back", competition: "male", playerId: ids[2] }),
    /no result/,
  );
});

test("sample reset clears one competition while preserving profiles, media, rules and the other auction", () => {
  const s = seed();
  s.teams[0].ownerName = "Sample owner";
  s.players[0].photoUrl = "https://example.com/photo.jpg";
  execute(s, {
    type: "settings",
    competition: "male",
    budget: 500000,
    basePoints: 2000,
    squadSize: 11,
  });
  execute(s, { type: "draw", competition: "female" });
  const female = JSON.stringify({
    c: s.competitions[1],
    p: s.players.filter((p) => p.competition === "female"),
  });
  execute(s, { type: "draw", competition: "male" });
  const id = s.competitions[0].currentPlayerId!;
  execute(s, {
    type: "sell",
    competition: "male",
    playerId: id,
    teamId: "m1",
    points: 20000,
  });
  execute(s, { type: "draw", competition: "male" });
  execute(s, {
    type: "reset-auction",
    competition: "male",
    confirmation: "RESET",
  });
  const c = s.competitions[0];
  assert.equal(c.started, false);
  assert.equal(c.phase, "elite");
  assert.equal(c.currentPlayerId, null);
  assert.equal(c.lastResultPlayerId, null);
  assert.equal(c.budget, 500000);
  assert.equal(c.basePoints, 2000);
  assert.equal(s.teams[0].ownerName, "Sample owner");
  assert.ok(s.players[0].photoUrl);
  assert.ok(
    s.players
      .filter((p) => p.competition === "male")
      .every(
        (p) =>
          p.status === "pending" && p.teamId === null && p.soldPoints === 0,
      ),
  );
  assert.equal(s.notifications[0].status, "cancelled");
  assert.equal(
    JSON.stringify({
      c: s.competitions[1],
      p: s.players.filter((p) => p.competition === "female"),
    }),
    female,
  );
  execute(s, { type: "draw", competition: "male" });
  assert.equal(s.competitions[0].started, true);
});

test("reset requires the correct competition confirmation and works after a completed auction", () => {
  const s = seed();
  const before = JSON.stringify(s);
  assert.throws(
    () => execute(s, { type: "reset-auction", competition: "male" }),
    /Confirm/,
  );
  assert.equal(JSON.stringify(s), before);
  s.sampleData = false;
  const real = JSON.stringify(s);
  assert.throws(
    () =>
      execute(s, {
        type: "reset-auction",
        competition: "male",
        confirmation: "RESET",
      }),
    /Confirm/,
  );
  assert.equal(JSON.stringify(s), real);
  s.competitions[0].phase = "complete";
  s.competitions[0].started = true;
  execute(s, {
    type: "reset-auction",
    competition: "male",
    confirmation: "RESET MEN",
  });
  assert.equal(s.competitions[0].phase, "elite");
  assert.equal(s.competitions[0].started, false);
});

test("production reset preserves sold owner-side players and clears only the selected competition", () => {
  const s = seed();
  s.sampleData = false;
  const owner = s.players.find(p => p.competition === "male" && p.tier === "normal")!;
  Object.assign(owner, { ownerSide: true, status: "sold", teamId: "m1", soldPoints: 20000 });
  execute(s, { type: "draw", competition: "male" });
  const auctionPlayer = s.competitions[0].currentPlayerId!;
  execute(s, { type: "sell", competition: "male", playerId: auctionPlayer, teamId: "m1", points: 6000 });
  execute(s, { type: "draw", competition: "female" });
  const priorWomen = structuredClone(s.competitions[1]);
  execute(s, { type: "reset-auction", competition: "male", confirmation: "RESET MEN" });
  assert.deepEqual(s.players.find(p => p.id === owner.id), owner);
  assert.equal(s.players.find(p => p.id === auctionPlayer)!.status, "pending");
  assert.equal(teamSummary(s, "m1").remaining, 380000);
  assert.equal(s.notifications[0].status, "cancelled");
  assert.ok(s.events.some(e => e.action === "sell"));
  assert.deepEqual(publicState(s).events.map(e => e.competition), ["female"]);
  assert.deepEqual(s.competitions[1], priorWomen);
  const priorMen = structuredClone(s.competitions[0]);
  execute(s, { type: "reset-auction", competition: "female", confirmation: "RESET WOMEN" });
  assert.equal(s.competitions[1].currentPlayerId, null);
  assert.deepEqual(s.competitions[0], priorMen);
});
