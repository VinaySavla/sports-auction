"use client";

import Link from "next/link";
import {
  fetchAuction,
  fetchWithTimeout,
  SessionExpiredError,
} from "@/lib/client-http";
import KittyBoard from "./kitty-board";
import { ImageField, RecordImage } from "./record-image";
import { BidInput } from "./bid-input";
import { AssignmentFields, assignmentValues } from "./assignment-fields";
import { PlayerRating } from "./player-rating";
import { PlayerSheetFields, RadioChoices, playerSheetValues } from "./player-sheet-fields";
import { formatDecimalStat, PLAYER_STAT_FIELDS, PLAYER_TEXT_FIELDS, tierLabel } from "@/lib/player-fields";
import { ownerSelectionMessages } from "@/lib/owner-selection-messages";
import { TournamentHeader } from "./tournament-brand";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Clock3,
  ExternalLink,
  Gavel,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Monitor,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { auctionResetPhrase, formatPoints, readiness, teamSummary } from "@/lib/auction";
import type { Command, Gender, Player, State, Team } from "@/lib/types";

const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("");
const time = (at: string) =>
  new Date(at).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
const phaseName = (phase: string) =>
  phase === "elite"
    ? "Icons round"
    : phase === "normal"
      ? "Players round"
      : "Auction complete";
const nav = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/desk", label: "Auction desk", icon: Gavel },
  { href: "/admin/players", label: "Players", icon: Users },
  { href: "/admin/teams", label: "Teams", icon: ShieldCheck },
  { href: "/admin/settings", label: "Rules & setup", icon: Settings2 },
  { href: "/admin/history", label: "Activity log", icon: ClipboardList },
  { href: "/admin/notifications", label: "WhatsApp", icon: MessageCircle },
];
type Editor =
  | { kind: "player"; item?: Player }
  | { kind: "team"; item?: Team }
  | null;

