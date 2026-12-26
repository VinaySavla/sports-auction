"use client";
import { fetchWithTimeout } from "@/lib/client-http";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="login-page">
      <div className="login-brand">
        <Link href="/" className="brand">
          <span>
            SPORTS AUCTION<small>ORGANIZER PORTAL</small>
          </span>
        </Link>
        <div>
          <p className="eyebrow">the auction organizer</p>
          <h1>
            The next
            <br />
            chapter starts
            <br />
            <em>at the auction.</em>
          </h1>
          <p>
            Two competitions. One community.
            <br />
            Every player has a place to shine.
          </p>
        </div>
        <span className="login-season">
          AUCTION DESK <span></span>
        </span>
      </div>
      <div className="login-panel">
        <div className="login-form">
          <span className="icon-tile">
            <LockKeyhole size={22} />
          </span>
          <p className="eyebrow">ORGANIZER ACCESS</p>
          <h2>Welcome to the desk.</h2>
          <p className="muted">
            Sign in to manage teams, players and auction results.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              const password = new FormData(e.currentTarget).get("password");
              try {
                const r = await fetchWithTimeout("/api/session", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ password }),
                });
                const data = await r.json();
                if (!r.ok) throw new Error(data.error);
                router.replace("/admin");
                router.refresh();
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
              }
            }}
          >
            <label>
              Admin password
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={256}
                placeholder="Enter your password"
              />
            </label>
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight size={17} />
            </button>
          </form>
          <Link href="/" className="text-link">
            ← Back to the public auction
          </Link>
          <p className="login-note">
            Access is reserved for auction organizers. Contact your tournament
            administrator if you need access.
          </p>
        </div>
      </div>
    </main>
  );
}
