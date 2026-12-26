import { HttpError } from "./errors.ts";
export async function readObject(
  request: Request,
  limit: number,
): Promise<Record<string, unknown>> {
  if (
    !(request.headers.get("content-type") || "")
      .toLowerCase()
      .startsWith("application/json")
  )
    throw new HttpError(415, "Use an application/json request.");
  let value: unknown;
  try {
    value = JSON.parse(await readBody(request, limit));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "Invalid JSON request.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HttpError(400, "Request must be a JSON object.");
  return value as Record<string, unknown>;
}
export async function readBody(
  request: Request,
  limit: number,
): Promise<string> {
  return (await readBytes(request, limit)).toString("utf8");
}
export async function readBytes(
  request: Request,
  limit: number,
): Promise<Buffer> {
  const length = Number(request.headers.get("content-length"));
  if (length > limit) throw new HttpError(413, "Request too large.");
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new HttpError(413, "Request too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}
