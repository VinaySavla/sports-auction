import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../src/lib/seed.ts";
import {
  canDrawNext,
  execute,
  teamSummary,
  publicState,
} from "../src/lib/auction.ts";

test("elite sale consumes budget and one squad place; repeats and overbids fail", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "male" });
  const id = s.competitions[0].currentPlayerId!;
  assert.throws(
    () =>
      execute(s, {
        type: "sell",
        competition: "male",
        playerId: id,
        teamId: "m1",
        points: 390001,
      }),
    /reserve/i,
  );
  assert.throws(
    () =>
      execute(s, {
        type: "sell",
        competition: "male",
        playerId: id,
        teamId: "f1",
        points: 1000,
      }),
    /competition/i,
  );
  execute(s, {
    type: "sell",
    competition: "male",
    playerId: id,
    teamId: "m1",
    points: 90000,
  });
  assert.equal(teamSummary(s, "m1").remaining, 310000);
  assert.equal(teamSummary(s, "m1").count, 1);
  assert.throws(
    () =>
      execute(s, {
        type: "sell",
        competition: "male",
        playerId: id,
        teamId: "m1",
        points: 90000,
      }),
    /current|already/i,
  );
  execute(s, { type: "draw", competition: "male" });
  assert.throws(
    () =>
      execute(s, {
        type: "sell",
        competition: "male",
        playerId: s.competitions[0].currentPlayerId!,
        teamId: "m1",
        points: 1000,
      }),
    /icon/i,
  );
});

test("normal gate requires exactly one elite per team and unsold must be revisited", () => {
  const s = seed();
  assert.throws(
    () => execute(s, { type: "advance", competition: "male" }),
    /icon/i,
  );
  execute(s, { type: "draw", competition: "male" });
  const id = s.competitions[0].currentPlayerId!;
  execute(s, { type: "unsold", competition: "male", playerId: id });
  assert.throws(
    () => execute(s, { type: "advance", competition: "male" }),
    /icon/i,
  );
  execute(s, { type: "requeue", competition: "male" });
  for (const team of ["m1", "m2", "m3"]) {
    execute(s, { type: "draw", competition: "male" });
    execute(s, {
      type: "sell",
      competition: "male",
      playerId: s.competitions[0].currentPlayerId!,
      teamId: team,
      points: 1000,
    });
  }
  execute(s, { type: "advance", competition: "male" });
  assert.equal(s.competitions[0].phase, "normal");
  assert.equal(s.competitions[1].phase, "elite");
  const elite = s.players.find((p) => p.teamId === "m1")!;
  assert.throws(
    () =>
      execute(s, {
        type: "undo",
        competition: "male",
        playerId: elite.id,
        reason: "Wrong price",
      }),
    /players/i,
  );
});

test("invalid points and settings cannot bypass rules; public data excludes private fields", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "female" });
  for (const points of [0, -1, 1.5, NaN, Infinity])
    assert.throws(() =>
      execute(s, {
        type: "sell",
        competition: "female",
        playerId: s.competitions[1].currentPlayerId!,
        teamId: "f1",
        points,
      }),
    );
  assert.throws(
    () =>
      execute(s, {
        type: "settings",
        competition: "female",
        budget: 400000,
        basePoints: 1000,
        squadSize: 11,
      }),
    /started/i,
  );
  assert.equal(JSON.stringify(publicState(s)).includes("groupLink"), false);
  assert.equal(JSON.stringify(publicState(s)).includes("phone"), false);
});

test("undo restores purse, cancels preview and records correction reason", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "male" });
  const id = s.competitions[0].currentPlayerId!;
  execute(s, {
    type: "sell",
    competition: "male",
    playerId: id,
    teamId: "m1",
    points: 10000,
  });
  execute(s, {
    type: "undo",
    competition: "male",
    playerId: id,
    reason: "Recorded wrong team",
  });
  assert.equal(teamSummary(s, "m1").remaining, 400000);
  assert.equal(s.notifications[0].status, "cancelled");
  assert.equal(s.players.find((p) => p.id === id)!.status, "pending");
  assert.match(s.events.at(-1)!.message, /Recorded wrong team/);
  assert.equal(
    JSON.stringify(publicState(s)).includes("Recorded wrong team"),
    false,
  );
});

