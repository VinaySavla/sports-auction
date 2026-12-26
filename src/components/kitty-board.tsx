import { formatPoints, teamSummary } from "@/lib/auction";
import type { Gender, State } from "@/lib/types";
import { RecordImage } from "./record-image";
export default function KittyBoard({
  state,
  gender,
  fixed = false,
}: {
  state: State;
  gender: Gender;
  fixed?: boolean;
}) {
  const c = state.competitions.find((c) => c.id === gender)!;
  const teams = state.teams.filter((t) => t.competition === gender);
  return (
    <section
      className={`kitty-board legacy-kitty ${fixed ? "kitty-board-fixed" : ""}`}
      aria-label="All teams kitty and maximum bid"
      style={
        {
          "--kitty-columns": Math.max(1, Math.min(5, teams.length)),
        } as React.CSSProperties
      }
    >
      <div className="kitty-grid">
        {teams.map((team) => {
          const stats = teamSummary(state, team.id);
          return (
            <article className="team-stat-card" key={team.id}>
              <div className="team-logo-container">
                <span
                  className="legacy-team-crest"
                  style={{ color: team.color }}
                >
                  <RecordImage
                    src={team.logoUrl}
                    alt={`${team.name} logo`}
                    contain
                    fallback={team.shortName}
                  />
                </span>
              </div>
              <div className="team-stat-info">
                <p className="team-name-small" title={team.name}>
                  {team.name}
                </p>
                <small className="auction-owner-small">
                  Owner: {team.ownerName || "TBA"}
                </small>
                <div className="stat-row">
                  <span className="stat-label">Players:</span>
                  <span className="stat-value">
                    {stats.count}/{c.squadSize}
                  </span>
                </div>
                <div className="stat-row">
                  <span className="stat-label">Kitty:</span>
                  <span className="stat-value">
                    {formatPoints(stats.remaining)}
                  </span>
                </div>
                <div className="stat-row">
                  <span className="stat-label">Max Bid:</span>
                  <span className="stat-value highlight">
                    {formatPoints(stats.maxBid)}
                  </span>
                </div>
                {stats.elite === 1 && (
                  <small className="legacy-elite-selected">
                    Icon selected
                  </small>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!teams.length && <p>No teams have been added.</p>}
    </section>
  );
}
