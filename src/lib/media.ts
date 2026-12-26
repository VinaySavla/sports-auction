import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { HttpError } from "./errors.ts";
import { postgres } from "./postgres.ts";
import sharp from "sharp";

export const MEDIA_LIMIT = 5 * 1024 * 1024;
export const mediaDirectory = () =>
  path.join(
    process.env.DATA_DIR || path.join(process.cwd(), ".data"),
    "uploads",
  );
export const mediaName =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(png|jpg|webp)$/;

export function imageExtension(bytes: Uint8Array, mime: string) {
  const b = Buffer.from(bytes);
  if (
    mime === "image/png" &&
    b.length >= 24 &&
    b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "png";
  if (
    mime === "image/jpeg" &&
    b.length >= 4 &&
    b[0] === 255 &&
    b[1] === 216 &&
    b[2] === 255
  )
    return "jpg";
  if (
    mime === "image/webp" &&
    b.length >= 12 &&
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
  throw new HttpError(
    400,
    "Upload a PNG, JPEG or WebP image. SVG and other files are not supported.",
  );
}
export async function saveImage(file: File) {
  if (!file.size || file.size > MEDIA_LIMIT)
    throw new HttpError(413, "Image must be between 1 byte and 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  imageExtension(bytes, file.type);
  let optimized: Buffer;
  try {
    optimized = await sharp(bytes, {
      limitInputPixels: 40000000,
      failOn: "error",
    })
      .rotate()
      .resize({
        width: 1200,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new HttpError(
      400,
      "The image could not be decoded. Upload a valid PNG, JPEG or WebP photo up to 40 megapixels.",
    );
  }
  const name = `${crypto.randomUUID()}.webp`;
  if (process.env.DATABASE_URL) {
    await postgres().query("INSERT INTO auction_media (name, bytes) VALUES ($1, $2)", [name, optimized]);
    return `/media/${name}`;
  }
  await mkdir(mediaDirectory(), { recursive: true });
  await writeFile(path.join(mediaDirectory(), name), optimized, { flag: "wx" });
  return `/media/${name}`;
}
