import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { mediaDirectory, mediaName } from "../src/lib/media.ts";
import { pgTransaction, postgres } from "../src/lib/postgres.ts";

try {
  const directory = mediaDirectory();
  const files = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  await pgTransaction(async (client) => {
    await client.query(`CREATE TABLE IF NOT EXISTS auction_media (
      name text PRIMARY KEY, bytes bytea NOT NULL
    )`);
    for (const file of files) {
      assert.ok(file.isFile() && mediaName.test(file.name), "Unexpected media file.");
      const bytes = await readFile(path.join(directory, file.name));
      await client.query("INSERT INTO auction_media(name,bytes) VALUES ($1,$2) ON CONFLICT DO NOTHING", [file.name, bytes]);
      const { rows } = await client.query("SELECT bytes FROM auction_media WHERE name=$1", [file.name]);
      assert.deepEqual(rows[0].bytes, bytes, `Conflicting media file: ${file.name}`);
    }
  });
  console.log(`Verified ${files.length} shared media files.`);
} finally {
  await postgres().end();
}
