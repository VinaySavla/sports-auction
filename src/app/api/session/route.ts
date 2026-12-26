import { cookies } from "next/headers";
import {
  authenticate,
  COOKIE,
  revokeAppSession,
  clientSource,
  SESSION_SECONDS,
} from "@/lib/auth";
import { readObject } from "@/lib/http";
import { apiRoute } from "@/lib/api";
import { HttpError } from "@/lib/errors";

export const POST = apiRoute("/api/session", "public", async (request) => {
  const { password } = await readObject(request, 1024);
  if (typeof password !== "string" || !password || password.length > 256)
    throw new HttpError(400, "Enter your admin password.");
  const token = await authenticate(password, clientSource(request));
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
});
export const DELETE = apiRoute("/api/session", "public", async () => {
  const jar = await cookies();
  await revokeAppSession(jar.get(COOKIE)?.value);
  jar.set(COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return Response.json({ ok: true });
});
