import type { Command, Gender, Player, State } from "./types.ts";
import {
  imageUrl,
  PLAYER_STAT_FIELDS,
  PLAYER_TEXT_FIELDS,
  PLAYER_ROLES,
  HANDEDNESS,
  PAYMENT_STATUSES,
  tierLabel,
} from "./player-fields.ts";
import { HttpError } from "./errors.ts";
import { applyAssignments } from "./assignments.ts";
import { assertState } from "./state-validation.ts";
import { isTeamInviteUrl } from "./team-invite.ts";

export const formatPoints = (n: number) =>
  new Intl.NumberFormat("en-IN").format(n);
export const auctionResetPhrase = (gender: Gender) => gender === "male" ? "RESET MEN" : "RESET WOMEN";
export function teamSummary(s: State, id: string) {
  const team = s.teams.find((t) => t.id === id)!;
  const c = s.competitions.find((c) => c.id === team.competition)!;
  const players = s.players.filter(
    (p) => p.teamId === id && p.status === "sold",
  );
  const spent = players.reduce((sum, p) => sum + p.soldPoints, 0);
  return {
    count: players.length,
    elite: players.filter((p) => p.tier === "elite").length,
    spent,
    remaining: c.budget - spent,
    maxBid: Math.max(
      0,
      players.length >= c.squadSize
        ? 0
        : c.budget - spent - (c.squadSize - players.length - 1) * c.basePoints,
    ),
  };
}
function requireThat(value: unknown, message: string): asserts value {
  if (!value) throw new HttpError(400, message);
}
function integer(
  value: unknown,
  min: number,
  max: number,
  label: string,
): asserts value is number {
  requireThat(
    typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= min &&
      value <= max,
    `${label} must be a whole number between ${min} and ${max}.`,
  );
}
function text(value: unknown, label: string, max = 80): string {
  requireThat(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.trim().length <= max,
    `${label} is required (up to ${max} characters).`,
  );
  return value.trim();
}
export function publicState(s: State): State {
  const lastReset = {
    male: s.events.findLastIndex(e => e.action === "reset-auction" && e.competition === "male"),
    female: s.events.findLastIndex(e => e.action === "reset-auction" && e.competition === "female"),
  };
  return {
    version: s.version,
    season: s.season,
    sampleData: s.sampleData,
    competitions: s.competitions,
    teams: s.teams.map((t) => ({
      id: t.id,
      competition: t.competition,
      name: t.name,
      shortName: t.shortName,
      color: t.color,
      logoUrl: t.logoUrl,
      ownerName: t.ownerName,
      ownerPhotoUrl: t.ownerPhotoUrl,
    })),
    players: s.players.map((p) => ({
      id: p.id,
      number: p.number,
      competition: p.competition,
      name: p.name,
      role: p.role,
      tier: p.tier,
      status: p.status,
      teamId: p.teamId,
      soldPoints: p.soldPoints,
      matches: p.matches,
      runs: p.runs,
      wickets: p.wickets,
      strikeRate: p.strikeRate,
      photoUrl: p.photoUrl,
      ...(p.competition === "female" && p.rating !== undefined ? { rating: p.rating } : {}),
      ...Object.fromEntries(
        PLAYER_TEXT_FIELDS.filter((f) => !f.private).map((f) => [
          f.key,
          p[f.key],
        ]),
      ),
      ...Object.fromEntries(PLAYER_STAT_FIELDS.map((f) => [f.key, p[f.key]])),
    })),
    events: s.events
      .filter((e, index) => index > lastReset[e.competition])
      .filter((e) =>
        e.action ? ["draw", "sell", "unsold", "advance", "complete"].includes(e.action) : /^(Drew |.* selected by |.* marked unsold\.|(?:Elite|Icons) round complete\.|Auction completed\.)/.test(
          e.message,
        ),
      )
      .slice(-100)
      .map((e) => ({ ...e, actor: "Organizer" })),
    notifications: [],
  };
}
export function readiness(s: State, gender: Gender): string[] {
  const c = s.competitions.find((c) => c.id === gender)!;
  const teams = s.teams.filter((t) => t.competition === gender);
  const players = s.players.filter((p) => p.competition === gender);
  const errors: string[] = [];
  if (!teams.length) errors.push("Add at least one team.");
  if (players.filter((p) => p.tier === "elite").length !== teams.length)
    errors.push("Icon player count must equal team count.");
  if (players.length < teams.length * c.squadSize)
    errors.push(
      `At least ${teams.length * c.squadSize} players are needed to fill every squad.`,
    );
  if (c.budget < c.squadSize * c.basePoints)
    errors.push("Budget cannot cover the minimum squad cost.");
  return errors;
}

