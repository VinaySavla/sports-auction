import { cookies } from "next/headers";
import { COOKIE, sameOrigin, validAppSession } from "./auth.ts";
import { errorResponse, HttpError } from "./errors.ts";
import { logEvent } from "./logging.ts";

type Context = { requestId: string; role: "admin" | "public" };
export function apiRoute(
  route: string,
  access: "admin" | "public",
  handler: (request: Request, context: Context) => Promise<Response> | Response,
) {
  return async function (request: Request) {
    const requestId = crypto.randomUUID();
    const start = performance.now();
    let response: Response;
    try {
      if (
        !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
        !sameOrigin(request)
      )
        throw new HttpError(403, "Origin rejected.");
      if (
        access === "admin" &&
        !(await validAppSession((await cookies()).get(COOKIE)?.value))
      )
        throw new HttpError(401, "Sign in to continue.");
      response = await handler(request, { requestId, role: access });
    } catch (error) {
      if (!(error instanceof HttpError))
        logEvent("api_error", {
          requestId,
          route,
          errorType: error instanceof Error ? error.name : "Unknown",
        });
      response = errorResponse(error, requestId);
    }
    response.headers.set("X-Request-ID", requestId);
    response.headers.set("X-Server-Time", String(Date.now()));
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    if (process.env.NODE_ENV === "production")
      response.headers.set("Strict-Transport-Security", "max-age=31536000");
    if (!response.headers.has("Cache-Control"))
      response.headers.set("Cache-Control", "no-store");
    logEvent("api_request", {
      requestId,
      route,
      method: request.method,
      status: response.status,
      durationMs: Math.round(performance.now() - start),
      role: access,
    });
    return response;
  };
}
