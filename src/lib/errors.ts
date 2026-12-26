export class HttpError extends Error {
  status: number;
  retryAfter?: number;
  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}
export function errorResponse(error: unknown, requestId: string) {
  const known = error instanceof HttpError;
  const status = known ? error.status : 500;
  return Response.json(
    {
      error: known
        ? error.message
        : "Something went wrong. Please retry or contact the organizer.",
      requestId,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        "X-Request-ID": requestId,
        ...(known && error.retryAfter
          ? { "Retry-After": String(error.retryAfter) }
          : {}),
      },
    },
  );
}
