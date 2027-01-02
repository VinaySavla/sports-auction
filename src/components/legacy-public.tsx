"use client";

import { fetchAuction } from "@/lib/client-http";
import { RecordImage } from "./record-image";
import { PlayerRating } from "./player-rating";
import { formatDecimalStat, tierLabel } from "@/lib/player-fields";
import Link from "next/link";
import { TournamentHeader } from "./tournament-brand";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { formatPoints, teamSummary } from "@/lib/auction";
import type { Gender, Player, State } from "@/lib/types";

const tabs = [
  ["Players", "/"],
  ["Teams", "/teams"],
  ["Sold Players", "/sold-players"],
  ["Unsold Players", "/unsold-players"],
  ["Yet to auction Players", "/yet-to-auction"],
];
const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("");

export default function LegacyPublic({
  initial,
  path,
}: {
  initial: State;
  path: string;
}) {
  const [state, setState] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [playerSearch, setPlayerSearch] = useState("");
  const query = useSearchParams();
  const router = useRouter();
  const gender: Gender =
    query.get("competition") === "female" ? "female" : "male";
  const c = state.competitions.find((c) => c.id === gender)!;
  const players = state.players.filter((p) => p.competition === gender);
  const search = playerSearch.trim().toLowerCase();
  const searchByNumber = /^\d+$/.test(search);
  const matchesSearch = (player: Player) =>
    searchByNumber
      ? player.number === Number(search)
      : player.name.toLowerCase().includes(search);
  const matchingPlayers = players.filter(matchesSearch);
  const current = players.find((p) => p.id === c.currentPlayerId)
    ?? state.players.find((p) => p.status === "current");
  const liveCompetition = state.competitions.find((competition) => competition.id === current?.competition) ?? c;
  const liveAuctionHref = `/projector?competition=${liveCompetition.id}`;
  const href = (url: string) => `${url}?competition=${gender}`;
  const alias = query.get("status");
  const view =
    path === "/sold-players" || (path === "/players" && alias === "sold")
      ? "sold"
      : path === "/unsold-players" ||
          (path === "/players" && alias === "unsold")
        ? "unsold"
        : path === "/yet-to-auction" ||
            (path === "/players" && alias === "pending")
          ? "pending"
          : path === "/teams"
            ? "teams"
            : path === "/announcements"
              ? "announcements"
              : path.startsWith("/players/")
                ? "detail"
                : "players";
  const detail =
    view === "detail"
      ? state.players.find((p) => p.id === path.split("/")[2])
      : null;
  useEffect(() => {
    let active = true;
    let refreshing = false;
    let version = initial.version;
    async function refresh() {
      if (document.hidden || refreshing) return;
      refreshing = true;
      try {
        const next = await fetchAuction(false, version);
        if (active) {
          if (next) {
            version = next.version;
            setState((previous) =>
              next.version >= previous.version ? next : previous,
            );
          }
          setOffline(false);
        }
      } catch {
        if (active) setOffline(true);
      } finally {
        refreshing = false;
      }
    }
    const timer = setInterval(refresh, 3000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [initial.version]);
  function genders() {
    return (
      <div className="gender-tabs">
        {(["male", "female"] as const).map((value) => (
          <button
            key={value}
            className={`gender-tab ${gender === value ? "active" : "inactive"}`}
            aria-pressed={gender === value}
            onClick={() => {
              const params = new URLSearchParams(query.toString());
              params.set("competition", value);
              router.replace(`${path}?${params.toString()}`, { scroll: false });
            }}
          >
            {value === "male" ? "Male" : "Female"}
          </button>
        ))}
      </div>
    );
  }
  const selected =
    view === "sold"
      ? players.filter((p) => p.status === "sold")
      : view === "unsold"
        ? players.filter((p) => p.status === "unsold")
        : players.filter(
            (p) => p.status === "pending" || p.status === "current",
          );
  const matchingSelected = selected.filter(matchesSearch);
  const searchField = (
    <label className="player-search">
      Search by name or player number
      <input
        type="search"
        value={playerSearch}
        onChange={(event) => setPlayerSearch(event.target.value)}
      />
    </label>
  );
  return (
    <div className="legacy-public">
      <TournamentHeader />
      <section className="legacy-ongoing" aria-labelledby="live-auction-title">
        <div className="legacy-bid-card">
          <div className="legacy-bid-status">
            <h2 id="live-auction-title">Live auction</h2>
            {current ? (
              <div className="legacy-bid-person">
                <Avatar player={current} thumbnail />
                <div>
                  <p>Now auctioning · {liveCompetition.name}</p>
                  <Link href={`/players/${current.id}?competition=${liveCompetition.id}`}>{current.name}</Link>
                  <p>{current.role} · Base points {formatPoints(liveCompetition.basePoints)}</p>
                  <PlayerRating player={current} />
                </div>
              </div>
            ) : <p>No player is being auctioned right now.</p>}
          </div>
          <Link className="legacy-bid-link" href={liveAuctionHref}>
            Open public auction <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
      <main className="legacy-content">
        <nav className="legacy-navigation" aria-label="Main navigation">
          {tabs.map(([label, url]) => (
            <Link
              key={url}
              href={href(url)}
              className={
                view ===
                (url === "/"
                  ? "players"
                  : url === "/sold-players"
                    ? "sold"
                    : url === "/unsold-players"
                      ? "unsold"
                      : url === "/yet-to-auction"
                        ? "pending"
                        : url.slice(1))
                  ? "active"
                  : ""
              }
            >
              {label}
            </Link>
          ))}
        </nav>
        {offline && (
          <p className="legacy-offline" role="alert">
            Connection lost. Showing the last saved auction results.
          </p>
        )}
        {view === "players" && (
          <section className="legacy-players-view">
            <div className="all-players-page">
              <h2 className="page-title">All Players</h2>
              {genders()}
              {searchField}
              <p className="players-count" role="status">
                Showing {matchingPlayers.length} {gender} player
                {matchingPlayers.length !== 1 ? "s" : ""}
              </p>
              <div className="players-grid">
                {matchingPlayers.sort((a, b) => a.number - b.number)
                  .map((p) => (
                    <article key={p.id} className="player-card">
                      <div className="player-photo-container">
                        <Avatar player={p} />
                      </div>
                      <p className="player-name">
                        <Link className="player-card-action" href={href(`/players/${p.id}`)}>
                          {p.name}
                        </Link>
                      </p>
                      <span className="player-category">{p.role}</span>
                      <PlayerRating player={p} />
                      {p.tier === "elite" && (
                        <span className="legacy-elite-label">Icons</span>
                      )}
                    </article>
                  ))}
              </div>
              {!matchingPlayers.length && (
                <div className="loading-container">
                  {search ? "No players match your search." : `No ${gender} players found.`}
                </div>
              )}
            </div>
          </section>
        )}
        {(view === "sold" || view === "unsold" || view === "pending") && (
          <section className={`legacy-${view}-view`}>
            <div className="players-page">
              {genders()}
              <div className="players-card">
                <h2 className="players-title">
                  {view === "sold"
                    ? "Sold Players"
                    : view === "unsold"
                      ? "Unsold Players"
                      : "Yet to Auction Players"}{" "}
                  ({matchingSelected.length})
                </h2>
                {searchField}
                <div className="legacy-table-scroll">
                  <table className="players-table">
                    <thead>
                      <tr>
                        <th>Player No.</th>
                        <th>Player Name</th>
                        <th>Photo</th>
                        {view === "sold" && <th>Team</th>}
                        <th>{view === "pending" ? "Base Points" : "Points"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchingSelected.map((p) => (
                        <tr key={p.id}>
                          <td>{p.number}</td>
                          <td>
                            <Link href={href(`/players/${p.id}`)}>
                              {p.name}
                            </Link>
                            <PlayerRating player={p} />
                          </td>
                          <td>
                            <Avatar player={p} thumbnail />
                          </td>
                          {view === "sold" && (
                            <td>
                              {state.teams.find((t) => t.id === p.teamId)
                                ?.name || "—"}
                            </td>
                          )}
                          <td>
                            {formatPoints(
                              view === "sold" ? p.soldPoints : c.basePoints,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!matchingSelected.length && (
                  <p className="legacy-empty" role="status">
                    {search ? "No players match your search." : `No ${gender} players found.`}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}
        {view === "teams" && (
          <section className="legacy-teams-view">
            <div className="teams-page-container">
              {genders()}
              <div className="teams-page">
                {state.teams
                  .filter((t) => t.competition === gender)
                  .map((t) => {
                    const stats = teamSummary(state, t.id);
                    const squad = players.filter(
                      (p) => p.teamId === t.id && p.status === "sold",
                    );
                    return (
                      <div className="team-card" key={t.id}>
                        <div className="team-header">
                          <div
                            className="legacy-team-logo"
                            style={{ color: t.color }}
                          >
                            <RecordImage
                              src={t.logoUrl}
                              alt={`${t.name} logo`}
                              contain
                              fallback={t.shortName}
                            />
                          </div>
                          <h2 className="team-name">{t.name}</h2>
                          <div className="legacy-owner">
                            <p>{t.ownerName || "To be announced"}</p>
                            {t.ownerPhotoUrl && (
                              <RecordImage
                                src={t.ownerPhotoUrl}
                                alt={`${t.ownerName || t.name}, owner`}
                                className="owner-photo"
                                fallback={null}
                              />
                            )}
                            <span>Team Owner</span>
                          </div>
                        </div>
                        <div className="team-info">
                          <div className="legacy-table-scroll">
                            <table>
                              <tbody>
                                <tr>
                                  {[
                                    ["Total Points", c.budget],
                                    ["Points Used", stats.spent],
                                    ["Balance Points", stats.remaining],
                                    [
                                      "Players Bought",
                                      `${stats.count}/${c.squadSize}`,
                                    ],
                                    ["Max Bid Allowed", stats.maxBid],
                                  ].map(([label, value]) => (
                                    <td className="team-info-cell" key={label}>
                                      <p>
                                        <strong>{label}:</strong>{" "}
                                        {typeof value === "number"
                                          ? formatPoints(value)
                                          : value}
                                      </p>
                                    </td>
                                  ))}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                        {squad.length ? (
                          <div className="legacy-table-scroll">
                            <table className="team-table">
                              <thead>
                                <tr>
                                  <th>#</th>
                                  <th>Player Image</th>
                                  <th>Player Name</th>
                                  <th>Points</th>
                                </tr>
                              </thead>
                              <tbody>
                                {squad.map((p, i) => (
                                  <tr key={p.id}>
                                    <td>{i + 1}</td>
                                    <td>
                                      <Avatar player={p} thumbnail />
                                    </td>
                                    <td>
                                      <Link href={href(`/players/${p.id}`)}>
                                        {p.name}
                                      </Link>
                                      <PlayerRating player={p} />
                                    </td>
                                    <td>{formatPoints(p.soldPoints)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <p>No players found for this team.</p>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          </section>
        )}
        {view === "detail" && (
          <section className="legacy-detail-view">
            {detail ? (
              <div className="player-detail-page">
                <Link className="back-button" href={href("/")}>
                  ← Back to Players
                </Link>
                <div className="player-detail-card">
                  <div className="player-header">
                    <div className="player-photo-large">
                      <Avatar player={detail} />
                    </div>
                    <div className="player-basic-info">
                      <h1 className="player-name">{detail.name}</h1>
                      <div className="player-tags">
                        <span
                          className={`tag gender-tag ${detail.competition}`}
                        >
                          {detail.competition}
                        </span>
                        <span className="tag category-tag">{detail.role}</span>
                        <span className="tag category-tag">{tierLabel(detail.tier)}</span>
                        <PlayerRating player={detail} />
                      </div>
                    </div>
                  </div>
                  <div className="stats-container">
                    <div className="stats-section">
                      <h3 className="section-title">Player Type</h3>
                      <div className="stats-grid two-col">
                        <LegacyStat
                          label="Batting Style"
                          value={detail.batsmanType}
                        />
                        <LegacyStat
                          label="Bowling Style"
                          value={detail.bowlerType}
                        />
                        <LegacyStat
                          label="Resident area"
                          value={detail.residentArea}
                        />
                        <LegacyStat
                          label="Registration category"
                          value={detail.category}
                        />
                      </div>
                    </div>
                    <div className="stats-section">
                      <h3 className="section-title">🏏 Batting Statistics</h3>
                      <div className="stats-grid">
                        <LegacyStat label="Matches" value={detail.matches} />
                        <LegacyStat label="Runs" value={detail.runs} />
                        <LegacyStat label="Average" value={formatDecimalStat(detail.average)} />
                        <LegacyStat
                          label="Strike Rate"
                          value={formatDecimalStat(detail.strikeRate)}
                        />
                      </div>
                    </div>
                    <div className="stats-section">
                      <h3 className="section-title">⚾ Bowling Statistics</h3>
                      <div className="stats-grid">
                        <LegacyStat
                          label="Matches"
                          value={detail.bowlingMatches}
                        />
                        <LegacyStat label="Wickets" value={detail.wickets} />
                        <LegacyStat
                          label="Average"
                          value={formatDecimalStat(detail.bowlingAverage)}
                        />
                        <LegacyStat label="Economy" value={formatDecimalStat(detail.economy)} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="legacy-empty">
                <p>Player not found.</p>
                <Link href={href("/")}>Back to Players</Link>
              </div>
            )}
          </section>
        )}
        {view === "announcements" && <p>No announcements have been posted.</p>}
      </main>
      <footer className="legacy-footer">
        <div>
          <Link href="/admin">Organizer access</Link>
          <Link href={liveAuctionHref}>Live auction screen</Link>
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Use</Link>
        </div>
      </footer>
    </div>
  );
}
function Avatar({ player, thumbnail }: { player: Player; thumbnail?: boolean }) {
  return (
    <RecordImage
      src={player.photoUrl}
      alt={player.name}
      thumbnail={thumbnail}
      fallback={
        <span
          className="legacy-avatar"
          aria-label={`${player.name}, photo not provided`}
        >
          {initials(player.name)}
        </span>
      }
    />
  );
}
function LegacyStat({
  label,
  value,
}: {
  label: string;
  value: string | number | null | undefined;
}) {
  return (
    <div className="stat-item">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value ?? "N/A"}</span>
    </div>
  );
}
