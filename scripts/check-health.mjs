let reason = "invalid_origin";
let httpStatus;
try {
  const origin = process.env.HEALTH_ORIGIN || "http://127.0.0.1:3000";
  const url = new URL("/api/health", origin);
  reason = "request_failed";
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
  });
  httpStatus = response.status;
  reason = "http_error";
  if (!response.ok) throw new Error("Health endpoint returned an error status");
  reason = "invalid_response";
  const body = await response.json();
  if (!body || typeof body.status !== "string")
    throw new Error("Health response has no status");
  reason = "not_ready";
  if (body.status !== "ok") throw new Error("Application is not ready");
  console.log(
    JSON.stringify({ event: "health_ok", at: new Date().toISOString() }),
  );
} catch (error) {
  if (error?.name === "TimeoutError") reason = "timeout";
  console.error(
    JSON.stringify({
      event: "health_failed",
      reason,
      httpStatus,
      at: new Date().toISOString(),
    }),
  );
  process.exitCode = 1;
}
