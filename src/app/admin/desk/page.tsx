import LegacyAuctionScreen from "@/components/legacy-auction-screen";
import { adminPageState } from "@/lib/admin-page";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { robots: { index: false, follow: false } };
export default async function AuctionPage() {
  return <LegacyAuctionScreen initial={await adminPageState()} admin />;
}
