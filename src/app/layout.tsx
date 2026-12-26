import type { Metadata } from "next";
import { connection } from "next/server";
import "./fonts.css";
import "./globals.css";
import "./legacy-shell.css";
import "./legacy-pages.css";
import "./legacy-auction-original.css";
import "./legacy-auction-fit.css";
import "./record-editing.css";
import "./responsive.css";
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(process.env.APP_ORIGIN || "http://localhost:3000"),
    title: "Sports Auction Auction",
    description:
      "Sports Auction. Follow the player auction, meet the teams and explore the squads.",
    robots:
      process.env.SITE_ENV === "production"
        ? { index: true, follow: true }
        : { index: false, follow: false },
  };
}
export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