test("a complete auction fills every squad without overspending and blocks further draws", () => {
  const s = seed();
  s.players.push({
    ...s.players.find((p) => p.competition === "male" && p.tier === "normal")!,
    id: "extra-normal",
    number: 999,
  });
  const teams = ["m1", "m2", "m3"];
  for (const teamId of teams) {
    execute(s, { type: "draw", competition: "male" });
    execute(s, {
      type: "sell",
      competition: "male",
      playerId: s.competitions[0].currentPlayerId!,
      teamId,
      points: 25000,
    });
  }
  execute(s, { type: "advance", competition: "male" });
  assert.throws(
    () => execute(s, { type: "complete", competition: "male" }),
    /fill its squad/i,
  );
  for (const teamId of teams) {
    for (let i = 0; i < 10; i++) {
      execute(s, { type: "draw", competition: "male" });
      execute(s, {
        type: "sell",
        competition: "male",
        playerId: s.competitions[0].currentPlayerId!,
        teamId,
        points: 1000,
      });
    }
  }
  assert.ok(
    s.players.some((p) => p.competition === "male" && p.status === "pending"),
  );
  assert.equal(
    canDrawNext(s, "male"),
    false,
    "Auto-draw stops when squads are full, even with extra pending players",
  );
  execute(s, { type: "complete", competition: "male" });
  assert.equal(s.competitions[0].phase, "complete");
  for (const id of teams) {
    assert.equal(teamSummary(s, id).count, 11);
    assert.equal(teamSummary(s, id).elite, 1);
    assert.equal(teamSummary(s, id).remaining, 365000);
    assert.equal(teamSummary(s, id).maxBid, 0);
  }
  assert.throws(
    () => execute(s, { type: "draw", competition: "male" }),
    /complete/i,
  );
  assert.equal(s.competitions[1].started, false);
});

test("automatic draws stay within the elite round until every team has an elite and an operator advances", () => {
  const s = seed();
  assert.equal(canDrawNext(s, "male"), true);
  for (const teamId of ["m1", "m2", "m3"]) {
    execute(s, { type: "draw", competition: "male" });
    assert.equal(canDrawNext(s, "male"), false);
    execute(s, {
      type: "sell",
      competition: "male",
      teamId,
      playerId: s.competitions[0].currentPlayerId!,
      points: 1000,
    });
  }
  assert.equal(canDrawNext(s, "male"), false);
  assert.equal(s.competitions[0].phase, "elite");
  assert.equal(s.competitions[1].started, false);
  execute(s, { type: "advance", competition: "male" });
  assert.equal(canDrawNext(s, "male"), true);
});

test("setup validation catches elite count mismatch and insufficient pool before first draw", () => {
  const s = seed();
  execute(s, {
    type: "settings",
    competition: "female",
    budget: 500000,
    basePoints: 2000,
    squadSize: 10,
  });
  assert.equal(s.competitions[1].budget, 500000);
  assert.throws(
    () =>
      execute(s, {
        type: "settings",
        competition: "male",
        budget: 10000,
        basePoints: 1000,
        squadSize: 11,
      }),
    /minimum squad/i,
  );
  execute(s, { type: "delete-player", competition: "male", playerId: "mp1" });
  assert.throws(
    () => execute(s, { type: "draw", competition: "male" }),
    /Icon player count/i,
  );
  execute(s, {
    type: "player",
    competition: "male",
    name: "Replacement Player",
    tier: "elite",
    role: "Batter",
    phone: "+919999999999",
    consent: true,
  });
  execute(s, { type: "draw", competition: "male" });
  assert.throws(
    () =>
      execute(s, { type: "delete-team", competition: "male", teamId: "m1" }),
    /starts/i,
  );
});
