try {
  const origin = process.env.HEALTH_ORIGIN || "http://127.0.0.1:3000";
  const response = await fetch(new URL("/api/health", origin), {
    signal: AbortSignal.timeout(10000),
  });
  const body = await response.json();
  if (!response.ok || body.status !== "ok") throw new Error("readiness");
  console.log(
    JSON.stringify({ event: "health_ok", at: new Date().toISOString() }),
  );
} catch {
  console.error(
    JSON.stringify({ event: "health_failed", at: new Date().toISOString() }),
  );
  process.exitCode = 1;
}
