import type { Command, State } from "./types.ts";
import { HttpError } from "./errors.ts";

const check: (value: unknown, message: string) => asserts value = (value, message) => {
  if (!value) throw new HttpError(400, message);
};

// Called on a staged copy; the caller commits profiles and allocations together.
export function applyAssignments(state: State, command: Command, actor: string) {
  const competition = state.competitions.find((c) => c.id === command.competition)!;
  const teams = state.teams.filter((t) => t.competition === competition.id);
  const ids = new Set<string>();
  const changes = (command.assignments || []).map((change) => {
    check(change && typeof change === "object" && !Array.isArray(change), "Invalid player assignment.");
    check(typeof change.playerId === "string" && !ids.has(change.playerId), "Choose each player only once.");
    ids.add(change.playerId);
    const player = state.players.find((p) => p.id === change.playerId && p.competition === competition.id);
    const team = change.teamId === null ? null : teams.find((t) => t.id === change.teamId);
    check(player && team !== undefined, "Player and team must exist in the same competition.");
    if (command.type === "player") check(command.playerId === player.id, "Only the edited player can be assigned here.");
    else check(player.teamId === command.teamId || team?.id === command.teamId, "Assignment must involve the edited team.");
    if (team) {
      check(Number.isSafeInteger(change.points) && change.points >= competition.basePoints && change.points <= 100000000,
        "Winning points must be a whole number at least equal to the base price.");
      if (player.status !== "sold" && competition.phase !== "elite")
        check(competition.phase === player.tier, "New assignments after the Icons round are limited to regular players during the Players round.");
    } else {
      check(player.status === "sold" && change.points === 0, "Only an assigned player can be unassigned.");
    }
    return { player, team, points: change.points, oldTeam: teams.find((t) => t.id === player.teamId), oldPoints: player.soldPoints };
  }).filter(({ player, team, points }) => player.status !== "sold" || player.teamId !== (team?.id ?? null) || player.soldPoints !== points);
  if (!changes.length) return;
  const reason = typeof command.reason === "string" ? command.reason.trim().slice(0, 240) : "";
  for (const { player, team, points } of changes) {
    player.status = team ? "sold" : "pending";
    player.teamId = team?.id ?? null;
    player.soldPoints = points;
    if (competition.currentPlayerId === player.id) competition.currentPlayerId = null;
  }
  for (const team of teams) {
    const squad = state.players.filter((p) => p.teamId === team.id && p.status === "sold");
    const iconCount = squad.filter((p) => p.tier === "elite").length;
    check(squad.length <= competition.squadSize, `${team.name} would exceed its squad limit.`);
    check(iconCount <= 1, `${team.name} can have only one Icon.`);
    if (competition.phase === "elite" && iconCount === 0)
      check(squad.length < competition.squadSize, `${team.name} must reserve a squad place for its Icon.`);
    if (competition.phase !== "elite") check(iconCount === 1, "Every team must retain exactly one Icon after the Icons round.");
    if (competition.phase === "complete") check(squad.length === competition.squadSize, "Completed teams must retain a full squad; make transfers together.");
    const spent = squad.reduce((sum, p) => sum + p.soldPoints, 0);
    check(spent + (competition.squadSize - squad.length) * competition.basePoints <= competition.budget,
      `${team.name} would exceed its budget or the reserve for remaining squad places.`);
  }
  const at = new Date().toISOString();
  for (const { player, team, points, oldTeam, oldPoints } of changes) {
    state.notifications.filter((n) => n.playerId === player.id && n.status === "preview")
      .forEach((n) => { n.status = "cancelled"; });
    if (team) state.notifications.push({ id: crypto.randomUUID(), playerId: player.id, teamId: team.id, points, at, status: "preview" });
    state.events.push({ id: crypto.randomUUID(), action: "assignment", playerId: player.id,
      competition: competition.id, at, actor,
      message: `${player.name}: ${oldTeam?.name || "Unassigned"} (${oldPoints}) → ${team?.name || "Unassigned"} (${points}).${reason ? ` Reason: ${reason}` : ""}` });
  }
  if (competition.started) {
    competition.lastResultPlayerId = null;
    competition.lastResultEventId = null;
  }
  if (competition.drawAnimation?.playerId !== competition.currentPlayerId) delete competition.drawAnimation;
}
