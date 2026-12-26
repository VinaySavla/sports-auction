import Link from "next/link";
import { TournamentHeader } from "./tournament-brand";
export function PolicyPage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="legacy-public">
      <TournamentHeader />
      <main className="policy-page">
        <Link href="/">← Back to the auction website</Link>
        <h1>{title}</h1>
        {children}
      </main>
      <footer className="legacy-footer">
        <Link href="/privacy">Privacy Policy</Link>
        <Link href="/terms">Terms of Use</Link>
      </footer>
    </div>
  );
}
