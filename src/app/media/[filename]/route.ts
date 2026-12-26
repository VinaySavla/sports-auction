import path from "node:path";
import { readFile } from "node:fs/promises";
import { mediaDirectory, mediaName } from "@/lib/media";
import { postgres } from "@/lib/postgres";
export const runtime = "nodejs";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  if (!mediaName.test(filename)) return new Response(null, { status: 404 });
  try {
    const shared = process.env.DATABASE_URL
      ? (await postgres().query<{ bytes: Buffer }>("SELECT bytes FROM auction_media WHERE name=$1", [filename])).rows[0]?.bytes
      : undefined;
    const bytes = shared ?? await readFile(path.join(mediaDirectory(), filename));
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": filename.endsWith(".png")
          ? "image/png"
          : filename.endsWith(".webp")
            ? "image/webp"
            : "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
