import type { State } from "./types.ts";
export function assertState(state: State): void {
  const check = (value: unknown) => {
    if (!value)
      throw new Error("Stored auction data failed integrity validation.");
  };
  check(
    state &&
      Number.isSafeInteger(state.version) &&
      state.version >= 0 &&
      typeof state.sampleData === "boolean",
  );
  check(
    Array.isArray(state.competitions) &&
      state.competitions.length === 2 &&
      new Set(state.competitions.map((c) => c.id)).size === 2,
  );
  check(
    Array.isArray(state.teams) &&
      Array.isArray(state.players) &&
      Array.isArray(state.events) &&
      Array.isArray(state.notifications),
  );
  const teams = new Map(state.teams.map((t) => [t.id, t]));
  const players = new Map(state.players.map((p) => [p.id, p]));
  check(
    teams.size === state.teams.length &&
      players.size === state.players.length &&
      new Set(state.players.map((p) => p.number)).size === players.size,
  );
  for (const c of state.competitions) {
    check(
      ["male", "female"].includes(c.id) &&
        ["elite", "normal", "complete"].includes(c.phase),
    );
    check(
      [c.budget, c.basePoints, c.squadSize].every(
        (v) => Number.isSafeInteger(v) && v > 0,
      ),
    );
    check(c.budget >= c.basePoints * c.squadSize);
  }
  for (const t of state.teams)
    check(
      typeof t.id === "string" &&
        t.id &&
        typeof t.name === "string" &&
        state.competitions.some((c) => c.id === t.competition),
    );
  for (const p of state.players) {
    const c = state.competitions.find((c) => c.id === p.competition);
    check(
      c &&
        typeof p.id === "string" &&
        p.id &&
        typeof p.name === "string" &&
        Number.isSafeInteger(p.number) &&
        p.number > 0,
    );
    check(
      ["elite", "normal"].includes(p.tier) &&
        ["pending", "current", "sold", "unsold"].includes(p.status),
    );
    if (p.rating !== undefined)
      check(Number.isInteger(p.rating) && p.rating >= 1 && p.rating <= 5);
    if (p.status === "sold")
      check(
        p.teamId &&
          teams.get(p.teamId)?.competition === p.competition &&
          Number.isSafeInteger(p.soldPoints) &&
          p.soldPoints >= c!.basePoints,
      );
    else check(p.teamId === null && p.soldPoints === 0);
  }
  for (const c of state.competitions) {
    const current = state.players.filter(
      (p) => p.competition === c.id && p.status === "current",
    );
    check(
      c.currentPlayerId
        ? current.length === 1 &&
            current[0].id === c.currentPlayerId &&
            current[0].tier === c.phase
        : current.length === 0,
    );
    for (const t of state.teams.filter((t) => t.competition === c.id)) {
      const squad = state.players.filter(
        (p) => p.teamId === t.id && p.status === "sold",
      );
      const elites = squad.filter((p) => p.tier === "elite").length;
      check(
        squad.length <= c.squadSize &&
          elites <= 1 &&
          squad.reduce((sum, p) => sum + p.soldPoints, 0) <= c.budget,
      );
      if (c.phase !== "elite") check(elites === 1);
      if (c.phase === "complete")
        check(squad.length === c.squadSize && !c.currentPlayerId);
    }
  }
}
