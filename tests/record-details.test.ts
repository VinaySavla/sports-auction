import { test } from "node:test";
import assert from "node:assert/strict";
import { execute, publicState, teamSummary } from "../src/lib/auction.ts";
import { formatDecimalStat, imageUrl, playerRatingLabel, PLAYER_TEXT_FIELDS, PLAYER_STAT_FIELDS, PAYMENT_STATUSES } from "../src/lib/player-fields.ts";
import { imageExtension } from "../src/lib/media.ts";
import { seed } from "../src/lib/seed.ts";

test("women’s ratings are public in roster order and male ratings are hidden", () => {
  const s = seed();
  const male = s.players.find(player => player.competition === "male")!;
  male.rating = 5;
  const women = s.players.filter(player => player.competition === "female");
  women[0].rating = 5;
  women[1].rating = 3;
  const projected = publicState(s).players;
  assert.equal(projected.find(player => player.id === male.id)!.rating, undefined);
  assert.equal(playerRatingLabel(male), null);
  assert.deepEqual(projected.filter(player => player.competition === "female").map(player => player.id), women.map(player => player.id));
  assert.deepEqual(projected.filter(player => player.competition === "female").slice(0, 2).map(playerRatingLabel), ["5 out of 5 stars", "3 out of 5 stars"]);
});

test("decimal statistics display two places, including trailing zeros and halfway values", () => {
  assert.equal(formatDecimalStat(0), "0.00");
  assert.equal(formatDecimalStat(1234.5), "1234.50");
  assert.equal(formatDecimalStat(23.125), "23.13");
  assert.equal(formatDecimalStat(1.005), "1.01");
  assert.equal(formatDecimalStat(null), undefined);
  assert.equal(formatDecimalStat(undefined), undefined);
});

test("sheet details persist, blank statistics stay unknown, and registration PII stays private", () => {
  const s = seed();
  const p = s.players[0];
  execute(s, {
    type: "player",
    competition: p.competition,
    playerId: p.id,
    name: p.name,
    role: p.role,
    tier: p.tier,
    photoUrl: "https://example.com/player.jpg",
    firstName: "Sample",
    surname: "Player",
    fatherOrHusbandName: "Private relative",
    dateOfBirth: "2000-05-12",
    residentArea: "Demo District",
    email: "private@example.com",
    paymentStatus: "verified",
    transactionId: "private-transaction",
    paymentScreenshotUrl: "https://example.com/private-payment.png",
    registeredAt: "2026-12-01",
    termsResponse: "Accepted",
    batsmanType: "Right handed",
    average: 23.5,
    economy: 8.2,
    bowlingMatches: 12,
  });
  assert.equal(p.average, 23.5);
  const projected = publicState(s).players.find((v) => v.id === p.id)!;
  assert.equal(projected.photoUrl, p.photoUrl);
  assert.equal(projected.residentArea, "Demo District");
  assert.equal(projected.average, 23.5);
  for (const f of PLAYER_TEXT_FIELDS.filter((f) => f.private))
    assert.equal(f.key in projected, false, `${f.key} must stay private`);
  assert.equal("phone" in projected, false);
  const newIdCount = s.players.length;
  execute(s, {
    type: "player",
    competition: "male",
    name: "New Sample",
    role: "Bowler",
    tier: "normal",
    matches: 12,
    runs: 0,
    wickets: 4,
    average: null,
  });
  assert.equal(s.players.length, newIdCount + 1);
  assert.equal(s.players.at(-1)?.matches, 12);
  assert.equal(s.players.at(-1)?.runs, 0);
});

test("profile corrections during an auction cannot change tier, roster or financial results", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "male" });
  const p = s.players.find((p) => p.id === s.competitions[0].currentPlayerId)!;
  execute(s, {
    type: "sell",
    competition: "male",
    playerId: p.id,
    teamId: "m1",
    points: 4000,
  });
  const before = teamSummary(s, "m1");
  execute(s, {
    type: "player",
    competition: "male",
    playerId: p.id,
    name: "Corrected Sample",
    role: p.role,
    tier: p.tier,
    batsmanType: "Left handed",
    average: 40,
  });
  const t = s.teams.find((t) => t.id === "m1")!;
  execute(s, {
    type: "team",
    competition: "male",
    teamId: t.id,
    name: t.name,
    shortName: t.shortName,
    color: t.color,
    ownerName: "Sample Owner",
    logoUrl: "https://example.com/logo.png",
  });
  assert.deepEqual(teamSummary(s, "m1"), before);
  assert.equal(p.status, "sold");
  assert.equal(p.soldPoints, 4000);
  assert.equal(
    publicState(s).teams.find((t) => t.id === "m1")?.ownerName,
    "Sample Owner",
  );
  assert.throws(
    () =>
      execute(s, {
        type: "player",
        competition: "male",
        playerId: p.id,
        name: p.name,
        role: p.role,
        tier: "normal",
      }),
    /assignments.*locked/,
  );
  assert.throws(
    () =>
      execute(s, {
        type: "player",
        competition: "male",
        name: "Extra",
        role: "Batter",
        tier: "normal",
      }),
    /cannot be added/,
  );
  assert.throws(
    () =>
      execute(s, {
        type: "team",
        competition: "male",
        name: "Extra",
        shortName: "EXT",
        color: "#112233",
      }),
    /cannot be added/,
  );
});