export function canDrawNext(s: State, gender: Gender): boolean {
  const c = s.competitions.find((c) => c.id === gender)!;
  return (
    c.phase !== "complete" &&
    !c.currentPlayerId &&
    readiness(s, gender).length === 0 &&
    s.players.some(
      (p) =>
        p.competition === gender &&
        p.tier === c.phase &&
        p.status === "pending",
    ) &&
    s.teams.some(
      (t) =>
        t.competition === gender && teamSummary(s, t.id).count < c.squadSize,
    )
  );
}

export function canGoBack(s: State, gender: Gender): boolean {
  const c = s.competitions.find((c) => c.id === gender)!;
  return (
    c.phase !== "complete" &&
    !!c.lastResultEventId &&
    s.events.some(
      (e) =>
        e.id === c.lastResultEventId &&
        (e.action === "sell" || e.action === "unsold") &&
        e.playerId === c.lastResultPlayerId,
    ) &&
    !s.events
      .slice(s.events.findIndex((e) => e.id === c.lastResultEventId) + 1)
      .some(
        (e) =>
          e.competition === gender &&
          e.action !== "draw" &&
          e.action !== "player" &&
          e.action !== "team" &&
          !(!e.action && e.message.startsWith("Drew ")),
      ) &&
    s.players.some(
      (p) =>
        p.competition === gender &&
        p.id === c.lastResultPlayerId &&
        p.tier === c.phase &&
        (p.status === "sold" || p.status === "unsold"),
    )
  );
}

