import { apiRoute } from "@/lib/api";
import { HttpError } from "@/lib/errors";
import { readBytes } from "@/lib/http";
import { MEDIA_LIMIT, saveImage } from "@/lib/media";
export const runtime = "nodejs";

export const POST = apiRoute("/api/media", "admin", async (request) => {
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;"))
    throw new HttpError(415, "Use an image upload form.");
  const bytes = await readBytes(request, MEDIA_LIMIT + 16384);
  const bounded = new Request(request.url, {
    method: "POST",
    headers: { "Content-Type": request.headers.get("content-type") || "" },
    body: new Uint8Array(bytes),
  });
  let form: FormData;
  try {
    form = await bounded.formData();
  } catch {
    throw new HttpError(400, "Invalid image upload form.");
  }
  const file = form.get("file");
  if (!(file instanceof File))
    throw new HttpError(400, "Choose an image to upload.");
  return Response.json(
    { url: await saveImage(file) },
    { headers: { "Cache-Control": "no-store" } },
  );
});
