import { after } from "next/server";
import { apiRoute } from "@/lib/api";
import { HttpError } from "@/lib/errors";
import { readObject } from "@/lib/http";
import { ownerSelectionMessages } from "@/lib/owner-selection-messages";
import { readPostgresState } from "@/lib/postgres";
import { deliverPendingSelections, deliverSelection, whatsappStatus } from "@/lib/whatsapp";

export const GET = apiRoute("/api/whatsapp", "admin", async () =>
  Response.json(await whatsappStatus()),
);

export const POST = apiRoute("/api/whatsapp", "admin", async (request) => {
  const { notificationId, competition, action } = await readObject(request, 1024);
  if (action === "send-owner-selections") {
    if (competition !== "male" && competition !== "female")
      throw new HttpError(400, "Select a valid competition.");
    if (!(await whatsappStatus()).enabled)
      throw new HttpError(503, "WhatsApp sending is disabled or the template is unavailable.");

    const { readyIds } = ownerSelectionMessages(await readPostgresState(), competition);
    if (!readyIds.length) throw new HttpError(409, "No owner-side confirmations are ready to send.");

    after(() => deliverPendingSelections(readyIds));
    return Response.json({ queued: readyIds.length }, { status: 202 });
  }
  if (typeof notificationId !== "string" || !/^[a-f0-9-]{36}$/.test(notificationId))
    throw new HttpError(400, "Select a valid auction notification.");
  if (!(await whatsappStatus()).enabled)
    throw new HttpError(503, "WhatsApp sending is disabled or the template is unavailable.");

  return Response.json(await deliverSelection(notificationId, true));
});
