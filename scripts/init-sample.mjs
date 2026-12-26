import { existsSync } from "node:fs";
import path from "node:path";
import { productionConfig } from "../src/lib/config.ts";
try {
  if (
    !process.argv.includes("--confirm") ||
    process.env.SITE_ENV !== "staging" ||
    process.env.ALLOW_SAMPLE_DATA !== "true"
  )
    throw new Error(
      "Explicit staging/demo settings and --confirm are required.",
    );
  if (!process.env.DATA_DIR || !path.isAbsolute(process.env.DATA_DIR))
    throw new Error("Set an absolute DATA_DIR.");
  if (existsSync(path.join(process.env.DATA_DIR, "auction.sqlite")))
    throw new Error("Database already exists. Existing data was preserved.");
  productionConfig();
  const { readState, db } = await import("../src/lib/store.ts");
  readState();
  db().close();
  console.log("Staging sample database initialized.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
