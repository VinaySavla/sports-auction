import { statfsSync } from "node:fs";
import { apiRoute } from "@/lib/api";
import { readState } from "@/lib/runtime-store";
import { dataDirectory } from "@/lib/config";
export const dynamic = "force-dynamic";
export const GET = apiRoute("/api/health", "public", async () => {
  try {
    await readState();
    const disk = statfsSync(dataDirectory());
    const enoughDisk = disk.bavail * disk.bsize >= 128 * 1024 * 1024;
    return Response.json(
      { status: enoughDisk ? "ok" : "unavailable" },
      { status: enoughDisk ? 200 : 503 },
    );
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
});
