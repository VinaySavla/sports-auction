// Registration and historical statistics headers from the reference workbook.
// Duplicate/helper spreadsheet columns are represented by their underlying fields.
import { HttpError } from "./errors.ts";
export const PLAYER_ROLES = [
  { value: "Batter", label: "Batsman" },
  { value: "Bowler", label: "Bowler" },
  { value: "All-rounder", label: "All-rounder" },
  { value: "Wicketkeeper", label: "Wicket-keeper" },
] as const;
export const HANDEDNESS = ["Left handed", "Right handed"] as const;
export const PAYMENT_STATUSES = ["verified", "pending", "needs attention"] as const;
export const tierLabel = (tier: string) => tier === "elite" ? "Icons" : "Players";
const decimalStatFormat = new Intl.NumberFormat("en", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});
export const formatDecimalStat = (value: number | null | undefined) =>
  value == null ? undefined : decimalStatFormat.format(value);
export function playerRatingLabel(player: { competition: string; rating?: number }) {
  const { competition, rating } = player;
  return competition === "female" && rating !== undefined && Number.isInteger(rating) && rating >= 1 && rating <= 5
    ? `${rating} out of 5 stars`
    : null;
}
export function normalizeWhatsAppNumber(value?: string): string | null {
  const phone = value?.trim().replace(/[\s()-]/g, "");
  if (!phone) return null;
  if (/^[6-9]\d{9}$/.test(phone)) return `91${phone}`;
  if (/^91[6-9]\d{9}$/.test(phone)) return phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone.slice(1) : null;
}
export const REGISTRATION_TERMS =
  "I hereby agree that i have read all the terms & conditions";

// Older records may only have a display name. Populate the editor without
// dropping any part of that name; never include the private relative's name.
export function registrationNames(player?: {
  name: string;
  firstName?: string;
  surname?: string;
}) {
  if (player?.firstName || player?.surname)
    return { firstName: player.firstName || "", surname: player.surname || "" };
  const [firstName = "", ...surname] = (player?.name || "").trim().split(/\s+/);
  return { firstName, surname: surname.join(" ") };
}
export const PLAYER_TEXT_FIELDS = [
  { key: "firstName", label: "First name", type: "text", private: false },
  {
    key: "fatherOrHusbandName",
    label: "Father / husband's name",
    type: "text",
    private: true,
  },
  { key: "surname", label: "Surname", type: "text", private: false },
  { key: "dateOfBirth", label: "Date of birth", type: "date", private: true },
  { key: "residentArea", label: "Resident area", type: "text", private: false },
  {
    key: "category",
    label: "Registration category",
    type: "text",
    private: false,
  },
  { key: "batsmanType", label: "Batsman type", type: "text", private: false },
  { key: "bowlerType", label: "Bowler type", type: "text", private: false },
  { key: "email", label: "Email address", type: "email", private: true },
  {
    key: "registeredAt",
    label: "Registration timestamp",
    type: "text",
    private: true,
  },
  {
    key: "transactionId",
    label: "Transaction ID",
    type: "text",
    private: true,
  },
  {
    key: "paymentScreenshotUrl",
    label: "Payment screenshot link",
    type: "url",
    private: true,
  },
  {
    key: "paymentStatus",
    label: "Payment verification status",
    type: "text",
    private: true,
  },
  {
    key: "termsResponse",
    label: "Terms and conditions response",
    type: "text",
    private: true,
  },
] as const;

export const PLAYER_STAT_FIELDS = [
  { key: "matches", label: "Batting_Matched", integer: true },
  { key: "runs", label: "Batting_Runs", integer: true },
  { key: "average", label: "Batting_Average", integer: false },
  { key: "strikeRate", label: "Batting_StrikeRate", integer: false },
  { key: "bowlingMatches", label: "Bowling_Matches", integer: true },
  { key: "wickets", label: "Bowling_Wickets", integer: true },
  { key: "bowlingAverage", label: "Bowling_Average", integer: false },
  { key: "economy", label: "Bowling_Economy", integer: false },
] as const;

export type PlayerDetails = Partial<
  Record<(typeof PLAYER_TEXT_FIELDS)[number]["key"], string>
> &
  Partial<Record<(typeof PLAYER_STAT_FIELDS)[number]["key"], number | null>> & {
    photoUrl?: string;
  };

export function imageUrl(value: string): string {
  const url = value.trim();
  if (!url || /^\/media\/[a-f0-9-]+\.(jpg|png|webp)$/.test(url)) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new HttpError(400, "Use an HTTPS image link or upload an image.");
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    url.length > 2048
  )
    throw new HttpError(400, "Use an HTTPS image link or upload an image.");
  if (parsed.hostname === "drive.google.com") {
    const id =
      parsed.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1] ||
      parsed.searchParams.get("id");
    if (id && /^[\w-]+$/.test(id))
      return `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;
  }
  return parsed.href;
}
