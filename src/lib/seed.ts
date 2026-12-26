import type { Gender, Player, State, Team } from "./types.ts";

export function seed(): State {
  const teams: Team[] = [
    {
      id: "m1",
      competition: "male",
      name: "Demo Falcons",
      shortName: "GF",
      color: "#de6a3b",
      groupLink: "",
    },
    {
      id: "m2",
      competition: "male",
      name: "Turf Titans",
      shortName: "TT",
      color: "#597ec0",
      groupLink: "",
    },
    {
      id: "m3",
      competition: "male",
      name: "Green Panthers",
      shortName: "GP",
      color: "#529777",
      groupLink: "",
    },
    {
      id: "f1",
      competition: "female",
      name: "Phoenix XI",
      shortName: "PX",
      color: "#bd675e",
      groupLink: "",
    },
    {
      id: "f2",
      competition: "female",
      name: "Royal Strikers",
      shortName: "RS",
      color: "#a97f36",
      groupLink: "",
    },
    {
      id: "f3",
      competition: "female",
      name: "Turf Warriors",
      shortName: "TW",
      color: "#6488a4",
      groupLink: "",
    },
  ];
  const players: Player[] = [];
  for (const gender of ["male", "female"] as Gender[]) {
    for (let i = 0; i < 33; i++) {
      const name = (gender === "male" ? "Men" : "Women") + " Demo Player " + (i + 1);
      players.push({
        id: `${gender[0]}p${i + 1}`,
        number: (gender === "male" ? 0 : 100) + i + 1,
        competition: gender,
        name,
        role: ["All-rounder", "Batter", "Bowler", "Wicketkeeper"][i % 4],
        tier: i < 3 ? "elite" : "normal",
        status: "pending",
        teamId: null,
        soldPoints: 0,
        matches: 8 + (i % 14),
        runs: 60 + ((i * 37) % 480),
        wickets: i % 4 === 1 ? 0 : 3 + (i % 17),
        strikeRate: 96 + ((i * 7) % 83),
        phone: "",
        consent: false,
      });
    }
  }
  return {
    version: 0,
    season: "Demo Tournament",
    sampleData: true,
    competitions: (["male", "female"] as Gender[]).map((id) => ({
      id,
      name: id === "male" ? "Men’s auction" : "Women’s auction",
      budget: 400000,
      basePoints: 1000,
      squadSize: 11,
      phase: "elite",
      started: false,
      currentPlayerId: null,
    })),
    teams,
    players,
    events: [],
    notifications: [],
  };
}
