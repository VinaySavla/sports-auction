import { DatabaseSync } from "node:sqlite";
import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { verifyBackup } from "./backup.mjs";
import { assertState } from "../src/lib/state-validation.ts";

export async function restoreBackup(
  source,
  destination,
  { at, revision } = {},
) {
  const manifest = await verifyBackup(source);
  if (!path.isAbsolute(destination))
    throw new Error("Restore destination must be an absolute new directory.");
  if (
    process.env.DATA_DIR &&
    path.resolve(destination) === path.resolve(process.env.DATA_DIR)
  )
    throw new Error(
      "Restore to a separate directory, never the active database.",
    );
  if (at && revision !== undefined)
    throw new Error("Choose a timestamp or a revision, not both.");
  if (at && Number.isNaN(Date.parse(at)))
    throw new Error("Invalid restore timestamp.");
  await mkdir(destination, { recursive: false, mode: 0o700 });
  await copyFile(
    path.join(source, "auction.sqlite"),
    path.join(destination, "auction.sqlite"),
  );
  await mkdir(path.join(destination, "uploads"), { mode: 0o700 });
  for (const file of Object.keys(manifest.checksums).filter((f) =>
    f.startsWith("uploads/"),
  ))
    await copyFile(path.join(source, file), path.join(destination, file));
  const connection = new DatabaseSync(path.join(destination, "auction.sqlite"));
  try {
    let row = connection.prepare("SELECT data FROM auction WHERE id=1").get();
    if (at)
      row = connection
        .prepare(
          "SELECT data FROM auction_revisions WHERE at<=? ORDER BY version DESC LIMIT 1",
        )
        .get(new Date(at).toISOString());
    if (revision !== undefined)
      row = connection
        .prepare("SELECT data FROM auction_revisions WHERE version=?")
        .get(revision);
    if (!row)
      throw new Error("Requested recovery point is not in this backup.");
    const state = JSON.parse(row.data);
    assertState(state);
    const max =
      connection
        .prepare("SELECT MAX(version) AS version FROM auction_revisions")
        .get().version || 0;
    state.version = Math.max(Date.now(), max + 1, state.version + 1);
    for (const c of state.competitions) {
      c.lastResultPlayerId = null;
      c.lastResultEventId = null;
      state.events.push({
        id: randomUUID(),
        at: new Date().toISOString(),
        competition: c.id,
        action: "restore",
        actor: "System",
        message: "Restored from a verified backup.",
      });
    }
    connection.exec("BEGIN IMMEDIATE");
    connection
      .prepare("UPDATE auction SET data=? WHERE id=1")
      .run(JSON.stringify(state));
    connection.exec(
      "DELETE FROM sessions; DELETE FROM login_sources; DELETE FROM login_attempts;",
    );
    connection
      .prepare("INSERT INTO auction_revisions(version,at,data) VALUES (?,?,?)")
      .run(state.version, new Date().toISOString(), JSON.stringify(state));
    connection.exec("COMMIT");
    return { version: state.version };
  } catch (error) {
    if (connection.isTransaction) connection.exec("ROLLBACK");
    throw error;
  } finally {
    connection.close();
  }
}
if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  try {
    const args = process.argv.slice(2);
    if (args.length < 2)
      throw new Error(
        "Usage: node scripts/restore.mjs BACKUP NEW_DIRECTORY [--revision=N | --at=ISO_DATE]",
      );
    const at = args.find((v) => v.startsWith("--at="))?.slice(5);
    const rev = args.find((v) => v.startsWith("--revision="))?.slice(11);
    if (rev !== undefined && !/^\d+$/.test(rev))
      throw new Error("Invalid revision.");
    const result = await restoreBackup(path.resolve(args[0]), args[1], {
      at,
      revision: rev === undefined ? undefined : Number(rev),
    });
    console.log(JSON.stringify({ event: "restore_complete", ...result }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
