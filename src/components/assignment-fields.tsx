"use client";

import { useState } from "react";
import type { Command, Player, State, Team } from "@/lib/types";
import { tierLabel } from "@/lib/player-fields";

export function assignmentValues(form: FormData, state: State): Partial<Command> {
  const assignments = state.players.flatMap<NonNullable<Command["assignments"]>[number]>((player) => {
    const choice = form.get(`assignmentTeam:${player.id}`);
    if (typeof choice !== "string") return [];
    const teamId = choice || null;
    if (!teamId) return player.status === "sold" ? [{ playerId: player.id, teamId, points: 0 }] : [];
    const points = Number(form.get(`assignmentPoints:${player.id}`));
    return player.teamId === teamId && player.soldPoints === points && player.status === "sold"
      ? [] : [{ playerId: player.id, teamId, points }];
  });
  return assignments.length ? { assignments } : {};
}

export function AssignmentFields({ state, player, team, disabled }: {
  state: State;
  player?: Player;
  team?: Team;
  disabled: boolean;
}) {
  const [added, setAdded] = useState<string[]>([]);
  const [teamChoices, setTeamChoices] = useState<Record<string, string>>({});
  const competition = (player || team)!.competition;
  const rows = player ? [player] : state.players.filter((p) => p.teamId === team!.id || added.includes(p.id));
  const candidates = state.players.filter((p) => p.competition === competition && !rows.some((row) => row.id === p.id));
  const rules = state.competitions.find((c) => c.id === competition)!;
  return <fieldset className="sheet-fieldset assignment-fields" disabled={disabled}>
    <legend>{player ? "Team assignment and winning bid" : "Team squad and winning bids"}</legend>
    <p className="muted">Assignments use team points immediately and send a WhatsApp confirmation when the player has opted in and the team invite is set. Unassigning refunds the team’s winning points.</p>
    {rows.length === 0 && <p className="muted">No players assigned yet.</p>}
    {rows.map((row) => {
      const adding = !!team && added.includes(row.id);
      const selectedTeamId = teamChoices[row.id] ?? row.teamId ?? "";
      return <div className="assignment-row" key={row.id}>
        <strong>#{row.number} {row.name} · {tierLabel(row.tier)}</strong>
        <div className="form-columns">
          <label>Assign {row.name} to team
            <select name={`assignmentTeam:${row.id}`} value={selectedTeamId} autoFocus={!!player}
              onChange={(event) => {
                const id = event.target.value;
                setTeamChoices((choices) => ({ ...choices, [row.id]: id }));
              }}>
              {!row.teamId && <option value="">Not assigned</option>}
              {row.teamId && !adding && <option value="">Unassign player</option>}
              {state.teams.filter((t) => t.competition === competition).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label>Winning points for {row.name}
            <input name={`assignmentPoints:${row.id}`} type="number" inputMode="numeric" step="1"
              min={rules.basePoints} max={rules.budget} disabled={!selectedTeamId}
              defaultValue={row.soldPoints || rules.basePoints} required />
          </label>
        </div>
        {adding && <button type="button" className="button small secondary"
          onClick={() => setAdded((ids) => ids.filter((id) => id !== row.id))}>Cancel adding {row.name}</button>}
      </div>;
    })}
    {team && <label>Add or transfer a player to this team
      <select value="" onChange={(event) => {
        const id = event.target.value;
        if (id) {
          setAdded((ids) => [...ids, id]);
          setTeamChoices((choices) => ({ ...choices, [id]: team.id }));
        }
      }}>
        <option value="">Choose a player</option>
        {candidates.map((p) => <option key={p.id} value={p.id}>#{p.number} {p.name} · {tierLabel(p.tier)}{p.teamId ? ` — from ${state.teams.find((t) => t.id === p.teamId)?.name}` : " — unassigned"}</option>)}
      </select>
    </label>}
    <small className="muted">{team
      ? "To swap players, change the outgoing player’s team and add the incoming player before saving. Your changes are checked and saved together."
      : "Use the team editor for swaps involving more than one player. Allocation changes and profile edits are saved together."}</small>
  </fieldset>;
}
