import { test } from "node:test";
import assert from "node:assert/strict";
import { seed } from "../src/lib/seed.ts";
import { execute, publicState, teamSummary } from "../src/lib/auction.ts";
import { normalizeWhatsAppNumber } from "../src/lib/player-fields.ts";
import { ownerSelectionMessages } from "../src/lib/owner-selection-messages.ts";
import { selectionMessage } from "../src/lib/whatsapp.ts";
import type { State, Command } from "../src/lib/types.ts";

const playerEdit = (s: State, id: string): Command => {
  const p = s.players.find((p) => p.id === id)!;
  return { type: "player", competition: p.competition, playerId: id, name: p.name, role: p.role, tier: p.tier };
};
const teamEdit = (s: State, id: string): Command => {
  const t = s.teams.find((t) => t.id === id)!;
  return { type: "team", competition: t.competition, teamId: id, name: t.name, shortName: t.shortName, color: t.color };
};
const icons = (s: State) => s.players.filter((p) => p.competition === "male" && p.tier === "elite");
function assignIcons(s: State) {
  icons(s).forEach((p, i) => execute(s, { ...playerEdit(s, p.id), reason: "Confirmed event result",
    assignments: [{ playerId: p.id, teamId: `m${i + 1}`, points: 5000 }] }));
  execute(s, { type: "advance", competition: "male" });
}

test("the owner-side batch includes only ready, unsent confirmations in the selected competition", () => {
  const s = seed();
  s.sampleData = false;
  const maleTeam = s.teams.find(team => team.competition === "male")!;
  const femaleTeam = s.teams.find(team => team.competition === "female")!;
  maleTeam.groupLink = femaleTeam.groupLink = "https://chat.whatsapp.com/example";
  const players = [
    ...s.players.filter(player => player.competition === "male").slice(0, 4),
    s.players.find(player => player.competition === "female")!,
  ];
  players.forEach((player, index) => {
    const team = player.competition === "male" ? maleTeam : femaleTeam;
    Object.assign(player, {
      ownerSide: index !== 3,
      status: "sold",
      teamId: team.id,
      soldPoints: 1000,
      phone: "9876543210",
      consent: index !== 2,
    });
    s.notifications.push({
      id: `notification-${index}`, playerId: player.id, teamId: team.id, points: 1000,
      at: new Date().toISOString(), status: "preview",
      delivery: index === 1 ? "accepted" : undefined,
    });
  });
  assert.deepEqual(ownerSelectionMessages(s, "male"), { total: 3, readyIds: ["notification-0"] });
  assert.deepEqual(ownerSelectionMessages(s, "female"), { total: 1, readyIds: ["notification-4"] });

  s.notifications[0].points = 2000;
  femaleTeam.groupLink = "";
  assert.deepEqual(ownerSelectionMessages(s, "male"), { total: 2, readyIds: [] });
  assert.deepEqual(ownerSelectionMessages(s, "female"), { total: 1, readyIds: [] });
});

test("player edits assign a team, correct points, refund kitty and replace notification previews", () => {
  const s = seed();
  const p = icons(s)[0];
  execute(s, { ...playerEdit(s, p.id),
    assignments: [{ playerId: p.id, teamId: "m1", points: 5000 }] });
  assert.equal(p.id, s.players.find((v) => v.id === p.id)!.id);
  assert.equal(s.players.find((v) => v.id === p.id)!.status, "sold");
  assert.equal(teamSummary(s, "m1").remaining, 395000);
  assert.equal(s.competitions[0].started, false);
  execute(s, { ...playerEdit(s, p.id), reason: "Corrected winning points",
    assignments: [{ playerId: p.id, teamId: "m1", points: 8000 }] });
  assert.equal(teamSummary(s, "m1").remaining, 392000);
  assert.equal(s.notifications.filter((n) => n.status === "preview").length, 1);
  assert.equal(s.notifications.filter((n) => n.status === "cancelled").length, 1);
  assert.equal(publicState(s).players.find((v) => v.id === p.id)!.soldPoints, 8000);
  assert.ok(s.events.some((e) => e.message.includes("Corrected winning points")));
  assert.equal(s.competitions[0].lastResultPlayerId ?? null, null);
});

