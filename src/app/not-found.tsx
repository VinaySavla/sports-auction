import Link from "next/link";
export default function NotFound() {
  return (
    <main className="recovery-page">
      <p>404</p>
      <h1>Page not found</h1>
      <p>The link may have changed.</p>
      <Link href="/">Return to the auction website</Link>
    </main>
  );
}
