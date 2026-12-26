"use client";

import {
  fetchAuction,
  fetchWithTimeout,
  SessionExpiredError,
  auctionTime,
} from "@/lib/client-http";
import Link from "next/link";
import { RecordImage } from "./record-image";
import { PlayerRating } from "./player-rating";
import { BidInput } from "./bid-input";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  canDrawNext,
  canGoBack,
  formatPoints,
  readiness,
  teamSummary,
} from "@/lib/auction";
import type { Command, Gender, Player, State } from "@/lib/types";
import { formatDecimalStat } from "@/lib/player-fields";
import { drawTimeLeft } from "@/lib/projector";

type Draft = { player: Player; version: number; teamId?: string; bid: string };
type Stamp = { player: Player; status: "sold" | "unsold" };

export default function LegacyAuctionScreen({
  initial,
  admin,
}: {
  initial: State;
  admin: boolean;
}) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [runningBid, setRunningBid] = useState({ key: "", value: "" });
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const motionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const observedState = useRef(initial);
  const drawTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLElement>(null);
  const router = useRouter();
  const query = useSearchParams();
  const gender: Gender =
    query.get("competition") === "female" ? "female" : "male";
  const competition = state.competitions.find((c) => c.id === gender)!;
  const teams = state.teams.filter((t) => t.competition === gender);
  const players = state.players.filter((p) => p.competition === gender);
  const current = players.find((p) => p.id === competition.currentPlayerId);
  const bidKey = `${gender}:${current?.id}:${competition.drawAnimation?.id || "current"}`;
  const bid = runningBid.key === bidKey ? runningBid.value : String(competition.basePoints);
  const maximumBid = Math.max(competition.basePoints, ...teams.map((team) => {
    const stats = teamSummary(state, team.id);
    return current && stats.count < competition.squadSize &&
      (current.tier === "elite" ? stats.elite === 0 : stats.elite === 1)
      ? stats.maxBid : 0;
  }));
  const validBid = bid.trim() !== "" && Number.isSafeInteger(Number(bid)) &&
    Number(bid) >= competition.basePoints && Number(bid) <= maximumBid;
  const pending = players.filter(
    (p) => p.status === "pending" && p.tier === competition.phase,
  );
  const unsold = players.filter((p) => p.status === "unsold");
  const completed = players.filter(
    (p) => p.status === "sold" || p.status === "unsold",
  );
  const roundUnsold = unsold.filter((p) => p.tier === competition.phase);
  const eliteReady =
    teams.length > 0 &&
    teams.every((t) => teamSummary(state, t.id).elite === 1);
  const squadsFull =
    teams.length > 0 &&
    teams.every(
      (t) => teamSummary(state, t.id).count === competition.squadSize,
    );
  const issues = readiness(state, gender);
  const locked = busy || offline || drawing || !!stamp;
  const columns = Math.max(1, Math.min(5, teams.length));

  const syncDraw = useCallback((next: State) => {
    if (drawTimer.current) clearTimeout(drawTimer.current);
    const remaining = drawTimeLeft(next, gender, auctionTime());
    const animate = remaining > 0 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setDrawing(animate);
    if (animate) drawTimer.current = setTimeout(() => {
      if (mounted.current) setDrawing(false);
    }, remaining);
  }, [gender]);

  useEffect(() => {
    mounted.current = true;
    let refreshing = false;
    let pendingRefresh = false;
    let version = initial.version;
    async function refresh() {
      if (document.hidden) return;
      if (refreshing) { pendingRefresh = true; return; }
      refreshing = true;
      try {
        const next = await fetchAuction(admin, version);
        if (mounted.current) {
          if (next) {
            version = next.version;
            const previous = observedState.current;
            if (next.version >= previous.version) {
              observedState.current = next;
              syncDraw(next);
            }
            setState((previous) =>
              next.version >= previous.version ? next : previous,
            );
          } else syncDraw(observedState.current);
          setOffline(false);
        }
      } catch (error) {
        if (error instanceof SessionExpiredError) router.replace("/login");
        if (mounted.current) setOffline(true);
      } finally {
        refreshing = false;
        if (pendingRefresh && mounted.current) {
          pendingRefresh = false;
          void refresh();
        }
      }
    }
    void refresh();
    const timer = setInterval(refresh, 3000);
    const live = new EventSource("/api/auction/live");
    live.onmessage = () => { void refresh(); };
    live.onopen = () => { void refresh(); };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      live.close();
      if (motionTimer.current) clearTimeout(motionTimer.current);
      if (drawTimer.current) clearTimeout(drawTimer.current);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [admin, router, initial.version, syncDraw]);

  useEffect(() => {
    const element = board.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      root.current?.style.setProperty(
        "--board-height",
        `${element.getBoundingClientRect().height}px`,
      ),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  async function perform(
    command: Command,
    version = state.version,
  ): Promise<State | null> {
    if (inFlight.current || !admin) return null;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await fetchWithTimeout("/api/auction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, version }),
      });
      const next = await r.json();
      if (r.status === 401) {
        router.replace("/login");
        return null;
      }
      if (!r.ok) throw new Error(next.error || "Could not save this result.");
      if (mounted.current) {
        if (next.version >= observedState.current.version) {
          observedState.current = next;
          syncDraw(next);
        }
        setState((previous) =>
          next.version >= previous.version ? next : previous,
        );
        setOffline(false);
      }
      return next as State;
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
      return null;
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function motionDelay(milliseconds: number) {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : milliseconds;
  }
  async function draw(snapshot = state) {
    if (inFlight.current) return;
    setDrawing(true);
    setStamp(null);
    const next = await perform(
      { type: "draw", competition: gender },
      snapshot.version,
    );
    if (!next || !mounted.current) {
      if (mounted.current) setDrawing(false);
      return;
    }
  }
  async function record(
    status: "sold" | "unsold",
    teamId?: string,
    points?: number,
  ) {
    const player = status === "sold" ? draft?.player : current;
    if (!player) return;
    const next = await perform(
      {
        type: status === "sold" ? "sell" : "unsold",
        competition: gender,
        playerId: player.id,
        teamId,
        points,
      },
      status === "sold" ? draft!.version : state.version,
    );
    if (!next || !mounted.current) return;
    setDraft(null);
    setStamp({ player, status });
    motionTimer.current = setTimeout(() => {
      if (!mounted.current) return;
      setStamp(null);
      if (canDrawNext(next, gender)) void draw(next);
    }, motionDelay(800));
  }
  async function requeue() {
    const next = await perform({ type: "requeue", competition: gender });
    if (next) await draw(next);
  }
  async function advance() {
    const next = await perform({ type: "advance", competition: gender });
    if (next) await draw(next);
  }
  async function back() {
    if (inFlight.current || offline) return;
    if (motionTimer.current) clearTimeout(motionTimer.current);
    setDrawing(false);
    setStamp(null);
    setDraft(null);
    await perform({
      type: "back",
      competition: gender,
      playerId: competition.lastResultPlayerId || undefined,
    });
  }
  function switchGender(value: string) {
    if (locked) return;
    setError("");
    setDraft(null);
    router.replace(
      `${admin ? "/admin/desk" : "/projector"}?competition=${value}`,
      { scroll: false },
    );
  }
  const shown = stamp?.player || current;
  return (
    <main className={admin ? "legacy-auction" : "legacy-auction public-auction"}>
      <h1 className="auction-screen-reader">Sports Auction auction</h1>
      <div
        ref={root}
        className={`update-page${admin && current ? " has-live-bid" : ""}`}
        style={
          {
            "--team-rows": Math.max(1, Math.ceil(teams.length / columns)),
          } as React.CSSProperties
        }
      >
        <div className="status-info">
          <div className="auction-competition">
            <label
              className="auction-screen-reader"
              htmlFor="auction-competition"
            >
              Competition
            </label>
            <select
              id="auction-competition"
              value={gender}
              disabled={locked}
              onChange={(e) => switchGender(e.target.value)}
            >
              <option value="male">Male auction</option>
              <option value="female">Female auction</option>
            </select>
          </div>
          <div className="status-item">
            Remaining: <span>{pending.length}</span>
          </div>
          <div className="status-item">
            Unsold Queue: <span>{roundUnsold.length}</span>
          </div>
          <div className="status-item">
            Done: <span>{completed.length}</span>
          </div>
          <Link className="reset-btn" href={admin ? "/admin" : "/"}>
            {admin ? "Admin" : "Website"}
          </Link>
        </div>
        {competition.phase !== "complete" && (
          <div className="unsold-phase-badge">
            {competition.phase === "elite" ? "Icons round" : "Players round"}
          </div>
        )}
        {(error || offline) && (
          <div className="auction-error" role="alert">
            {offline
              ? "Connection lost. Showing saved results. Recording is disabled."
              : error}
            <button aria-label="Dismiss message" onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}
        {competition.started && (
          <div className="side-panels-container">
            <aside
              className="side-panel left-panel"
              aria-label="Completed players"
            >
              <div className="panel-title">✓ COMPLETED</div>
              <div className="panel-numbers">
                {completed.map((p) => (
                  <span
                    className={`number-chip ${p.status}`}
                    key={p.id}
                    title={p.name}
                  >
                    {p.number}
                  </span>
                ))}
              </div>
              <div className="panel-count">{completed.length} done</div>
            </aside>
            <aside className="side-panel right-panel" aria-label="Unsold queue">
              <div className="panel-title">⏳ UNSOLD QUEUE</div>
              <div className="panel-numbers">
                {unsold.map((p) => (
                  <span
                    className="number-chip pending"
                    key={p.id}
                    title={p.name}
                  >
                    {p.number}
                  </span>
                ))}
              </div>
              <div className="panel-count">{unsold.length} pending</div>
            </aside>
          </div>
        )}
        <div className="auction-center">
          {drawing ? (
            <div className="drawing-number" role="status">
              <DrawNumber
                startsAt={competition.drawAnimation?.startsAt}
                numbers={players
                  .filter(
                    (p) =>
                      p.tier === competition.phase &&
                      (p.status === "pending" || p.status === "current"),
                  )
                  .map((p) => p.number)}
              />
              <span className="auction-screen-reader">Drawing next player</span>
            </div>
          ) : competition.phase === "complete" ? (
            <div className="auction-complete-container">
              <div className="auction-complete">🏆 AUCTION COMPLETE! 🏆</div>
            </div>
          ) : shown ? (
            <div className="player-card-container">
              <div className="player-number-badge">#{shown.number}</div>
              <DynamicPlayerCard player={shown} projector={!admin} />
              {stamp && (
                <div
                  className={`stamp-overlay stamp-${stamp.status}`}
                  role="status"
                >
                  {stamp.status === "sold" ? "✓ SOLD" : "✗ UNSOLD"}
                </div>
              )}
            </div>
          ) : (
            <div className="start-screen">
              {admin ? (
                <>
                  <button
                    className="start-button"
                    disabled={
                      locked ||
                      issues.length > 0 ||
                      !pending.length ||
                      squadsFull
                    }
                    onClick={() => void draw()}
                  >
                    🎯{" "}
                    {competition.started ? "Draw Next Player" : "Start Auction"}
                  </button>
                  {!competition.started && issues.length > 0 && (
                    <p className="auction-readiness">{issues.join(" ")}</p>
                  )}
                  {competition.started && !pending.length && (
                    <p className="auction-waiting">
                      {competition.phase === "elite" && eliteReady
                        ? "Every team has its icon player. Start the players round below."
                        : roundUnsold.length
                          ? "Re-auction the unsold players to continue this round."
                          : squadsFull
                            ? "All team squads are full."
                            : "No players are pending in this round."}
                    </p>
                  )}
                </>
              ) : (
                <div className="auction-waiting">
                  <p>
                    {competition.started
                      ? "Waiting for the next player…"
                      : "Auction will start soon. Stay tuned!"}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
        {admin && current && (
          <div className="auction-live-bid">
            <BidInput value={bid} onChange={(value) => setRunningBid({ key: bidKey, value })}
              minimum={competition.basePoints} maximum={maximumBid}
              label="Current bid points" disabled={locked || !!draft} />
          </div>
        )}
        <div className="action-buttons">
          {admin && current && (
            <>
              <button
                className="action-btn sold-btn"
                disabled={locked || !validBid}
                onClick={() => {
                  setError("");
                  setDraft({ player: current, version: state.version, bid });
                }}
              >
                ✓ SOLD
              </button>
              <button
                className="action-btn unsold-btn"
                disabled={locked}
                onClick={() => void record("unsold")}
              >
                ✗ UNSOLD
              </button>
            </>
          )}
          {admin &&
            !current &&
            !stamp &&
            !drawing &&
            competition.phase !== "complete" && (
              <>
                {roundUnsold.length > 0 && (
                  <button
                    className="complete-btn reauction-btn"
                    disabled={locked}
                    onClick={() => void requeue()}
                  >
                    ♻️ Re-Auction Unsold ({roundUnsold.length})
                  </button>
                )}
                {competition.phase === "elite" && eliteReady && (
                  <button
                    className="action-btn sold-btn"
                    disabled={locked}
                    onClick={() => void advance()}
                  >
                    Start Players Round
                  </button>
                )}
                {competition.phase === "normal" && squadsFull && (
                  <button
                    className="action-btn sold-btn"
                    disabled={locked}
                    onClick={() =>
                      void perform({ type: "complete", competition: gender })
                    }
                  >
                    Complete Auction
                  </button>
                )}
              </>
            )}
          {admin && competition.started && competition.phase !== "complete" && (
            <button
              className="action-btn back-btn"
              disabled={busy || offline || !!draft || !canGoBack(state, gender)}
              onClick={() => void back()}
              title="Undo the last Sold/Unsold result and return to that player"
            >
              ← Back
            </button>
          )}
        </div>
        <section
          ref={board}
          className="teams-container"
          aria-label="All teams kitty left and maximum bid"
        >
          {Array.from(
            { length: Math.ceil(teams.length / columns) },
            (_, row) => (
              <div className="teams-row" key={row}>
                {teams.slice(row * columns, (row + 1) * columns).map((team) => {
                  const stats = teamSummary(state, team.id);
                  const eligible = !!current && stats.count < competition.squadSize &&
                    stats.maxBid >= competition.basePoints &&
                    (current.tier === "elite" ? stats.elite === 0 : stats.elite === 1);
                  return (
                    <article className="team-stat-card" key={team.id}>
                      {admin && current && (
                        <button type="button" className="kitty-select-button"
                          aria-label={`Select ${team.name} as winning team`}
                          title={!eligible ? "This team is not eligible for the current player" : Number(bid) > stats.maxBid
                            ? `Current bid exceeds this team's maximum of ${formatPoints(stats.maxBid)}`
                            : `Select ${team.name} at the current bid`}
                          disabled={locked || !!draft || !eligible || !validBid || Number(bid) > stats.maxBid}
                          onClick={() => {
                            setError("");
                            setDraft({ player: current, version: state.version, teamId: team.id, bid });
                          }} />
                      )}
                      <div className="team-logo-container">
                        <span
                          className="auction-team-logo"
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
                        <p
                          className="auction-owner-small"
                          title={team.ownerName}
                        >
                          Owner: {team.ownerName || "TBA"}
                        </p>
                        <div className="stat-row">
                          <span className="stat-label">Players:</span>
                          <span className="stat-value">
                            {stats.count}/{competition.squadSize}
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
                          <span className="auction-elite-note">
                            Icon selected
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ),
          )}
        </section>
        {draft && (
          <SaleDialog
            draft={draft}
            state={state}
            gender={gender}
            busy={busy}
            error={error}
            close={() => {
              setDraft(null);
              setError("");
            }}
            save={(teamId, points) => void record("sold", teamId, points)}
          />
        )}
      </div>
    </main>
  );
}

function DrawNumber({ numbers, startsAt }: { numbers: number[]; startsAt?: number }) {
  const [index, setIndex] = useState(-1);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setIndex(
      startsAt ? Math.floor((auctionTime() - startsAt) / 50) : -1,
    ), 16);
    return () => clearInterval(timer);
  }, [startsAt]);
  return (
    <span aria-hidden="true">
      #{numbers.length && index >= 0 ? numbers[index % numbers.length] : "—"}
    </span>
  );
}
function DynamicPlayerCard({ player: p, projector }: { player: Player; projector: boolean }) {
  const statsLeft = [
    ["MATCHES", p.matches],
    ["RUNS", p.runs],
    ["AVERAGE", formatDecimalStat(p.average)],
    ["SR", formatDecimalStat(p.strikeRate)],
  ];
  const statsRight = [
    ["MATCHES", p.bowlingMatches],
    ["WICKETS", p.wickets],
    ["AVERAGE", formatDecimalStat(p.bowlingAverage)],
    ["ECONOMY", formatDecimalStat(p.economy)],
  ];
  return (
    <div className="player-card-image auction-dynamic-card">
      <h2 className="auction-card-name">{p.name}</h2>
      <div className="auction-card-stats left">
        {statsLeft.map(([label, value]) => (
          <div key={String(label)}>
            <span>{label}</span>
            <strong>{value ?? "N/A"}</strong>
          </div>
        ))}
      </div>
      <div className="auction-card-center">
        <div className="auction-card-portrait">
          <RecordImage
            src={p.photoUrl}
            alt={p.name}
            contain
            zoomPreview={projector}
            fallback={
              <>
                <span>
                  {p.name
                    .split(" ")
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join("")}
                </span>
                <small>PHOTO PENDING</small>
              </>
            }
          />
        </div>
        <div className="auction-card-caption">
          <p className="auction-card-role">{p.role}</p>
          <PlayerRating player={p} />
        </div>
      </div>
      <div className="auction-card-stats right">
        {statsRight.map(([label, value]) => (
          <div key={String(label)}>
            <span>{label}</span>
            <strong>{value ?? "N/A"}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
function SaleDialog({
  draft,
  state,
  gender,
  busy,
  error,
  close,
  save,
}: {
  draft: Draft;
  state: State;
  gender: Gender;
  busy: boolean;
  error: string;
  close: () => void;
  save: (team: string, points: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [teamId, setTeam] = useState(draft.teamId || "");
  const c = state.competitions.find((c) => c.id === gender)!;
  const [bid, setBid] = useState(draft.bid);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    if (draft.teamId) {
      const amount = dialog.querySelector<HTMLInputElement>('input[name="points"]');
      amount?.focus();
      amount?.select();
    }
    return () => dialog.close();
  }, [draft.teamId]);
  return (
    <dialog
      ref={ref}
      className="auction-sale-dialog"
      aria-labelledby="auction-sale-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <h2 id="auction-sale-title">Confirm selection</h2>
      <p>{draft.player.name}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          save(String(fields.get("team")), Number(fields.get("points")));
        }}
      >
        <label>
          Selecting team
          <select
            name="team"
            required
            value={teamId}
            onChange={(e) => setTeam(e.target.value)}
            disabled={busy}
          >
            <option value="">Choose a team</option>
            {state.teams
              .filter((t) => t.competition === gender)
              .map((t) => {
                const stats = teamSummary(state, t.id);
                const eligible =
                  stats.count < c.squadSize &&
                  stats.maxBid >= c.basePoints &&
                  (draft.player.tier === "elite" ? stats.elite === 0 : stats.elite === 1);
                return (
                  <option key={t.id} value={t.id} disabled={!eligible}>
                    {t.name}
                    {eligible
                      ? ` — max ${formatPoints(stats.maxBid)}`
                      : " — ineligible"}
                  </option>
                );
              })}
          </select>
        </label>
        <BidInput value={bid} onChange={setBid} minimum={c.basePoints}
          maximum={teamId ? teamSummary(state, teamId).maxBid : c.budget}
          disabled={busy} adjustments={false} />
        {teamId && (
          <p className="auction-bid-limit">
            Kitty left: {formatPoints(teamSummary(state, teamId).remaining)} ·
            Max bid: {formatPoints(teamSummary(state, teamId).maxBid)}
          </p>
        )}
        {error && (
          <p className="auction-dialog-error" role="alert">
            {error}
          </p>
        )}
        <div>
          <button
            type="button"
            className="auction-cancel"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
          <button className="action-btn sold-btn" disabled={busy}>
            {busy ? "Saving…" : "Confirm Selection"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
