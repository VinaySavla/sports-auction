import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const directory = mkdtempSync(path.join(tmpdir(), "sports-auction-media-"));
process.env.DATA_DIR = directory;
const { saveImage } = await import("../src/lib/media.ts");
test("uploaded photos are decoded and resized to WebP; fake headers are rejected", async () => {
  const image = await sharp({
    create: { width: 1800, height: 2400, channels: 3, background: "#1683a0" },
  })
    .png()
    .toBuffer();
  const url = await saveImage(
    new File([new Uint8Array(image)], "portrait.png", { type: "image/png" }),
  );
  const bytes = readFileSync(
    path.join(directory, "uploads", path.basename(url)),
  );
  const info = await sharp(bytes).metadata();
  assert.equal(info.format, "webp");
  assert.equal(info.width, 1200);
  assert.equal(info.height, 1600);
  assert.ok(bytes.length < image.length);
  const fake = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(fake);
  await assert.rejects(
    saveImage(new File([fake], "fake.png", { type: "image/png" })),
    /could not be decoded/,
  );
});
test.after(() => rmSync(directory, { recursive: true, force: true }));
