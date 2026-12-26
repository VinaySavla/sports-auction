import type { MetadataRoute } from "next";
import { readState } from "@/lib/runtime-store";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (process.env.SITE_ENV !== "production") return [];
  const origin = process.env.APP_ORIGIN!;
  return [
    "/",
    "/teams",
    "/sold-players",
    "/unsold-players",
    "/yet-to-auction",
    "/announcements",
    "/privacy",
    "/terms",
    ...(await readState()).players.map((p) => `/players/${p.id}`),
  ].map((path) => ({ url: `${origin}${path}` }));
}
