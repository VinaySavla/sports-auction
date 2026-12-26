import { redirect } from "next/navigation";
export default async function LegacyAuctionRedirect({
  searchParams,
}: {
  searchParams: Promise<{ competition?: string }>;
}) {
  const query = await searchParams;
  redirect(
    `/admin/desk?competition=${query.competition === "female" ? "female" : "male"}`,
  );
}
