import { notFound } from "next/navigation";
import AuctionApp from "@/components/auction-app";
import { adminPageState } from "@/lib/admin-page";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { robots: { index: false, follow: false } };
export default async function AdminPage({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug = [] } = await params;
  const section = slug.join("/");
  if (
    !["", "players", "teams", "settings", "history", "notifications"].includes(
      section,
    )
  )
    notFound();
  return (
    <AuctionApp
      initial={await adminPageState()}
      admin
      path={section ? `/admin/${section}` : "/admin"}
    />
  );
}