test("team edits can transfer players atomically and preserve one Icon per team", () => {
  const s = seed();
  assignIcons(s);
  const [first, second] = icons(s);
  execute(s, { ...teamEdit(s, "m1"),
    assignments: [
      { playerId: first.id, teamId: "m2", points: 6000 },
      { playerId: second.id, teamId: "m1", points: 7000 },
    ] });
  assert.equal(s.players.find((p) => p.id === first.id)!.teamId, "m2");
  assert.equal(s.players.find((p) => p.id === second.id)!.teamId, "m1");
  assert.equal(teamSummary(s, "m1").elite, 1);
  assert.equal(teamSummary(s, "m2").elite, 1);
  assert.equal(teamSummary(s, "m1").remaining, 393000);
});

test("invalid assignment edits preserve the entire profile and auction state", () => {
  const s = seed();
  const p = icons(s)[0];
  const before = structuredClone(s);
  const valid = { playerId: p.id, teamId: "m1", points: 1000 };
  for (const change of [
    { ...valid, points: 999 }, { ...valid, points: 1000.5 },
    { ...valid, points: 400000 }, { ...valid, teamId: "f1" },
    { ...valid, teamId: "missing" }, { ...valid, playerId: icons(s)[1].id },
  ]) {
    assert.throws(() => execute(s, { ...playerEdit(s, p.id), name: "Must not persist",
      reason: "Test correction", assignments: [change] }));
    assert.deepEqual(s, before);
  }
  assert.throws(() => execute(s, { ...playerEdit(s, p.id), reason: "Test", assignments: [valid, valid] }));
  assert.deepEqual(s, before);
});

test("a pre-auction regular assignment leaves setup open and prepares the WhatsApp selection", () => {
  const s = seed();
  s.sampleData = false;
  const normal = s.players.find((p) => p.competition === "male" && p.tier === "normal")!;
  const team = s.teams.find((t) => t.id === "m1")!;
  team.groupLink = "https://chat.whatsapp.com/TestInvite";
  const competition = s.competitions.find((c) => c.id === "male")!;
  s.players = s.players.filter((p) => p.id !== icons(s)[0].id);
  const command = { ...playerEdit(s, normal.id),
    phone: "9876543210", consent: true, assignments: [{ playerId: normal.id, teamId: team.id, points: 5000 }] };
  execute(s, command);
  assert.deepEqual(s.competitions.find((c) => c.id === "male"), competition);
  assert.equal(teamSummary(s, team.id).remaining, 395000);
  assert.equal(teamSummary(s, team.id).count, 1);
  const notification = s.notifications.at(-1)!;
  const message = selectionMessage(s, notification.id);
  assert.equal(message.recipient, "919876543210");
  assert.deepEqual(message.fields, [normal.name, team.name, "5000", team.groupLink]);
  execute(s, command);
  assert.equal(s.notifications.length, 1);
  const assignedPlayer = s.players.find((p) => p.id === normal.id)!;
  assignedPlayer.consent = false;
  assert.throws(() => selectionMessage(s, notification.id), /permission/i);
  execute(s, { ...playerEdit(s, normal.id), phone: "987654321", consent: true });
  assert.equal(s.players.find((p) => p.id === normal.id)!.phone, "987654321");
  assert.throws(() => selectionMessage(s, notification.id), /valid WhatsApp number/i);
});

