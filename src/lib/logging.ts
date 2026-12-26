type LogFields = {
  requestId?: string;
  route?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  errorType?: string;
  digest?: string;
  role?: string;
  metric?: string;
  value?: number;
};
export function logEvent(event: string, fields: LogFields = {}) {
  // Explicit fields only: bodies, headers, URLs, raw errors and credentials never enter logs.
  const {
    requestId,
    route,
    method,
    status,
    durationMs,
    errorType,
    digest,
    role,
    metric,
    value,
  } = fields;
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      event,
      requestId,
      route,
      method,
      status,
      durationMs,
      errorType,
      digest,
      role,
      metric,
      value,
    }),
  );
}
