import { after } from "next/server";
import { apiRoute } from "@/lib/api";
import { mutate, readState, publicSnapshot } from "@/lib/runtime-store";
import { readObject } from "@/lib/http";
import { HttpError } from "@/lib/errors";
import type { Command } from "@/lib/types";
import type { State } from "@/lib/types";
import { deliverNewSelections } from "@/lib/whatsapp";
export const dynamic = "force-dynamic";
let publicPayload: { state: State; json: string } | undefined;
const read = (access: "public" | "admin") =>
  apiRoute("/api/auction", access, async (request) => {
    const state = await (access === "admin" ? readState() : publicSnapshot());
    const etag = `W/"sports-auction-3-${access}-${state.version}"`;
    if (request.headers.get("if-none-match") === etag)
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "no-store" },
      });
    if (access === "admin")
      return Response.json(state, {
        headers: { ETag: etag, "Cache-Control": "no-store" },
      });
    if (publicPayload?.state !== state) {
      const json = JSON.stringify(state);
      publicPayload = { state, json };
    }
    return new Response(publicPayload.json, {
      headers: {
        ETag: etag,
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
        Vary: "Accept-Encoding",
      },
    });
  });
const publicRead = read("public"),
  privateRead = read("admin");
export function GET(request: Request) {
  return new URL(request.url).searchParams.get("admin") === "1"
    ? privateRead(request)
    : publicRead(request);
}
export const POST = apiRoute("/api/auction", "admin", async (request) => {
  const { command, version } = await readObject(request, 16384);
  if (
    !command ||
    typeof command !== "object" ||
    Array.isArray(command) ||
    !Number.isSafeInteger(version)
  )
    throw new HttpError(400, "Supply an auction command and integer version.");
  let notificationIds: string[] = [];
  const state = await mutate(command as Command, version as number, "Admin", ids => { notificationIds = ids; });
  if (notificationIds.length) after(() => deliverNewSelections(notificationIds));
  return Response.json(state);
});