test("the Icons round accepts direct regular assignments and preserves its draw and reserved squad spot", () => {
  const s = seed();
  s.sampleData = false;
  const normals = s.players.filter((p) => p.competition === "male" && p.tier === "normal");
  assert.throws(() => execute(s, { ...teamEdit(s, "m1"), reason: "Preselected squad",
    assignments: normals.slice(0, 11).map(({ id }) => ({ playerId: id, teamId: "m1", points: 1000 })) }), /reserve.*Icon/i);
  execute(s, { type: "draw", competition: "male" });
  const iconId = s.competitions[0].currentPlayerId;
  const [first, second] = normals;
  const invite = "https://chat.whatsapp.com/TestInvite?s=cl&p=a&iam=2";
  execute(s, { ...playerEdit(s, first.id), consent: true, phone: "9876543210",
    assignments: [{ playerId: first.id, teamId: "m1", points: 1000 }] });
  execute(s, { ...playerEdit(s, second.id), consent: true, phone: "9876543211" });
  execute(s, { ...teamEdit(s, "m1"), groupLink: invite,
    assignments: [{ playerId: second.id, teamId: "m1", points: 2000 }] });
  assert.equal(s.competitions[0].phase, "elite");
  assert.equal(s.competitions[0].currentPlayerId, iconId);
  assert.equal(teamSummary(s, "m1").count, 2);
  assert.equal(teamSummary(s, "m1").spent, 3000);
  assert.deepEqual(s.notifications.map(({ id }) => selectionMessage(s, id).recipient), ["919876543210", "919876543211"]);
  assert.deepEqual(s.notifications.map(({ id }) => selectionMessage(s, id).fields[3]), [invite, invite]);
});

test("team invite links accept other web hosts and reject unsafe schemes", () => {
  const s = seed();
  for (const groupLink of ["https://example.com/invite?team=power#join", "http://example.com/invite", ""]) {
    execute(s, { ...teamEdit(s, "m1"), groupLink });
    execute(s, teamEdit(s, "m1"));
    assert.equal(s.teams.find((team) => team.id === "m1")!.groupLink, groupLink);
  }
  for (const groupLink of ["javascript:alert(1)", "data:text/html,test", "https://", "https://user:pass@example.com"]) {
    assert.throws(() => execute(s, { ...teamEdit(s, "m1"), groupLink }), /valid link/i);
  }
});

test("unassigning from either editor refunds the bid, reopens the roster spot and cancels the notification", () => {
  for (const editor of ["player", "team"]) {
    const s = seed();
    s.sampleData = false;
    const player = s.players.find(p => p.competition === "male" && p.tier === "normal")!;
    const team = s.teams.find(t => t.id === "m1")!;
    execute(s, { ...playerEdit(s, player.id), phone: "9876543210", consent: true,
      assignments: [{ playerId: player.id, teamId: team.id, points: 5000 }] });
    const original = s.notifications[0];
    if (editor === "team") Object.assign(original, { delivery: "accepted", messageId: "test-message" });
    const unassign = [{ playerId: player.id, teamId: null, points: 0 }];
    const before = structuredClone(s);
    assert.throws(() => execute(s, { ...teamEdit(s, "m2"), assignments: unassign }), /edited team/i);
    assert.deepEqual(s, before);
    execute(s, { ...(editor === "player" ? playerEdit(s, player.id) : teamEdit(s, team.id)), assignments: unassign });
    const updated = s.players.find(p => p.id === player.id)!;
    assert.deepEqual([updated.status, updated.teamId, updated.soldPoints], ["pending", null, 0]);
    assert.deepEqual([teamSummary(s, team.id).remaining, teamSummary(s, team.id).count], [400000, 0]);
    assert.deepEqual(s.notifications, [{ ...original, status: "cancelled" }]);
    assert.throws(() => selectionMessage(s, original.id), /unavailable/i);
    assert.equal(s.events.at(-1)?.action, "assignment");
  }
});

test("unassigning the only Icon after the Icons round leaves the assignment intact", () => {
  const s = seed();
  assignIcons(s);
  const player = icons(s)[0];
  const before = structuredClone(s);
  assert.throws(() => execute(s, { ...playerEdit(s, player.id),
    assignments: [{ playerId: player.id, teamId: null, points: 0 }] }), /retain exactly one Icon/i);
  assert.deepEqual(s, before);
});

test("WhatsApp numbers normalize without requiring an Indian country code", () => {
  for (const phone of ["9876543210", "91 9876543210", "+91 (98765) 43210", "98765-43210"])
    assert.equal(normalizeWhatsAppNumber(phone), "919876543210");
  assert.equal(normalizeWhatsAppNumber("+12025550103"), "12025550103");
  assert.equal(normalizeWhatsAppNumber("987654321"), null);
});