const subscribeViewport = (callback: () => void) => {
  const query = window.matchMedia("(max-width: 720px)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};

export default function AuctionApp({
  initial,
  admin,
  path,
}: {
  initial: State;
  admin: boolean;
  path: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const narrow = useSyncExternalStore(
    subscribeViewport,
    () => window.matchMedia("(max-width: 720px)").matches,
    () => false,
  );
  const [s, setState] = useState(initial);
  const [saleReview, setSaleReview] = useState<{
    playerId: string;
    version: number;
  } | null>(null);
  const settingsRevision = useRef<number | null>(null);
  const gender: Gender =
    searchParams.get("competition") === "female" ? "female" : "male";
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const [online, setOnline] = useState(true);
  const [updated, setUpdated] = useState("");
  const [search, setSearch] = useState("");
  const filter = searchParams.get("status") || "all";
  const [editorState, setEditor] = useState<Editor>(null);
  const [dismissedEdit, setDismissedEdit] = useState<string | null>(null);
  const editId = searchParams.get("edit");
  const editPlayer =
    path === "/admin/players"
      ? s.players.find((p) => p.id === editId && p.competition === gender)
      : undefined;
  const editTeam =
    path === "/admin/teams"
      ? s.teams.find((t) => t.id === editId && t.competition === gender)
      : undefined;
  const editor: Editor =
    editorState ||
    (admin && editId !== dismissedEdit
      ? editPlayer
        ? { kind: "player", item: editPlayer }
        : editTeam
          ? { kind: "team", item: editTeam }
          : null
      : null);
  function closeEditor() {
    setEditor(null);
    setDismissedEdit(editId);
  }
  const [mobileNav, setMobileNav] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState("");
  const [bid, setBid] = useState("");
  const [confirmSale, setConfirmSale] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [resultStamp, setResultStamp] = useState<"sold" | "unsold" | null>(
    null,
  );
  const motionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (motionTimer.current) clearTimeout(motionTimer.current);
    },
    [],
  );
  const [profile, setProfile] = useState<Player | null>(null);
  useEffect(() => {
    let mounted = true;
    let refreshing = false;
    let version = initial.version;
    async function refresh() {
      if (document.hidden || refreshing) return;
      refreshing = true;
      try {
        const next = await fetchAuction(admin, version);
        if (mounted) {
          if (next) {
            version = next.version;
            setState((previous) =>
              next.version >= previous.version ? next : previous,
            );
          }
          setOnline(true);
          setUpdated(time(new Date().toISOString()));
        }
      } catch (error) {
        if (error instanceof SessionExpiredError) router.replace("/login");
        if (mounted) setOnline(false);
      } finally {
        refreshing = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 3000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      mounted = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [admin, router, initial.version]);
  const c = s.competitions.find((c) => c.id === gender)!;
  const teams = s.teams.filter((t) => t.competition === gender);
  const players = s.players.filter((p) => p.competition === gender);
  const current = players.find((p) => p.id === c.currentPlayerId);
  const sold = players.filter((p) => p.status === "sold");
  const eliteFilled = teams.filter(
    (t) => teamSummary(s, t.id).elite === 1,
  ).length;
  const issues = readiness(s, gender);
  const pending = players.filter(
    (p) => p.tier === c.phase && p.status === "pending",
  );
  const unsold = players.filter(
    (p) => p.tier === c.phase && p.status === "unsold",
  );
  const events = s.events
    .filter((e) => e.competition === gender)
    .slice()
    .reverse();
  const section = path.split("/").at(-1) || "live";
  const ownerMessages = admin && section === "notifications" ? ownerSelectionMessages(s, gender) : null;
  const [whatsApp, setWhatsApp] = useState<{ configured: boolean; enabled: boolean; templateStatus: string | null } | null>(null);
  useEffect(() => {
    if (!admin || section !== "notifications") return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetchWithTimeout("/api/whatsapp", { signal: controller.signal });
        if (response.ok) setWhatsApp(await response.json());
      } catch {
        if (!controller.signal.aborted) setWhatsApp(null);
      }
    };
    void refresh();
    const interval = setInterval(refresh, 30000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [admin, section]);

  async function sendWhatsApp(notificationId: string, name: string) {
    if (busy || !window.confirm(`Send the selection confirmation to ${name} on WhatsApp?`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetchWithTimeout("/api/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      }, 25000);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "WhatsApp request failed.");
      const next: State = result;
      setState(previous => next.version >= previous.version ? next : previous);
      const status = next.notifications.find(item => item.id === notificationId)?.delivery;
      setNotice({
        text: status === "accepted" ? "Meta accepted the message for delivery."
          : status === "rejected" ? "Meta rejected the send request. Check billing and message setup before retrying."
          : "Delivery is uncertain. Check WhatsApp Manager before taking further action.",
        error: status !== "accepted",
      });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function sendOwnerSelections(count: number) {
    if (busy || !window.confirm(`Send WhatsApp confirmations to ${count} preselected owner-side ${count === 1 ? "player" : "players"}?`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetchWithTimeout("/api/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send-owner-selections", competition: gender }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "WhatsApp request failed.");
      setNotice({
        text: `Sending ${result.queued} owner-side ${result.queued === 1 ? "confirmation" : "confirmations"}. Each message’s status will update below.`,
        error: false,
      });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }
  const isDesk = path === "/admin/desk";
  const overview = path === "/admin";
  const eventScreen = isDesk || path === "/projector";
  const pageTitle = overview
    ? "Auction overview"
    : isDesk
      ? "Auction desk"
      : section === "players"
        ? "The player pool"
        : section === "teams"
          ? "Meet the teams"
          : section === "settings"
            ? "Rules & setup"
            : section === "history"
              ? "Activity log"
              : section === "notifications"
                ? "Selection messages"
                : "The auction, as it happens.";
  async function run(
    command: Command,
    expectedVersion = s.version,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setNotice(null);
    try {
      const r = await fetchWithTimeout("/api/auction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, version: expectedVersion }),
      });
      const next = await r.json();
      if (r.status === 401) {
        router.replace("/login");
        return false;
      }
      if (!r.ok) throw new Error(next.error || "Could not save this change.");
      setState((previous) =>
        next.version >= previous.version ? next : previous,
      );
      setNotice({ text: "Saved successfully.", error: false });
      if (command.type === "sell" || command.type === "unsold") {
        setResultStamp(command.type === "sell" ? "sold" : "unsold");
        if (motionTimer.current) clearTimeout(motionTimer.current);
        motionTimer.current = setTimeout(
          () => setResultStamp(null),
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? 0
            : 1400,
        );
      }
      return true;
    } catch (e) {
      setNotice({ text: (e as Error).message, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function drawNext() {
    if (busy || drawing) return;
    setDrawing(true);
    setResultStamp(null);
    const success = await run({ type: "draw", competition: gender });
    if (!success) {
      setDrawing(false);
      return;
    }
    if (motionTimer.current) clearTimeout(motionTimer.current);
    motionTimer.current = setTimeout(
      () => setDrawing(false),
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1000,
    );
  }
  function switchGender(value: Gender) {
    router.replace(`${path}?competition=${value}`, { scroll: false });
    if (motionTimer.current) clearTimeout(motionTimer.current);
    setDrawing(false);
    setResultStamp(null);
    setSelectedTeam("");
    setBid("");
    setConfirmSale(false);
    setNotice(null);
    setSaleReview(null);
    settingsRevision.current = null;
  }
  function setFilter(value: string) {
    const query = new URLSearchParams(searchParams.toString());
    if (value === "all") query.delete("status");
    else query.set("status", value);
    router.replace(`${path}?${query.toString()}`, { scroll: false });
  }
  function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportCsv() {
    const escape = (v: string | number) =>
      `"${String(v)
        .replace(/^[=+@-]/, "'$&")
        .replaceAll('"', '""')}"`;
    const rows = [
      [
        "Number",
        "Player",
        "Gender",
        "Auction category",
        "Role",
        "Status",
        "Team",
        "Winning points",
      ],
      ...players.map((p) => [
        p.number,
        p.name,
        p.competition,
        tierLabel(p.tier),
        p.role,
        p.status,
        teams.find((t) => t.id === p.teamId)?.name || "",
        p.soldPoints,
      ]),
    ];
    download(
      `sports-auction-${gender}-results.csv`,
      rows.map((r) => r.map((v) => escape(v)).join(",")).join("\r\n"),
      "text/csv;charset=utf-8",
    );
  }
  const spotlight =
    current ||
    players.find((p) => p.tier === c.phase && p.status === "pending") ||
    sold.at(-1);

  return (
    <div
      className={`app-shell ${admin ? "admin-shell" : "public-shell"} ${path === "/projector" ? "projector" : ""} ${eventScreen ? "event-screen" : ""}`}
      style={
        {
          "--kitty-row-count": Math.max(1, Math.ceil(teams.length / 5)),
        } as React.CSSProperties
      }
    >
      {admin && (
        <aside
          id="admin-navigation"
          className={`sidebar ${mobileNav ? "mobile-open" : ""}`}
          inert={(eventScreen || narrow) && !mobileNav}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setMobileNav(false);
              document
                .querySelector<HTMLButtonElement>(
                  'button[aria-label="Toggle navigation"]',
                )
                ?.focus();
            }
          }}
        >
          <ScopedLink href="/admin" className="brand">
            <span>
              SPORTS AUCTION<small>AUCTION CONTROL</small>
            </span>
          </ScopedLink>
          <div className="sidebar-season">
            <span>THE SEVENTH CHAPTER</span>
            <strong>Demo season</strong>
          </div>
          <p className="nav-label">WORKSPACE</p>
          <nav aria-label="Admin navigation">
            {nav.map(({ href, label, icon: Icon }) => (
              <ScopedLink
                key={href}
                href={href}
                onClick={() => setMobileNav(false)}
                className={path === href ? "active" : ""}
              >
                <Icon size={18} />
                {label}
                {path === href && <ChevronRight size={14} />}
              </ScopedLink>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="sidebar-help">
              <CircleHelp size={18} />
              <div>
                <b>Built for auction day.</b>
                <span>Every result, safely recorded.</span>
              </div>
            </div>
            <ScopedLink href="/" target="_blank">
              <ExternalLink size={16} />
              Open public website
            </ScopedLink>
            <button
              onClick={async () => {
                await fetchWithTimeout("/api/session", { method: "DELETE" });
                router.replace("/login");
              }}
            >
              <LogOut size={16} />
              Sign out
            </button>
            <span className="admin-identity">
              <span>AD</span>
              <span>
                <b>Organizer</b>
                <small>Administrator</small>
              </span>
              <ShieldCheck size={16} />
            </span>
          </div>
        </aside>
      )}
      <div className="workspace">
        {!eventScreen && <TournamentHeader />}
        <header className="topbar">
          {admin ? (
            <>
              <button
                className="icon-button mobile-menu"
                aria-label="Toggle navigation"
                aria-expanded={mobileNav}
                aria-controls="admin-navigation"
                onClick={() => setMobileNav(!mobileNav)}
              >
                {mobileNav ? <X /> : <Menu />}
              </button>
              <span className="breadcrumb">
                <ScopedLink href="/admin">Admin portal</ScopedLink>{" "}
                <ChevronRight size={13} />
                <strong>{nav.find((n) => n.href === path)?.label}</strong>
              </span>
            </>
          ) : (
            <>
              <nav className="public-nav" aria-label="Main navigation">
                <ScopedLink className={path === "/" ? "active" : ""} href="/">
                  Auction Live
                </ScopedLink>
                <ScopedLink
                  className={
                    path === "/players" && filter === "all" ? "active" : ""
                  }
                  href="/players"
                >
                  Players
                </ScopedLink>
                <ScopedLink
                  className={path === "/teams" ? "active" : ""}
                  href="/teams"
                >
                  Teams
                </ScopedLink>
                <ScopedLink
                  className={
                    path === "/players" && filter === "sold" ? "active" : ""
                  }
                  href="/players?status=sold"
                >
                  Sold Players
                </ScopedLink>
                <ScopedLink
                  className={
                    path === "/players" && filter === "unsold" ? "active" : ""
                  }
                  href="/players?status=unsold"
                >
                  Unsold Players
                </ScopedLink>
                <ScopedLink
                  className={
                    path === "/players" && filter === "pending" ? "active" : ""
                  }
                  href="/players?status=pending"
                >
                  Yet to Auction
                </ScopedLink>
              </nav>
            </>
          )}
          <div className="topbar-right">
            <span className="connection">
              <i className={online ? "connected" : "disconnected"} />
              {online ? "Connected" : "Offline"}
            </span>
            {admin ? (
              <ScopedLink
                className="button small secondary"
                href="/projector"
                target="_blank"
              >
                <Monitor size={15} />
                Projector view
                <ExternalLink size={12} />
              </ScopedLink>
            ) : (
              <>
                <ScopedLink
                  className="button small secondary public-projector-link"
                  href="/projector"
                  target="_blank"
                >
                  <Monitor size={14} />
                  Full-screen auction
                </ScopedLink>
                <ScopedLink className="button small secondary" href="/admin">
                  Organizer access
                  <ArrowRight size={14} />
                </ScopedLink>
              </>
            )}
          </div>
        </header>
        <main className="main-content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">
                SPORTS AUCTION
              </p>
              <h1>{pageTitle}</h1>
              <p>
                {overview
                  ? "A clear view of every player, every team and every point."
                  : isDesk
                    ? "Record the moment. Keep the auction moving."
                    : section === "players"
                      ? "The talent. The numbers. The next winning squad."
                      : section === "teams"
                        ? "Follow the squads as they come together."
                        : section === "settings"
                          ? "Set the ground rules before the first player is drawn."
                          : section === "history"
                            ? "A permanent record of draws, results and corrections."
                            : section === "notifications"
                              ? "Review the message attached to each confirmed selection."
                              : "Follow every selection and see the squads take shape."}
              </p>
            </div>
            <div className="heading-actions">
              {admin &&
                (overview || section === "players" || section === "teams") && (
                  <button className="button secondary" onClick={exportCsv}>
                    <ArrowDownToLine size={16} />
                    Export results
                  </button>
                )}
              {overview && (
                <ScopedLink className="button primary" href="/admin/desk">
                  Open auction screen
                  <ArrowRight size={16} />
                </ScopedLink>
              )}
              {admin && (overview || section === "settings") && (
                  <button
                    className="button secondary"
                    disabled={busy || !online}
                    onClick={() => {
                      const phrase = s.sampleData ? "RESET" : auctionResetPhrase(gender);
                      if (window.prompt(`${c.name} will restart at the Icons round. Owner-side selections, team and player profiles, and rules will be kept. Other results for this competition will be cleared. Type ${phrase} to confirm.`) === phrase)
                        void run({
                          type: "reset-auction",
                          competition: gender,
                          confirmation: phrase,
                        });
                    }}
                  >
                    {gender === "male" ? "Reset men’s auction" : "Reset women’s auction"}
                  </button>
                )}
            </div>
          </div>
          <div className="competition-bar">
            <div className="segmented" aria-label="Competition">
              <button
                aria-pressed={gender === "male"}
                className={gender === "male" ? "active" : ""}
                onClick={() => switchGender("male")}
              >
                Men’s auction
                <span>
                  {s.players.filter((p) => p.competition === "male").length}
                </span>
              </button>
              <button
                aria-pressed={gender === "female"}
                className={gender === "female" ? "active" : ""}
                onClick={() => switchGender("female")}
              >
                Women’s auction
                <span>
                  {s.players.filter((p) => p.competition === "female").length}
                </span>
              </button>
            </div>
            <div className="competition-meta">
              <span className="round-label">
                <i />
                {phaseName(c.phase)}
              </span>
            </div>
          </div>
          {!online && (
            <div className="notice error" role="alert">
              Connection lost. Showing the last saved results. Recording is
              disabled until the connection returns.
            </div>
          )}
          {notice && (
            <div
              className={`notice ${notice.error ? "error" : "success"}`}
              role={notice.error ? "alert" : "status"}
            >
              {notice.error ? <CircleHelp size={17} /> : <Check size={17} />}
              <span>{notice.text}</span>
              <button
                aria-label="Dismiss notification"
                onClick={() => setNotice(null)}
              >
                <X size={16} />
              </button>
            </div>
          )}

          {(overview || isDesk || path === "/" || path === "/projector") && (
            <>
              <div className="metrics">
                <Metric
                  label="PLAYERS IN THE POOL"
                  value={players.length}
                  detail={`${players.filter((p) => p.tier === "elite").length} icon · ${players.filter((p) => p.tier === "normal").length} players`}
                  icon={<Users size={19} />}
                />
                <Metric
                  label="CONFIRMED SELECTIONS"
                  value={sold.length}
                  detail={`${players.filter((p) => p.status === "unsold").length} marked unsold`}
                  icon={<Check size={19} />}
                />
                <Metric
                  label="TEAMS WITH AN ICON"
                  value={`${eliteFilled}/${teams.length}`}
                  detail="One icon player per team"
                  icon={<Trophy size={19} />}
                />
                <Metric
                  label="POINTS ALLOCATED"
                  value={formatPoints(
                    sold.reduce((n, p) => n + p.soldPoints, 0),
                  )}
                  detail={`of ${formatPoints(c.budget * teams.length)} available`}
                  icon={<Activity size={19} />}
                />
              </div>
              <div className={`auction-layout ${isDesk ? "desk-layout" : ""}`}>
                <section className="auction-stage" aria-busy={drawing}>
                  <div className="stage-top">
                    <span className="stage-status">
                      <i />
                      {current
                        ? "AT THE AUCTION DESK"
                        : c.phase === "complete"
                          ? "ALL SQUADS CONFIRMED"
                          : "READY FOR THE NEXT CHAPTER"}
                    </span>
                    <span>ROUND {c.phase === "elite" ? "01" : "02"} / 02</span>
                  </div>
                  <div className="stage-body" key={spotlight?.id || "waiting"}>
                    <div className="stage-copy">
                      <span className="tag gold">
                        {spotlight?.tier === "elite"
                          ? "★ ICONS"
                          : "PLAYER SPOTLIGHT"}
                      </span>
                      <span className="stage-number">
                        PLAYER #
                        {spotlight
                          ? String(spotlight.number).padStart(2, "0")
                          : "—"}
                      </span>
                      <h2>{spotlight?.name || "A season to remember."}</h2>
                      <p>
                        {spotlight?.role ||
                          "Every selection starts a new story."}
                        <span> / </span>
                        {gender === "male"
                          ? "Men’s competition"
                          : "Women’s competition"}
                      </p>
                      <div className="stage-stats">
                        <span>
                          <strong>{spotlight?.matches ?? "—"}</strong>MATCHES
                        </span>
                        <span>
                          <strong>{spotlight?.runs ?? "—"}</strong>RUNS
                        </span>
                        <span>
                          <strong>{spotlight?.wickets ?? "—"}</strong>WICKETS
                        </span>
                      </div>
                    </div>
                    <div className="stage-art" aria-hidden="true">
                      <span className="stage-orbit" />
                      <span className="stage-initials">
                        {spotlight ? initials(spotlight.name) : "G7"}
                      </span>
                      <span className="stage-art-caption">
                        SPORTS AUCTION
                        <br />
                        <b>LIVE</b>
                      </span>
                    </div>
                  </div>
                  <div className="stage-footer">
                    <span>
                      {current
                        ? "Awaiting a confirmed result"
                        : c.started
                          ? "Results saved. Ready when you are."
                          : "Auction has not started"}
                    </span>
                    <span>
                      BASE <b>{formatPoints(c.basePoints)} PTS</b>
                    </span>
                  </div>
                  {drawing && (
                    <div className="draw-overlay" role="status">
                      <Gavel size={32} />
                      <span className="draw-reel" aria-hidden="true">
                        <span>
                          {players
                            .filter((p) => p.tier === c.phase)
                            .slice(0, 7)
                            .map((p) => (
                              <b key={p.id}>
                                {String(p.number).padStart(2, "0")}
                              </b>
                            ))}
                        </span>
                      </span>
                      <strong>Drawing the next player…</strong>
                      <span>THE NEXT CHAPTER STARTS HERE</span>
                    </div>
                  )}
                  {resultStamp && (
                    <div
                      className={"result-overlay " + resultStamp}
                      role="status"
                    >
                      <span>{resultStamp === "sold" ? "SOLD" : "UNSOLD"}</span>
                      <strong>
                        {resultStamp === "sold"
                          ? "Selection confirmed"
                          : "Returns for re-auction"}
                      </strong>
                    </div>
                  )}
                </section>
                {isDesk ? (
                  <section className="panel sale-panel">
                    <div className="panel-heading">
                      <div>
                        <p className="eyebrow">AUCTION CONTROL</p>
                        <h2>{current ? "Record selection" : "Next player"}</h2>
                      </div>
                      <Gavel size={20} />
                    </div>
                    {current ? (
                      <form
                        key={current.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          setConfirmSale(true);
                          setSaleReview({
                            playerId: current.id,
                            version: s.version,
                          });
                        }}
                      >
                        <label>
                          Selecting team
                          <select
                            required
                            value={selectedTeam}
                            onChange={(e) => {
                              setSelectedTeam(e.target.value);
                              setConfirmSale(false);
                            }}
                          >
                            <option value="">Choose a team</option>
                            {teams.map((t) => {
                              const stats = teamSummary(s, t.id);
                              const eligible =
                                stats.count < c.squadSize &&
                                (c.phase !== "elite" || !stats.elite);
                              return (
                                <option
                                  key={t.id}
                                  value={t.id}
                                  disabled={!eligible}
                                >
                                  {t.name}
                                  {!eligible
                                    ? " — ineligible"
                                    : ` — max ${formatPoints(stats.maxBid)}`}
                                </option>
                              );
                            })}
                          </select>
                        </label>
                        <BidInput value={bid}
                          onChange={(value) => { setBid(value); setConfirmSale(false); }}
                          minimum={c.basePoints}
                          maximum={selectedTeam ? teamSummary(s, selectedTeam).maxBid : c.budget}
                          disabled={busy} />
                        {selectedTeam && (
                          <div className="bid-limit">
                            <span>Maximum allowed</span>
                            <strong>
                              {formatPoints(
                                teamSummary(s, selectedTeam).maxBid,
                              )}{" "}
                              pts
                            </strong>
                          </div>
                        )}
                        {confirmSale && saleReview?.playerId === current.id ? (
                          <div className="confirm-sale">
                            <strong>Confirm this selection?</strong>
                            <p>
                              {current.name} →{" "}
                              {teams.find((t) => t.id === selectedTeam)?.name}
                              <br />
                              {formatPoints(Number(bid))} points
                            </p>
                            <div className="button-row">
                              <button
                                type="button"
                                className="button secondary"
                                onClick={() => setConfirmSale(false)}
                              >
                                Back
                              </button>
                              <button
                                type="button"
                                className="button primary"
                                disabled={busy || drawing || !online}
                                onClick={async () => {
                                  if (
                                    await run(
                                      {
                                        type: "sell",
                                        competition: gender,
                                        playerId: saleReview?.playerId,
                                        teamId: selectedTeam,
                                        points: Number(bid),
                                      },
                                      saleReview?.version ?? s.version,
                                    )
                                  ) {
                                    setConfirmSale(false);
                                    setSelectedTeam("");
                                    setBid("");
                                  }
                                }}
                              >
                                Confirm & save
                                <Check size={15} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            className="button primary full"
                            disabled={busy || drawing || !online}
                          >
                            Review selection
                            <ArrowRight size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="button text full"
                          disabled={busy || drawing || !online}
                          onClick={async () => {
                            if (confirm(`Mark ${current.name} unsold?`)) {
                              if (
                                await run({
                                  type: "unsold",
                                  competition: gender,
                                  playerId: current.id,
                                })
                              )
                                setConfirmSale(false);
                            }
                          }}
                        >
                          Mark player unsold
                        </button>
                        <p className="fine-print">
                          <ShieldCheck size={13} /> Budget and squad rules
                          checked on save.
                        </p>
                      </form>
                    ) : (
                      <div className="draw-panel">
                        <span className="draw-icon">
                          <Gavel size={30} />
                        </span>
                        <p>
                          {c.phase === "complete"
                            ? "All squads are complete. Results are available on the public website."
                            : `${pending.length} pending players in this round. Draw a player when the room is ready.`}
                        </p>
                        {!c.started && issues.length > 0 && (
                          <div className="notice error">{issues.join(" ")}</div>
                        )}
                        <button
                          className="button primary full"
                          disabled={
                            busy ||
                            drawing ||
                            !online ||
                            !pending.length ||
                            c.phase === "complete" ||
                            issues.length > 0
                          }
                          onClick={() => {
                            setSelectedTeam("");
                            setBid("");
                            void drawNext();
                          }}
                        >
                          Draw next player
                          <ArrowRight size={16} />
                        </button>
                        {unsold.length > 0 && (
                          <button
                            className="button secondary full"
                            disabled={busy || drawing || !online}
                            onClick={() =>
                              void run({ type: "requeue", competition: gender })
                            }
                          >
                            Requeue {unsold.length} unsold players
                          </button>
                        )}
                        {c.phase === "elite" && (
                          <button
                            className="button secondary full"
                            disabled={
                              busy ||
                              !online ||
                              eliteFilled !== teams.length ||
                              !teams.length
                            }
                            onClick={() =>
                              void run({ type: "advance", competition: gender })
                            }
                          >
                            Start players round
                            <ArrowRight size={16} />
                          </button>
                        )}
                        {c.phase === "normal" && (
                          <button
                            className="button secondary full"
                            disabled={
                              busy ||
                              !online ||
                              !teams.every(
                                (t) =>
                                  teamSummary(s, t.id).count === c.squadSize,
                              )
                            }
                            onClick={() =>
                              void run({
                                type: "complete",
                                competition: gender,
                              })
                            }
                          >
                            Complete auction
                            <Check size={16} />
                          </button>
                        )}
                        <p className="fine-print">
                          {c.phase === "elite"
                            ? "Players round unlocks after every team has one icon."
                            : "Every team must fill its squad to complete."}
                        </p>
                      </div>
                    )}
                  </section>
                ) : (
                  <section className="panel round-panel">
                    <div className="panel-heading">
                      <div>
                        <p className="eyebrow">THE AUCTION FORMAT</p>
                        <h2>Two rounds. One squad.</h2>
                      </div>
                      <Trophy size={21} />
                    </div>
                    <div
                      className={`round-step ${c.phase === "elite" ? "current" : "done"}`}
                    >
                      <span>01</span>
                      <div>
                        <h3>Icon selection</h3>
                        <p>One icon player for every team.</p>
                        <div className="progress-track">
                          <i
                            style={{
                              width: `${teams.length ? (eliteFilled / teams.length) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <small>
                          {eliteFilled} of {teams.length} teams ready
                        </small>
                      </div>
                    </div>
                    <div
                      className={`round-step ${c.phase === "normal" ? "current" : ""}`}
                    >
                      <span>02</span>
                      <div>
                        <h3>Build the squad</h3>
                        <p>
                          Fill {c.squadSize - 1} more places from the players
                          pool.
                        </p>
                        <small>
                          {c.phase === "elite"
                            ? "Unlocks after icon selection"
                            : c.phase === "complete"
                              ? "All squads complete"
                              : "Players round in progress"}
                        </small>
                      </div>
                    </div>
                    <div className="round-note">
                      <ShieldCheck size={18} />
                      <span>
                        One shared purse of{" "}
                        <b>{formatPoints(c.budget)} points</b> per team.
                      </span>
                    </div>
                  </section>
                )}
              </div>
              <KittyBoard state={s} gender={gender} fixed={eventScreen} />
              <div className="bottom-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Recent activity</h2>
                    {admin ? (
                      <ScopedLink href="/admin/history" className="text-link">
                        View all
                        <ArrowRight size={14} />
                      </ScopedLink>
                    ) : (
                      <Clock3 size={18} />
                    )}
                  </div>
                  {events.length ? (
                    events.slice(0, 4).map((e) => (
                      <div className="activity-row" key={e.id}>
                        <span className="activity-icon">
                          <Gavel size={15} />
                        </span>
                        <p>
                          {e.message}
                          <small>{time(e.at)} IST</small>
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="empty-state">
                      <Clock3 size={26} />
                      <h3>The story starts here.</h3>
                      <p>Confirmed draws and selections will appear here.</p>
                    </div>
                  )}
                </section>
                <section className="panel next-panel">
                  <p className="eyebrow">ON THE RADAR</p>
                  <h2>
                    {c.phase === "elite"
                      ? "Icons to watch"
                      : "Next in the pool"}
                  </h2>
                  {players
                    .filter((p) => p.tier === c.phase && p.status === "pending")
                    .slice(0, 3)
                    .map((p) => (
                      <button
                        className="watch-player"
                        key={p.id}
                        onClick={() => setProfile(p)}
                      >
                        <span className="mini-avatar">{initials(p.name)}</span>
                        <span>
                          <b>{p.name}</b>
                          <small>{p.role}</small>
                        </span>
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  {!pending.length && (
                    <p className="muted">No pending players in this round.</p>
                  )}
                  <ScopedLink
                    href={admin ? "/admin/players" : "/players"}
                    className="text-link"
                  >
                    Explore the player pool
                    <ArrowRight size={14} />
                  </ScopedLink>
                </section>
              </div>
            </>
          )}

          {section === "players" && (
            <>
              <div className="list-toolbar">
                <label className="search-box">
                  <Search size={18} />
                  <input
                    aria-label="Search players"
                    placeholder="Search by name or player number"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Filter players"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">All players</option>
                  <option value="elite">Icons</option>
                  <option value="normal">Players</option>
                  <option value="pending">Yet to auction</option>
                  <option value="sold">Selected</option>
                  <option value="unsold">Unsold</option>
                </select>
                {admin && (
                  <button
                    className="button primary"
                    disabled={c.started}
                    onClick={() => setEditor({ kind: "player" })}
                  >
                    <Plus size={16} />
                    Add player
                  </button>
                )}
              </div>
              {admin && (
                <div className="subtle-notice">
                  <CircleHelp size={16} />
                  {c.started
                    ? "Profile details and photos can be edited. Icon/players assignments and roster additions are locked."
                    : "Playing role and auction category are separate fields."}
                </div>
              )}
              <div className="player-grid">
                {players
                  .filter(
                    (p) =>
                      `${p.name} ${p.number}`
                        .toLowerCase()
                        .includes(search.toLowerCase()) &&
                      (filter === "all" ||
                        p.tier === filter ||
                        p.status === filter),
                  )
                  .map((p) => (
                    <div key={p.id}>
                      <PlayerCard
                        player={p}
                        teams={teams}
                        onProfile={setProfile}
                      />
                      {admin && (
                        <div className="edit-player-row">
                          <button
                            disabled={busy}
                            onClick={() =>
                              setEditor({ kind: "player", item: p })
                            }
                          >
                            Edit player
                          </button>
                          <button
                            disabled={c.started || busy}
                            onClick={() => {
                              if (confirm(`Remove ${p.name} from the pool?`))
                                void run({
                                  type: "delete-player",
                                  competition: gender,
                                  playerId: p.id,
                                });
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
              </div>
              {!players.some(
                (p) =>
                  `${p.name} ${p.number}`
                    .toLowerCase()
                    .includes(search.toLowerCase()) &&
                  (filter === "all" ||
                    p.tier === filter ||
                    p.status === filter),
              ) && (
                <div className="empty-state">
                  <Search size={28} />
                  <h3>No players found.</h3>
                  <p>Try a different name, number or filter.</p>
                </div>
              )}
            </>
          )}

          {section === "teams" && (
            <>
              {admin && (
                <div className="list-toolbar">
                  <span className="muted">
                    {teams.length} teams · {c.squadSize} places per squad
                  </span>
                  <button
                    className="button primary"
                    disabled={c.started}
                    onClick={() => setEditor({ kind: "team" })}
                  >
                    <Plus size={16} />
                    Add team
                  </button>
                </div>
              )}
              <div className="teams-detail">
                {teams.map((t) => {
                  const stats = teamSummary(s, t.id);
                  const squad = sold.filter((p) => p.teamId === t.id);
                  return (
                    <section className="panel squad-panel" key={t.id}>
                      <div className="panel-heading">
                        <div className="team-title">
                          <TeamBadge team={t} />
                          <div>
                            <h2>{t.name}</h2>
                            <p className="muted">
                              Owner: {t.ownerName || "To be announced"}
                            </p>
                            {t.ownerPhotoUrl && (
                              <RecordImage
                                src={t.ownerPhotoUrl}
                                alt={`${t.ownerName || t.name}, owner`}
                                className="owner-photo"
                                fallback={null}
                              />
                            )}
                            <span className="muted">
                              {stats.count}/{c.squadSize} players ·{" "}
                              {stats.elite
                                ? "Icon selected"
                                : "Icon spot open"}
                            </span>
                          </div>
                        </div>
                        {admin && (
                          <button
                            className="button small secondary"
                            disabled={busy}
                            onClick={() => setEditor({ kind: "team", item: t })}
                          >
                            Edit team
                          </button>
                        )}
                      </div>
                      <div className="squad-finances">
                        <span>
                          Remaining purse
                          <strong>
                            {formatPoints(stats.remaining)} <small>pts</small>
                          </strong>
                        </span>
                        <span>
                          Points used
                          <strong>{formatPoints(stats.spent)}</strong>
                        </span>
                        <span>
                          Max next bid
                          <strong>{formatPoints(stats.maxBid)}</strong>
                        </span>
                      </div>
                      {squad.length ? (
                        <div className="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                <th>Player</th>
                                <th>Role</th>
                                <th>Category</th>
                                <th>Selection points</th>
                              </tr>
                            </thead>
                            <tbody>
                              {squad.map((p) => (
                                <tr key={p.id}>
                                  <td>
                                    <button
                                      className="inline-player"
                                      onClick={() => setProfile(p)}
                                    >
                                      <span className="mini-avatar">
                                        {initials(p.name)}
                                      </span>
                                      {p.name}
                                    </button>
                                  </td>
                                  <td>{p.role}</td>
                                  <td>
                                    <span
                                      className={`tag ${p.tier === "elite" ? "gold" : "neutral"}`}
                                    >
                                      {tierLabel(p.tier)}
                                    </span>
                                  </td>
                                  <td>{formatPoints(p.soldPoints)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="empty-state">
                          <Users size={26} />
                          <h3>A squad in the making.</h3>
                          <p>Confirmed selections will appear here.</p>
                        </div>
                      )}
                      {admin && (
                        <div className="private-team-info">
                          <LockLabel />
                          Group invite:{" "}
                          {t.groupLink ? (
                            <a
                              href={t.groupLink}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Open invitation
                              <ExternalLink size={12} />
                            </a>
                          ) : (
                            "Not configured"
                          )}
                          {!c.started && (
                            <button
                              onClick={() => {
                                if (
                                  confirm(
                                    `Remove ${t.name}? You will also need to adjust the icon pool.`,
                                  )
                                )
                                  void run({
                                    type: "delete-team",
                                    competition: gender,
                                    teamId: t.id,
                                  });
                              }}
                              disabled={busy}
                            >
                              Remove team
                            </button>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          )}

          {section === "settings" && (
            <div className="settings-grid">
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">COMPETITION RULES</p>
                    <h2>{c.name}</h2>
                  </div>
                  <Settings2 size={21} />
                </div>
                <form
                  key={`${gender}-${c.budget}-${c.basePoints}-${c.squadSize}`}
                  onChange={() => {
                    settingsRevision.current ??= s.version;
                  }}
                  className="settings-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    await run(
                      {
                        type: "settings",
                        competition: gender,
                        budget: Number(f.get("budget")),
                        basePoints: Number(f.get("basePoints")),
                        squadSize: Number(f.get("squadSize")),
                      },
                      settingsRevision.current ?? s.version,
                    );
                    settingsRevision.current = null;
                  }}
                >
                  <label>
                    Team budget (points)
                    <input
                      name="budget"
                      type="number"
                      min="1"
                      max="100000000"
                      step="1"
                      defaultValue={c.budget}
                      disabled={c.started}
                      required
                    />
                  </label>
                  <div className="form-columns">
                    <label>
                      Base points
                      <input
                        name="basePoints"
                        type="number"
                        min="1"
                        max="1000000"
                        step="1"
                        defaultValue={c.basePoints}
                        disabled={c.started}
                        required
                      />
                    </label>
                    <label>
                      Squad size
                      <input
                        name="squadSize"
                        type="number"
                        min="1"
                        max="30"
                        step="1"
                        defaultValue={c.squadSize}
                        disabled={c.started}
                        required
                      />
                    </label>
                  </div>
                  <div className="subtle-notice">
                    <ShieldCheck size={18} />
                    {c.started
                      ? "Rules are locked because this competition has started."
                      : "Rules lock on the first draw. Icons use this purse and count within the squad."}
                  </div>
                  <button
                    className="button primary"
                    disabled={busy || c.started || !online}
                  >
                    Save rules
                    <Check size={16} />
                  </button>
                </form>
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Readiness check</h2>
                  <ClipboardList size={20} />
                </div>
                <div className="check-list">
                  <p>
                    <Check size={17} /> {teams.length} teams registered
                  </p>
                  <p>
                    <Check size={17} />{" "}
                    {players.filter((p) => p.tier === "elite").length} icon
                    players in the pool
                  </p>
                  <p>
                    <Check size={17} />{" "}
                    {players.filter((p) => p.tier === "normal").length} players
                    players in the pool
                  </p>
                  {issues.length ? (
                    issues.map((i) => (
                      <div key={i} className="notice error">
                        {i}
                      </div>
                    ))
                  ) : (
                    <div className="notice success">
                      <Check size={17} />
                      Ready to start this competition.
                    </div>
                  )}
                </div>
                <div className="backup-block">
                  <h3>Keep an off-server copy.</h3>
                  <p className="muted">
                    Download the current rules, private player records, results
                    and activity history. Store this file securely.
                  </p>
                  <button
                    className="button secondary"
                    onClick={() =>
                      download(
                        "sports-auction-auction-private-backup.json",
                        JSON.stringify(s, null, 2),
                        "application/json",
                      )
                    }
                  >
                    <ArrowDownToLine size={16} />
                    Download private data backup
                  </button>
                  <p className="fine-print">
                    Data export only. Login credentials and sessions are
                    excluded. Automated restore is not included in this version.
                  </p>
                </div>
              </section>
            </div>
          )}

          {section === "history" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>{events.length} recorded events</h2>
                <span className="muted">Times shown in IST</span>
              </div>
              {events.map((e) => (
                <div className="activity-row" key={e.id}>
                  <span className="activity-icon">
                    <Gavel size={16} />
                  </span>
                  <p>
                    {e.message}
                    <small>
                      {new Date(e.at).toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}{" "}
                      · {time(e.at)} IST · {e.actor}
                    </small>
                  </p>
                </div>
              ))}
              {!events.length && (
                <div className="empty-state">
                  <ClipboardList size={30} />
                  <h3>No actions recorded yet.</h3>
                  <p>Draw a player or update your setup to start the log.</p>
                </div>
              )}
              <div className="section-heading">
                <h2>Correct a result</h2>
                <span className="muted">
                  Corrections are recorded with a reason
                </span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th>Result</th>
                      <th>Points</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {players
                      .filter(
                        (p) => p.status === "sold" || p.status === "unsold",
                      )
                      .map((p) => (
                        <tr key={p.id}>
                          <td>{p.name}</td>
                          <td>
                            {p.teamId
                              ? teams.find((t) => t.id === p.teamId)?.name
                              : "Unsold"}
                          </td>
                          <td>{formatPoints(p.soldPoints)}</td>
                          <td>
                            <button
                              className="text-link"
                              disabled={
                                busy ||
                                !online ||
                                !!current ||
                                c.phase === "complete" ||
                                (p.tier === "elite" && c.phase === "normal")
                              }
                              onClick={() => {
                                const reason = prompt(
                                  `Reason for reversing ${p.name}’s result:`,
                                );
                                if (reason?.trim())
                                  void run({
                                    type: "undo",
                                    competition: gender,
                                    playerId: p.id,
                                    reason,
                                  });
                              }}
                            >
                              Reverse result
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <p className="fine-print">
                Finish the current player before correcting results. Icon
                results lock when players bidding starts.
              </p>
            </section>
          )}

          {section === "notifications" && (
            <>
              <div className="notice info">
                <MessageCircle size={19} />
                <span>
                  <strong>{whatsApp?.enabled ? "WhatsApp sending is available." : "WhatsApp sending is disabled."}</strong>{" "}
                  {whatsApp?.configured
                    ? `Meta template status: ${whatsApp.templateStatus || "Unknown"}.`
                    : "Connect the production Meta account to enable sending."}
                </span>
              </div>
              {!!ownerMessages?.total && (
                <div className="panel selection-batch">
                  <div>
                    <h2>Preselected owner-side players</h2>
                    <p className="fine-print">{ownerMessages.readyIds.length} of {ownerMessages.total} ready to send</p>
                  </div>
                  <button className="button primary" type="button"
                    disabled={busy || !online || !whatsApp?.enabled || !ownerMessages.readyIds.length}
                    onClick={() => void sendOwnerSelections(ownerMessages.readyIds.length)}>
                    Send all
                  </button>
                </div>
              )}
              <div className="notification-grid">
                {s.notifications
                  .filter((n) => players.some((p) => p.id === n.playerId))
                  .slice()
                  .reverse()
                  .map((n) => {
                    const p = players.find((p) => p.id === n.playerId)!;
                    const t = teams.find((t) => t.id === n.teamId);
                    return (
                      <article className="panel message-panel" key={n.id}>
                        <div className="panel-heading">
                          <h3>{p.name}</h3>
                          <span
                            className={`tag ${n.status === "cancelled" ? "neutral" : "gold"}`}
                          >
                            {n.status === "cancelled" ? n.status : n.delivery ?? n.status}
                          </span>
                        </div>
                        <div className="message-bubble">
                          Hi {p.name}, your selection for Sports Auction is
                          confirmed.
                          <br />
                          <br />
                          Team: <b>{t?.name}</b>
                          <br />
                          Winning bid: <b>{n.points}</b>
                          <br />
                          Join your team’s WhatsApp group:{" "}
                          {t?.groupLink || "[Team invitation not configured]"}
                          <br />
                          <br />- The auction organizer
                        </div>
                        <p className="fine-print">
                          {!p.phone ? "Phone number missing. " : ""}
                          {!p.consent
                            ? "Messaging permission not recorded. "
                            : ""}
                          {time(n.at)} IST
                        </p>
                        {whatsApp?.enabled && n.status === "preview" &&
                          (!n.delivery || n.delivery === "rejected") && (
                            <button className="button small secondary" type="button"
                              disabled={busy || !online || !p.phone || !p.consent || !t?.groupLink}
                              onClick={() => void sendWhatsApp(n.id, p.name)}>
                              Send WhatsApp
                            </button>
                          )}
                      </article>
                    );
                  })}
              </div>
              {!s.notifications.some((n) =>
                players.some((p) => p.id === n.playerId),
              ) && (
                <div className="empty-state">
                  <MessageCircle size={30} />
                  <h3>A message for every selection.</h3>
                  <p>Record a sale to see its notification preview here.</p>
                </div>
              )}
            </>
          )}
          <footer className="page-footer">
            <span>
              SPORTS AUCTION
              <span>the auction organizer</span>
            </span>
            {updated && <span>Updated {updated} IST</span>}
          </footer>
        </main>
      </div>

      {editor && (
        <EditorDialog
          key={`${editor.kind}-${editor.item?.id || "new"}-${gender}`}
          editor={editor}
          state={s}
          busy={busy}
          rosterLocked={c.started}
          gender={gender}
          version={s.version}
          error={notice?.error ? notice.text : null}
          close={closeEditor}
          save={async (cmd, version) => {
            if (await run(cmd, version)) closeEditor();
          }}
        />
      )}
      {profile && (
        <Modal titleId="profile-title" close={() => setProfile(null)}>
          <div className="modal-header">
            <span className="eyebrow">PLAYER PROFILE · #{profile.number}</span>
            <button
              className="icon-button"
              aria-label="Close player profile"
              autoFocus
              onClick={() => setProfile(null)}
            >
              <X size={20} />
            </button>
          </div>
          <div className="profile-content">
            <div className={`profile-avatar ${profile.tier}`}>
              <RecordImage
                src={profile.photoUrl}
                alt={profile.name}
                fallback={initials(profile.name)}
                contain
              />
            </div>
            <span className="tag gold">{tierLabel(profile.tier)}</span>
            <h2 id="profile-title">{profile.name}</h2>
            <PlayerRating player={profile} />
            <p className="muted">
              {profile.role} ·{" "}
              {profile.competition === "male" ? "Men’s" : "Women’s"} competition
            </p>
            <div className="profile-stats">
              <Metric label="MATCHES" value={profile.matches ?? "—"} />
              <Metric label="RUNS" value={profile.runs ?? "—"} />
              <Metric label="WICKETS" value={profile.wickets ?? "—"} />
              <Metric label="STRIKE RATE" value={formatDecimalStat(profile.strikeRate) ?? "—"} />
            </div>
            <dl className="profile-sheet-details">
              {PLAYER_TEXT_FIELDS.filter((f) => f.key !== "registeredAt").map((f) => (
                <div key={f.key}>
                  <dt>
                    {f.label}
                    {f.private ? " (private)" : ""}
                  </dt>
                  <dd>{profile[f.key] || "Not provided"}</dd>
                </div>
              ))}
              {PLAYER_STAT_FIELDS.map((f) => (
                <div key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>{(f.integer ? profile[f.key] : formatDecimalStat(profile[f.key])) ?? "N/A"}</dd>
                </div>
              ))}
              <div>
                <dt>WhatsApp (private)</dt>
                <dd>{profile.phone || "Not provided"}</dd>
              </div>
            </dl>
            <button
              className="button secondary"
              onClick={() => {
                setProfile(null);
                setEditor({ kind: "player", item: profile });
              }}
            >
              Edit player
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Metric({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="metric">
      <div>
        <span>{label}</span>
        {icon}
      </div>
      <strong>{value}</strong>
      {detail && <p>{detail}</p>}
    </div>
  );
}
function LockLabel() {
  return (
    <span className="private-label">
      <ShieldCheck size={13} />
      PRIVATE
    </span>
  );
}

function EditorDialog({
  editor,
  state,
  busy,
  gender,
  close,
  save,
  version,
  error,
  rosterLocked,
}: {
  editor: NonNullable<Editor>;
  state: State;
  busy: boolean;
  gender: Gender;
  version: number;
  error: string | null;
  rosterLocked: boolean;
  close: () => void;
  save: (c: Command, version: number) => Promise<void>;
}) {
  const draftVersion = useRef(version).current;
  const [originalState] = useState(state);
  const [uploads, setUploads] = useState(0);
  const uploading = (value: boolean) => setUploads((n) => n + (value ? 1 : -1));
  const player = editor.kind === "player" ? editor.item : undefined;
  const team = editor.kind === "team" ? editor.item : undefined;
  return (
    <Modal titleId="editor-title" close={close}>
      <div className="modal-header">
        <div>
          <p className="eyebrow">
            {gender === "male" ? "MEN’S" : "WOMEN’S"} COMPETITION
          </p>
          <h2 id="editor-title">
            {editor.item ? "Edit" : "Add"} {editor.kind}
          </h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close editor"
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      <form
        className="editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || uploads) return;
          const f = new FormData(e.currentTarget);
          await save(
            editor.kind === "player"
              ? {
                  type: "player",
                  competition: gender,
                  playerId: player?.id,
                  role: String(f.get("role")),
                  tier: String(f.get("tier")) as "elite" | "normal",
                  phone: String(f.get("phone")),
                  consent: f.get("consent") === "on",
                  photoUrl: String(f.get("photoUrl") ?? ""),
                  ...playerSheetValues(f, player),
                  ...assignmentValues(f, originalState),
                }
              : {
                  type: "team",
                  competition: gender,
                  teamId: team?.id,
                  name: String(f.get("name")),
                  shortName: String(f.get("shortName")),
                  color: String(f.get("color")),
                  groupLink: String(f.get("groupLink")),
                  ownerName: String(f.get("ownerName") ?? ""),
                  logoUrl: String(f.get("logoUrl") ?? ""),
                  ownerPhotoUrl: String(f.get("ownerPhotoUrl") ?? ""),
                  ...assignmentValues(f, originalState),
                },
            draftVersion,
          );
        }}
      >
        {error && (
          <div className="notice error" role="alert">
            {error}
          </div>
        )}
        {editor.kind === "team" && (
          <label>
            Team name
            <input
              name="name"
              autoFocus
              required
              maxLength={80}
              defaultValue={editor.item?.name}
            />
          </label>
        )}
        {editor.item && <AssignmentFields state={originalState} player={player} team={team} disabled={busy || uploads > 0} />}
        {!editor.item && <p className="muted">Save this {editor.kind} first to manage team assignments and winning points.</p>}
        {editor.kind === "player" ? (
          <>
            <RadioChoices
              name="tier"
              label="Auction category"
              options={[{ value: "normal", label: "Players" }, { value: "elite", label: "Icons" }]}
              value={player?.tier || "normal"}
              disabled={rosterLocked}
              required
            />
            <PlayerSheetFields player={player} gender={gender}>
              <label>
                WhatsApp number <span className="muted">(private, optional)</span>
                <input
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit mobile number"
                  defaultValue={player?.phone}
                />
              </label>
              <ImageField
                name="photoUrl"
                label="Player photo"
                initial={player?.photoUrl}
                disabled={busy}
                uploading={uploading}
              />
            </PlayerSheetFields>
            <label className="checkbox-label">
              <input
                type="checkbox"
                name="consent"
                defaultChecked={player?.consent}
              />
              Permission to send selection updates has been recorded.
            </label>
          </>
        ) : (
          <>
            <label>
              Owner name
              <input
                name="ownerName"
                maxLength={300}
                defaultValue={team?.ownerName}
              />
            </label>
            <ImageField
              name="logoUrl"
              label="Team logo"
              initial={team?.logoUrl}
              disabled={busy}
              uploading={uploading}
            />
            <ImageField
              name="ownerPhotoUrl"
              label="Owner photo"
              initial={team?.ownerPhotoUrl}
              disabled={busy}
              uploading={uploading}
            />
            <div className="form-columns">
              <label>
                Team initials
                <input
                  name="shortName"
                  required
                  maxLength={3}
                  defaultValue={team?.shortName}
                />
              </label>
              <label>
                Team color
                <input
                  name="color"
                  type="color"
                  defaultValue={team?.color || "#29745a"}
                />
              </label>
            </div>
            <label>
              Team invite link{" "}
              <span className="muted">(private, optional)</span>
              <input
                name="groupLink"
                type="url"
                maxLength={2048}
                placeholder="https://chat.whatsapp.com/…"
                defaultValue={team?.groupLink}
              />
            </label>
          </>
        )}
        <div className="button-row">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy || uploads > 0}>
            {uploads ? "Uploading…" : busy ? "Saving…" : "Save changes"}
            <Check size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Modal({
  children,
  titleId,
  close,
}: {
  children: React.ReactNode;
  titleId: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}

function PlayerCard({
  player: p,
  compact = false,
  teams,
  onProfile,
}: {
  player: Player;
  compact?: boolean;
  teams: Team[];
  onProfile: (p: Player) => void;
}) {
  const team = teams.find((t) => t.id === p.teamId);
  return (
    <article
      className={`player-card ${compact ? "compact" : ""}`}
    >
      <div className={`player-art ${p.tier}`}>
        <span className="player-number">
          {String(p.number).padStart(2, "0")}
        </span>
        <span className={`tag ${p.tier === "elite" ? "gold" : "light"}`}>
          {p.tier === "elite" && <Trophy size={11} />} {tierLabel(p.tier)}
        </span>
        <span className="player-monogram">
          <RecordImage
            src={p.photoUrl}
            alt={p.name}
            fallback={initials(p.name)}
          />
        </span>
        <span className="art-role">{p.role}</span>
      </div>
      <div className="player-info">
        <div>
          <h3>
            <button type="button" className="player-card-action" onClick={() => onProfile(p)}>
              {p.name}
            </button>
          </h3>
          <span className="muted">{p.role}</span>
          <PlayerRating player={p} />
        </div>
        <span className={`status-dot ${p.status}`} />
      </div>
      <div className="player-stats">
        <span>
          <b>{p.matches ?? "—"}</b>Matches
        </span>
        <span>
          <b>{p.runs ?? "—"}</b>Runs
        </span>
        <span>
          <b>{p.wickets ?? "—"}</b>Wickets
        </span>
      </div>
      <div className="player-card-foot">
        <span className={`status-text ${p.status}`}>
          {team
            ? team.name
            : p.status === "pending"
              ? "Yet to auction"
              : p.status === "current"
                ? "At the desk"
                : "Unsold"}
        </span>
        <span>
          {p.status === "sold" ? (
            `${formatPoints(p.soldPoints)} pts`
          ) : (
            <ArrowRight size={16} />
          )}
        </span>
      </div>
    </article>
  );
}
function TeamBadge({ team, small = false }: { team: Team; small?: boolean }) {
  return (
    <span
      className={`team-badge ${small ? "small" : ""}`}
      style={{ "--team-color": team.color } as React.CSSProperties}
    >
      <RecordImage
        src={team.logoUrl}
        alt={`${team.name} logo`}
        contain
        fallback={
          <>
            <ShieldCheck size={small ? 16 : 24} />
            <b>{team.shortName}</b>
          </>
        }
      />
    </span>
  );
}

function ScopedLink(props: React.ComponentProps<typeof Link>) {
  const params = useSearchParams();
  const href =
    typeof props.href === "string"
      ? `${props.href}${props.href.includes("?") ? "&" : "?"}competition=${params.get("competition") === "female" ? "female" : "male"}`
      : props.href;
  return <Link {...props} href={href} />;
}