export function execute(s: State, cmd: Command, actor = "Admin"): void {
  requireThat(
    cmd && (cmd.competition === "male" || cmd.competition === "female"),
    "Choose a valid competition.",
  );
  if (cmd.assignments !== undefined) {
    requireThat((cmd.type === "player" && !!cmd.playerId) || (cmd.type === "team" && !!cmd.teamId),
      "Save the player or team before editing assignments.");
    requireThat(Array.isArray(cmd.assignments) && cmd.assignments.length <= 60, "Supply up to 60 assignment changes.");
    const staged = structuredClone(s);
    const profile = { ...cmd };
    delete profile.assignments;
    execute(staged, profile, actor);
    applyAssignments(staged, cmd, actor);
    assertState(staged);
    Object.assign(s, staged);
    return;
  }
  const c = s.competitions.find((c) => c.id === cmd.competition)!;
  const teams = s.teams.filter((t) => t.competition === c.id);
  const players = s.players.filter((p) => p.competition === c.id);
  const player = players.find((p) => p.id === cmd.playerId);
  let message = "";
  const eventId = crypto.randomUUID();
  if (cmd.type === "reset-auction") {
    requireThat(
      cmd.confirmation === (s.sampleData ? "RESET" : auctionResetPhrase(c.id)),
      "Confirm the reset for this competition first.",
    );
    const resetPlayers = new Set<string>();
    let retained = 0;
    for (const p of players) {
      if (p.ownerSide && p.status === "sold") {
        retained++;
        continue;
      }
      resetPlayers.add(p.id);
      p.status = "pending";
      p.teamId = null;
      p.soldPoints = 0;
    }
    for (const n of s.notifications) {
      if (resetPlayers.has(n.playerId) && n.status === "preview")
        n.status = "cancelled";
    }
    c.phase = "elite";
    c.started = false;
    c.currentPlayerId = null;
    c.lastResultPlayerId = null;
    c.lastResultEventId = null;
    message = `Auction reset. Owner-side selections retained: ${retained}.`;
  } else if (cmd.type === "back") {
    requireThat(
      canGoBack(s, c.id),
      "There is no result to undo in this round.",
    );
    requireThat(
      cmd.playerId === c.lastResultPlayerId,
      "The last result changed. Review the current auction before going back.",
    );
    const previous = players.find((p) => p.id === c.lastResultPlayerId)!;
    const next = players.find((p) => p.id === c.currentPlayerId);
    if (next) next.status = "pending";
    for (const n of s.notifications)
      if (n.playerId === previous.id && n.status === "preview")
        n.status = "cancelled";
    previous.status = "current";
    previous.teamId = null;
    previous.soldPoints = 0;
    c.currentPlayerId = previous.id;
    c.lastResultPlayerId = null;
    c.lastResultEventId = null;
    message = `Returned to ${previous.name}. Last result undone using Back.`;
  } else if (cmd.type === "draw") {
    requireThat(c.phase !== "complete", "This auction is complete.");
    requireThat(
      !c.currentPlayerId,
      "Finish the current player before drawing again.",
    );
    const errors = readiness(s, c.id);
    requireThat(!errors.length, errors.join(" "));
    const pool = players.filter(
      (p) => p.tier === c.phase && p.status === "pending",
    );
    requireThat(
      pool.length,
      "No pending players in this round. Requeue unsold players or finish the round.",
    );
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    const drawn = pool[Math.floor((values[0] / 4294967296) * pool.length)];
    drawn.status = "current";
    c.currentPlayerId = drawn.id;
    c.started = true;
    const startsAt = Date.now() + 350;
    c.drawAnimation = { id: eventId, playerId: drawn.id, startsAt, revealsAt: startsAt + 900 };
    message = `Drew ${drawn.name} for the ${tierLabel(c.phase)} round.`;
  } else if (cmd.type === "sell" || cmd.type === "unsold") {
    requireThat(
      player && player.id === c.currentPlayerId && player.status === "current",
      "This is no longer the current player. Refresh before recording a result.",
    );
    if (cmd.type === "sell") {
      const team = teams.find((t) => t.id === cmd.teamId);
      requireThat(team, "Choose a team from this competition.");
      const summary = teamSummary(s, team.id);
      requireThat(
        player.tier === c.phase,
        "Player does not belong to this round.",
      );
      requireThat(
        summary.count < c.squadSize,
        "This team already has a full squad.",
      );
      requireThat(
        player.tier !== "elite" || summary.elite === 0,
        "This team already has its icon player.",
      );
      requireThat(
        player.tier !== "normal" || summary.elite === 1,
        "This team needs exactly one icon player first.",
      );
      integer(cmd.points, c.basePoints, 100000000, "Winning points");
      requireThat(
        cmd.points <= summary.maxBid,
        `Bid exceeds the allowed maximum of ${formatPoints(summary.maxBid)}. Reserve base points for remaining squad places.`,
      );
      player.status = "sold";
      player.teamId = team.id;
      player.soldPoints = cmd.points;
      s.notifications.push({
        id: crypto.randomUUID(),
        playerId: player.id,
        teamId: team.id,
        points: cmd.points,
        at: new Date().toISOString(),
        status: "preview",
      });
      message = `${player.name} selected by ${team.name} for ${formatPoints(cmd.points)} points.`;
    } else {
      player.status = "unsold";
      message = `${player.name} marked unsold.`;
    }
    c.currentPlayerId = null;
    c.lastResultPlayerId = player.id;
    c.lastResultEventId = eventId;
  } else if (cmd.type === "advance") {
    requireThat(!c.currentPlayerId, "Finish the current player first.");
    requireThat(
      c.phase === "elite",
      "Only the icons round can advance to players.",
    );
    requireThat(
      teams.length && teams.every((t) => teamSummary(s, t.id).elite === 1),
      "Every team must have exactly one icon player before the players round.",
    );
    if (!c.started) {
      const issues = readiness(s, c.id);
      requireThat(!issues.length, issues.join(" "));
    }
    c.phase = "normal";
    c.started = true;
    c.lastResultPlayerId = null;
    c.lastResultEventId = null;
    message = "Icons round complete. Players round unlocked.";
  } else if (cmd.type === "complete") {
    requireThat(
      c.phase === "normal" && !c.currentPlayerId,
      "Finish the current player in the players round first.",
    );
    requireThat(
      teams.every((t) => teamSummary(s, t.id).count === c.squadSize),
      "Every team must fill its squad before completing the auction.",
    );
    c.phase = "complete";
    c.lastResultPlayerId = null;
    c.lastResultEventId = null;
    message = "Auction completed. All squads are full.";
  } else if (cmd.type === "requeue") {
    requireThat(
      !c.currentPlayerId && c.phase !== "complete",
      "Finish the current player before requeueing.",
    );
    const unsold = players.filter(
      (p) => p.status === "unsold" && p.tier === c.phase,
    );
    requireThat(unsold.length, "There are no unsold players in this round.");
    unsold.forEach((p) => {
      p.status = "pending";
    });
    c.lastResultPlayerId = null;
    c.lastResultEventId = null;
    message = `${unsold.length} unsold players returned to the ${tierLabel(c.phase)} pool.`;
  } else if (cmd.type === "undo") {
    requireThat(
      player && (player.status === "sold" || player.status === "unsold"),
      "Only a sold or unsold result can be reversed.",
    );
    requireThat(
      !c.currentPlayerId,
      "Finish the current player before correcting an earlier result.",
    );
    requireThat(c.phase !== "complete", "Completed auctions are locked.");
    requireThat(
      !(player.tier === "elite" && c.phase === "normal"),
      "Icon results are locked after the players round starts.",
    );
    const reason = text(cmd.reason, "Correction reason", 240);
    s.notifications
      .filter((n) => n.playerId === player.id && n.status === "preview")
      .forEach((n) => {
        n.status = "cancelled";
      });
    player.status = "pending";
    player.teamId = null;
    player.soldPoints = 0;
    c.lastResultPlayerId = null;
    c.lastResultEventId = null;
    message = `Reversed ${player.name} result: ${reason}`;
  } else if (cmd.type === "settings") {
    requireThat(
      !c.started,
      "Rules are locked because this competition has started.",
    );
    integer(cmd.budget, 1, 100000000, "Team budget");
    integer(cmd.basePoints, 1, 1000000, "Base points");
    integer(cmd.squadSize, 1, 30, "Squad size");
    requireThat(
      cmd.budget >= cmd.basePoints * cmd.squadSize,
      "Budget cannot cover the minimum squad cost.",
    );
    c.budget = cmd.budget;
    c.basePoints = cmd.basePoints;
    c.squadSize = cmd.squadSize;
    message = "Competition rules updated.";
  } else if (cmd.type === "team") {
    requireThat(
      !c.started || !!cmd.teamId,
      "Teams cannot be added after this competition has started.",
    );
    const existing = cmd.teamId ? teams.find((t) => t.id === cmd.teamId) : null;
    requireThat(!cmd.teamId || existing, "Team not found.");
    const name = text(cmd.name, "Team name");
    const shortName = text(cmd.shortName, "Team initials", 3).toUpperCase();
    requireThat(
      !teams.some(
        (t) =>
          t.id !== existing?.id && t.name.toLowerCase() === name.toLowerCase(),
      ),
      "A team with this name already exists.",
    );
    requireThat(
      typeof cmd.color === "string" && /^#[0-9a-f]{6}$/i.test(cmd.color),
      "Choose a valid team color.",
    );
    const groupLink = optionalText(cmd.groupLink ?? existing?.groupLink, "Team invite link", 2048);
    requireThat(!groupLink || isTeamInviteUrl(groupLink), "Enter a valid link starting with https:// or http://.");
    const team = {
      id: existing?.id ?? crypto.randomUUID(),
      competition: c.id,
      name,
      shortName,
      color: cmd.color,
      groupLink,
      ownerName: optionalText(
        cmd.ownerName ?? existing?.ownerName,
        "Owner name",
      ),
      logoUrl: imageUrl(
        optionalText(cmd.logoUrl ?? existing?.logoUrl, "Team logo", 2048),
      ),
      ownerPhotoUrl: imageUrl(
        optionalText(
          cmd.ownerPhotoUrl ?? existing?.ownerPhotoUrl,
          "Owner photo",
          2048,
        ),
      ),
    };
    if (existing) Object.assign(existing, team);
    else s.teams.push(team);
    message = `${name} ${existing ? "updated" : "added"}.`;
  } else if (cmd.type === "player") {
    requireThat(
      !c.started || !!player,
      "Players cannot be added after this competition has started.",
    );
    requireThat(
      !cmd.playerId || player,
      "Player not found in this competition.",
    );
    requireThat(
      cmd.tier === "elite" || cmd.tier === "normal",
      "Choose icon or players.",
    );
    requireThat(
      !c.started || cmd.tier === player?.tier,
      "Icon/players assignments are locked after the competition starts.",
    );
    requireThat(
      PLAYER_ROLES.some((role) => role.value === cmd.role),
      "Choose a valid playing role.",
    );
    const phone = cmd.phone === undefined ? player?.phone || "" : optionalText(cmd.phone, "WhatsApp number", 80);
    const fields = {
      name: text(
        cmd.firstName !== undefined || cmd.surname !== undefined
          ? [cmd.firstName ?? player?.firstName, cmd.surname ?? player?.surname]
              .filter((v) => typeof v === "string" && v.trim())
              .join(" ")
          : cmd.name,
        "Player name",
      ),
      role: cmd.role!,
      category: PLAYER_ROLES.find((r) => r.value === cmd.role)!.label,
      paymentStatus: player?.paymentStatus || "pending",
      tier: cmd.tier,
      phone,
      consent: cmd.consent === undefined ? player?.consent === true : cmd.consent === true,
      photoUrl: imageUrl(
        optionalText(cmd.photoUrl ?? player?.photoUrl, "Player photo", 2048),
      ),
    };
    for (const f of PLAYER_TEXT_FIELDS) {
      // Category is the registration form's playing role, not another answer.
      if (f.key === "category") continue;
      if (cmd[f.key] === undefined) continue;
      const value = optionalText(
        cmd[f.key],
        f.label,
        f.type === "url" ? 2048 : 300,
      );
      if (f.key === "paymentStatus")
        requireThat(
          PAYMENT_STATUSES.some((status) => status === value),
          "Choose verified, pending or needs attention for payment status.",
        );
      if (f.key === "batsmanType" || f.key === "bowlerType")
        requireThat(
          !value || HANDEDNESS.some((option) => option === value) || value === player?.[f.key],
          `Choose Left handed or Right handed for ${f.label.toLowerCase()}.`,
        );
      if (value && f.type === "url") {
        const url = new URL(value);
        requireThat(
          url.protocol === "https:" && !url.username && !url.password,
          "Use an HTTPS document link.",
        );
      }
      if (value && f.type === "email")
        requireThat(
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
          "Enter a valid email address.",
        );
      if (value && f.type === "date")
        requireThat(
          /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)),
          "Enter a valid birth date.",
        );
      Object.assign(fields, { [f.key]: value });
    }
    for (const f of PLAYER_STAT_FIELDS) {
      const value = cmd[f.key];
      if (value === undefined) continue;
      requireThat(
        value === null ||
          (typeof value === "number" &&
            Number.isFinite(value) &&
            value >= 0 &&
            value <= 100000000 &&
            (!f.integer || Number.isSafeInteger(value))),
        `${f.label} must be a non-negative ${f.integer ? "whole number" : "number"}, or blank.`,
      );
      Object.assign(fields, { [f.key]: value });
    }
    if (player) Object.assign(player, fields);
    else
      s.players.push({
        id: crypto.randomUUID(),
        number: Math.max(0, ...s.players.map((p) => p.number)) + 1,
        competition: c.id,
        status: "pending",
        teamId: null,
        soldPoints: 0,
        matches: null,
        runs: null,
        wickets: null,
        strikeRate: null,
        ...fields,
      } as Player);
    message = `${fields.name} ${player ? "updated" : "added"}.`;
  } else if (cmd.type === "delete-player") {
    requireThat(
      !c.started && player,
      "Players can only be removed before the competition starts.",
    );
    s.players = s.players.filter((p) => p.id !== player.id);
    message = `${player.name} removed.`;
  } else if (cmd.type === "delete-team") {
    requireThat(
      !c.started,
      "Teams cannot be removed after the competition starts.",
    );
    const team = teams.find((t) => t.id === cmd.teamId);
    requireThat(team, "Team not found.");
    s.teams = s.teams.filter((t) => t.id !== team.id);
    message = `${team.name} removed.`;
  } else throw new HttpError(400, "Unknown auction action.");
  if (c.drawAnimation?.playerId !== c.currentPlayerId) delete c.drawAnimation;
  s.events.push({
    id: eventId,
    action: cmd.type,
    playerId: cmd.type === "draw" ? c.currentPlayerId || undefined : cmd.playerId,
    competition: c.id,
    at: new Date().toISOString(),
    message,
    actor,
  });
}

function optionalText(value: unknown, label: string, max = 300): string {
  if (value === undefined) return "";
  requireThat(
    typeof value === "string" && value.trim().length <= max,
    `${label} must be text up to ${max} characters.`,
  );
  return value.trim();
}
