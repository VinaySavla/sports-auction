import LegacyAuctionScreen from "@/components/legacy-auction-screen";
import { readState } from "@/lib/runtime-store";
import { publicState } from "@/lib/auction";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = {
  robots: { index: false, follow: false },
  alternates: { canonical: "/projector" },
};
export default async function Projector() {
  return (
    <LegacyAuctionScreen initial={publicState(await readState())} admin={false} />
  );
}