test("team editing cannot change unrelated allocations or exceed squad limits", () => {
  const s = seed();
  assignIcons(s);
  const othersIcon = icons(s)[2];
  const before = structuredClone(s);
  assert.throws(() => execute(s, { ...teamEdit(s, "m1"), reason: "Wrong scope",
    assignments: [{ playerId: othersIcon.id, teamId: "m2", points: 1000 }] }), /edited team/i);
  assert.deepEqual(s, before);
  const normals = s.players.filter((p) => p.competition === "male" && p.tier === "normal");
  execute(s, { ...teamEdit(s, "m1"), reason: "Recorded remaining squad",
    assignments: normals.slice(0, 10).map((p) => ({ playerId: p.id, teamId: "m1", points: 1000 })) });
  const full = structuredClone(s);
  assert.throws(() => execute(s, { ...teamEdit(s, "m1"), reason: "Too many",
    assignments: [{ playerId: normals[10].id, teamId: "m1", points: 1000 }] }), /squad/i);
  assert.deepEqual(s, full);
});

test("completed auctions permit valid price corrections without reopening or changing squad sizes", () => {
  const s = seed();
  assignIcons(s);
  const normals = s.players.filter((p) => p.competition === "male" && p.tier === "normal");
  for (let i = 0; i < 3; i++) execute(s, { ...teamEdit(s, `m${i + 1}`), reason: "Completed squad",
    assignments: normals.slice(i * 10, i * 10 + 10).map((p) => ({ playerId: p.id, teamId: `m${i + 1}`, points: 1000 })) });
  execute(s, { type: "complete", competition: "male" });
  execute(s, { ...playerEdit(s, normals[0].id), reason: "Corrected recorded bid",
    assignments: [{ playerId: normals[0].id, teamId: "m1", points: 3000 }] });
  assert.equal(s.competitions[0].phase, "complete");
  assert.equal(teamSummary(s, "m1").count, 11);
  assert.equal(teamSummary(s, "m1").remaining, 383000);
  const before = structuredClone(s);
  assert.throws(() => execute(s, { ...teamEdit(s, "m1"), reason: "Incomplete transfer",
    assignments: [{ playerId: normals[0].id, teamId: "m2", points: 3000 }] }), /squad/i);
  assert.deepEqual(s, before);
  execute(s, { ...teamEdit(s, "m1"), reason: "Completed squad swap",
    assignments: [{ playerId: normals[0].id, teamId: "m2", points: 3000 },
      { playerId: normals[10].id, teamId: "m1", points: 2000 }] });
  assert.equal(s.competitions[0].phase, "complete");
  assert.equal(teamSummary(s, "m1").count, 11);
  assert.equal(teamSummary(s, "m2").count, 11);
});

test("manual assignment consumes the current draw and blocks a second Icon for that team", () => {
  const s = seed();
  execute(s, { type: "draw", competition: "male" });
  const id = s.competitions[0].currentPlayerId!;
  execute(s, { ...playerEdit(s, id), reason: "Entered from player editor",
    assignments: [{ playerId: id, teamId: "m1", points: 2000 }] });
  assert.equal(s.competitions[0].currentPlayerId, null);
  assert.equal(s.competitions[0].drawAnimation, undefined);
  const before = structuredClone(s);
  const another = icons(s).find((p) => p.id !== id)!;
  assert.throws(() => execute(s, { ...playerEdit(s, another.id), reason: "Invalid second Icon",
    assignments: [{ playerId: another.id, teamId: "m1", points: 1000 }] }), /only one Icon/i);
  assert.deepEqual(s, before);
  execute(s, { ...playerEdit(s, id), assignments: [{ playerId: id, teamId: "m1", points: 2000 }] });
  assert.equal(s.notifications.length, before.notifications.length);
});

test("assignment reasons remain private even when names or notes resemble public auction messages", () => {
  const s = seed();
  const p = icons(s)[0];
  execute(s, { ...playerEdit(s, p.id), name: "Drew Example", reason: "Private note: selected by the wrong owner",
    assignments: [{ playerId: p.id, teamId: "m1", points: 1000 }] });
  assert.ok(s.events.some((event) => event.action === "assignment"));
  assert.equal(publicState(s).events.some((event) => event.action === "assignment"), false);
  assert.equal(JSON.stringify(publicState(s)).includes("Private note"), false);
});
