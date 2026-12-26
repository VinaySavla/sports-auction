import type { Instrumentation } from "next";
import { logEvent } from "./lib/logging";
export const onRequestError: Instrumentation.onRequestError = (
  error,
  _request,
  context,
) => {
  const digest =
    error && typeof error === "object" && "digest" in error
      ? error.digest
      : undefined;
  logEvent("server_error", {
    requestId: crypto.randomUUID(),
    route: context.routePath,
    errorType: error instanceof Error ? error.name : "Unknown",
    digest:
      typeof digest === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(digest)
        ? digest
        : undefined,
  });
};
