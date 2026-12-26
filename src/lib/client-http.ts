import type { State } from "./types";
let serverOffset = 0;
export const auctionTime = () => Date.now() + serverOffset;
export class SessionExpiredError extends Error {}
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  milliseconds = 15000,
) {
  const timeout = AbortSignal.timeout(milliseconds);
  const sent = Date.now();
  try {
    const response = await fetch(input, {
      ...init,
      signal: init.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
    });
    const serverTime = Number(response.headers.get("X-Server-Time"));
    if (serverTime > 0 && Number.isFinite(serverTime))
      serverOffset = serverTime - (sent + Date.now()) / 2;
    return response;
  } catch (error) {
    if (timeout.aborted)
      throw new Error(
        "Request timed out. Check the saved auction state before retrying a change.",
      );
    throw error;
  }
}
export async function fetchAuction(
  admin: boolean,
  version: number,
): Promise<State | null> {
  const r = await fetchWithTimeout(`/api/auction${admin ? "?admin=1" : ""}`, {
    cache: "no-store",
    headers: {
      "If-None-Match": `W/"sports-auction-3-${admin ? "admin" : "public"}-${version}"`,
    },
  });
  if (r.status === 401) {
    throw new SessionExpiredError("Sign in to continue.");
  }
  if (r.status === 304) return null;
  if (!r.ok) throw new Error("Could not refresh auction results.");
  return (await r.json()) as State;
}
