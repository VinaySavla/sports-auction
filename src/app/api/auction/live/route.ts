import { apiRoute } from "@/lib/api";
import { subscribeAuction } from "@/lib/live-auction";
import { readState } from "@/lib/runtime-store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const HEAD = apiRoute("/api/auction/live", "public", () =>
  new Response(null, { status: 204 }),
);

export const GET = apiRoute("/api/auction/live", "public", async (request) => {
  const version = (await readState()).version;
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (message: string) => {
        if (!closed) {
          try { controller.enqueue(encoder.encode(message)); } catch { cleanup(); }
        }
      };
      const unsubscribe = subscribeAuction((version) => {
        if ((controller.desiredSize ?? 0) < 0) { cleanup(); return; }
        send(`data: ${JSON.stringify({ version })}\n\n`);
      });
      const heartbeat = setInterval(() => send(": heartbeat\n\n"), 15000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        request.signal.removeEventListener("abort", cleanup);
        try { controller.close(); } catch { /* The reader may already have cancelled. */ }
      };
      request.signal.addEventListener("abort", cleanup, { once: true });
      if (request.signal.aborted) cleanup();
      else send(`retry: 1000\ndata: ${JSON.stringify({ version })}\n\n`);
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  } });
});