test("invalid statistics and unsafe image links are rejected", () => {
  const s = seed();
  const p = s.players[0];
  for (const value of [-1, NaN, Infinity, 1.2])
    assert.throws(
      () =>
        execute(s, {
          type: "player",
          competition: p.competition,
          playerId: p.id,
          name: p.name,
          role: p.role,
          tier: p.tier,
          matches: value,
        }),
      /whole number/,
    );
  for (const url of [
    "javascript:alert(1)",
    "data:image/svg+xml,evil",
    "http://example.com/x.jpg",
    "/media/../../secret",
    "https://user:pass@example.com/photo",
  ])
    assert.throws(() => imageUrl(url));
  assert.equal(
    imageUrl(
      "https://drive.google.com/file/d/sample_file-123/view?usp=sharing",
    ),
    "https://drive.google.com/thumbnail?id=sample_file-123&sz=w1000",
  );
  assert.throws(
    () => imageExtension(Buffer.from("<svg onload='evil()'>"), "image/svg+xml"),
    /PNG, JPEG or WebP/,
  );
  assert.throws(
    () => imageExtension(Buffer.from("not a png"), "image/png"),
    /PNG, JPEG or WebP/,
  );
  assert.equal(
    imageExtension(Buffer.from([255, 216, 255, 224]), "image/jpeg"),
    "jpg",
  );
});

test("registration names and category are the source for public display, without leaking the relative's name", () => {
  const s = seed();
  const p = s.players[0];
  const command = {
    type: "player", competition: p.competition, playerId: p.id,
    name: "Outdated duplicate name", firstName: "New First", surname: "Surname",
    fatherOrHusbandName: "Private Relative", role: "Batter", tier: p.tier,
    batsmanType: "Left handed", bowlerType: "Right handed",
  };
  execute(s, command);
  assert.equal(p.name, "New First Surname");
  assert.equal(p.category, "Batsman");
  assert.equal(publicState(s).players.find((value) => value.id === p.id)!.name, p.name);
  assert.equal("fatherOrHusbandName" in publicState(s).players[0], false);
  assert.throws(() => execute(s, {...command, batsmanType: "Invalid choice"}), /Left handed or Right handed/);
  assert.equal(p.batsmanType, "Left handed");
  p.bowlerType = "Legacy bowling answer";
  execute(s, {...command, bowlerType: "Legacy bowling answer"});
  assert.equal(p.bowlerType, "Legacy bowling answer");
});

test("only the eight requested statistics are exposed and payment status is restricted", () => {
  assert.deepEqual(PLAYER_STAT_FIELDS.map((f) => f.label), [
    "Batting_Matched", "Batting_Runs", "Batting_Average", "Batting_StrikeRate",
    "Bowling_Matches", "Bowling_Wickets", "Bowling_Average", "Bowling_Economy",
  ]);
  const s = seed();
  const p = s.players[0];
  Object.assign(p, { innings: 12, bestBowling: "3/12", battingTeam: "Old team" });
  const projected = publicState(s).players[0];
  for (const key of ["innings", "bestBowling", "battingTeam"])
    assert.equal(key in projected, false);
  const command = {type:"player", competition:p.competition, playerId:p.id, name:p.name, role:p.role, tier:p.tier};
  for (const paymentStatus of PAYMENT_STATUSES) {
    execute(s, {...command, paymentStatus});
    assert.equal(p.paymentStatus, paymentStatus);
  }
  assert.throws(() => execute(s, {...command, paymentStatus:"arbitrary"}), /payment status/);
  assert.equal(p.paymentStatus, "needs attention");
  assert.equal("paymentStatus" in publicState(s).players[0], false);
});
