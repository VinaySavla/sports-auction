import { notFound } from "next/navigation";
import { publicState } from "@/lib/auction";
import { readState } from "@/lib/runtime-store";
import LegacyPublic from "@/components/legacy-public";
import type { Metadata } from "next";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}): Promise<Metadata> {
  const { slug = [] } = await params;
  const path = "/" + slug.join("/");
  return {
    alternates: { canonical: path },
    robots:
      process.env.SITE_ENV !== "production"
        ? { index: false, follow: false }
        : { index: true, follow: true },
  };
}
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function Page({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug = [] } = await params;
  const path = "/" + slug.join("/");
  const allowed = [
    "/",
    "/players",
    "/sold-players",
    "/unsold-players",
    "/yet-to-auction",
    "/announcements",
    "/teams",
  ];
  if (!allowed.includes(path) && !(slug.length === 2 && slug[0] === "players"))
    notFound();
  return <LegacyPublic initial={publicState(await readState())} path={path} />;
}
