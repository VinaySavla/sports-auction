import { normalizeWhatsAppNumber } from "./player-fields.ts";
import { isTeamInviteUrl } from "./team-invite.ts";
import type { Gender, State } from "./types.ts";

export function ownerSelectionMessages(state: State, competition: Gender) {
  if (state.sampleData) return { total: 0, readyIds: [] as string[] };

  const players = state.players.filter(player =>
    player.ownerSide && player.competition === competition && player.status === "sold",
  );
  const teams = new Map(state.teams.map(team => [team.id, team]));
  const readyIds: string[] = [];
  let total = 0;
  for (const player of players) {
    const entry = state.notifications.find(notification =>
      notification.status === "preview" && notification.playerId === player.id &&
      notification.teamId === player.teamId && notification.points === player.soldPoints,
    );
    if (!entry) continue;
    total++;
    if (!entry.delivery && player.consent && normalizeWhatsAppNumber(player.phone) &&
        isTeamInviteUrl(teams.get(entry.teamId)?.groupLink))
      readyIds.push(entry.id);
  }
  return { total, readyIds };
}
