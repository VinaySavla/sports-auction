"use client";
import Link from "next/link";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="recovery-page">
      <h1>We couldn’t load the auction.</h1>
      <p>Your saved results are retained. Please retry in a moment.</p>
      <button onClick={reset}>Try again</button>
      <Link href="/">Return to the website</Link>
    </main>
  );
}
