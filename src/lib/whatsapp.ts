import { HttpError } from "./errors.ts";
import { normalizeWhatsAppNumber } from "./player-fields.ts";
import { updatePostgresAuction } from "./postgres.ts";
import { isTeamInviteUrl } from "./team-invite.ts";
import type { State } from "./types.ts";

const templateName = "auction_selection_confirmed";
const language = "en";

function settings() {
  const { DATABASE_URL, WHATSAPP_ACCESS_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phone,
    WHATSAPP_BUSINESS_ACCOUNT_ID: account, WHATSAPP_GRAPH_VERSION: version } = process.env;
  if (!DATABASE_URL || !token || !phone || !account || !version ||
      !/^\d+$/.test(phone) || !/^\d+$/.test(account) || !/^v\d+\.\d+$/.test(version)) return null;
  return { token, phone, account, base: `https://graph.facebook.com/${version}` };
}

export async function whatsappStatus() {
  const config = settings();
  if (!config) return { configured: false, templateStatus: null, enabled: false };
  const url = new URL(`${config.base}/${config.account}/message_templates`);
  url.searchParams.set("name", templateName);
  url.searchParams.set("fields", "name,language,status");
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) throw new Error("Could not check Meta template.");
    const result = await response.json() as { data?: { name: string; language: string; status: string }[] };
    const templateStatus = result.data?.find(item => item.name === templateName && item.language === language)?.status ?? "NOT_FOUND";
    return { configured: true, templateStatus, enabled: process.env.WHATSAPP_SEND_ENABLED === "true" && templateStatus === "APPROVED" };
  } catch {
    return { configured: true, templateStatus: "UNAVAILABLE", enabled: false };
  }
}

export function selectionMessage(state: State, id: string) {
  const entry = state.notifications.find(item => item.id === id);
  if (state.sampleData || !entry || entry.status !== "preview")
    throw new HttpError(409, "This selection is unavailable for WhatsApp sending.");
  const player = state.players.find(item => item.id === entry.playerId);
  const team = state.teams.find(item => item.id === entry.teamId);
  if (player?.status !== "sold" || player.teamId !== team?.id || player.soldPoints !== entry.points)
    throw new HttpError(409, "This notification no longer matches the recorded sale.");
  if (!player.consent) throw new HttpError(400, "WhatsApp permission is not recorded for this player.");
  const recipient = normalizeWhatsAppNumber(player.phone);
  if (!recipient) throw new HttpError(400, "Set a valid WhatsApp number for this player.");
  if (!isTeamInviteUrl(team?.groupLink))
    throw new HttpError(400, "Set a valid team invite link.");
  return { entry, recipient, fields: [player.name, team.name, String(entry.points), team.groupLink] };
}

export async function sendSelectionMessage(recipient: string, fields: string[]) {
  const config = settings();
  if (!config) throw new HttpError(503, "WhatsApp Cloud API is not configured.");
  try {
    const response = await fetch(`${config.base}/${config.phone}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipient,
        type: "template",
        template: {
          name: templateName, language: { code: language },
          components: [{ type: "body", parameters: fields.map(text => ({ type: "text", text })) }],
        },
      }),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (response.status >= 400 && response.status < 500)
      return { delivery: "rejected" as const };
    if (response.ok) {
      const data = await response.json() as { messages?: { id?: string }[] };
      const messageId = data.messages?.[0]?.id;
      if (messageId) return { delivery: "accepted" as const, messageId };
    }
  } catch {
    // A timeout can occur after Meta accepted the message. Never retry automatically.
  }
  return { delivery: "unknown" as const };
}

export async function deliverSelection(notificationId: string, allowRetry: boolean) {
  // A committed claim keeps a retry from duplicating a send after a crash.
  await updatePostgresAuction(state => {
    const { entry } = selectionMessage(state, notificationId);
    if (entry.delivery && !(allowRetry && entry.delivery === "rejected"))
      throw new HttpError(409, "This notification was already submitted or needs delivery reconciliation.");
    entry.delivery = "sending";
  });
  return updatePostgresAuction(async state => {
    let message: ReturnType<typeof selectionMessage>;
    try {
      message = selectionMessage(state, notificationId);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      // Details may have changed since the claim. No request went to Meta.
      const entry = state.notifications.find(item => item.id === notificationId);
      if (entry?.delivery === "sending") delete entry.delivery;
      return;
    }
    const { entry, recipient, fields } = message;
    Object.assign(entry, await sendSelectionMessage(recipient, fields));
  });
}

export async function deliverNewSelections(ids: string[]) {
  if (!(await whatsappStatus()).enabled) return;
  await deliverPendingSelections(ids);
}

export async function deliverPendingSelections(ids: string[]) {
  for (const id of ids) {
    try {
      await deliverSelection(id, false);
    } catch (error) {
      // Missing details or superseded allocations remain available in Notifications.
      if (!(error instanceof HttpError)) console.error("Could not process a selection notification.");
    }
  }
}
