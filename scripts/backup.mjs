import { DatabaseSync, backup } from "node:sqlite";
import {
  mkdir,
  readFile,
  writeFile,
  readdir,
  copyFile,
  realpath,
  rm,
} from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

export async function createBackup(dataDir, backupDir, { keep = 12 } = {}) {
  if (!Number.isSafeInteger(keep) || keep < 2 || keep > 1000)
    throw new Error("Backup retention must be 2 to 1000 verified snapshots.");
  if (
    !dataDir ||
    !backupDir ||
    !path.isAbsolute(dataDir) ||
    !path.isAbsolute(backupDir)
  )
    throw new Error("Set absolute DATA_DIR and BACKUP_DIR paths.");
  const relative = path.relative(dataDir, backupDir);
  if (
    !relative.startsWith(".." + path.sep) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  )
    throw new Error("BACKUP_DIR must be outside DATA_DIR.");
  const target = path.join(
    backupDir,
    new Date().toISOString().replaceAll(":", "-") +
      "-" +
      randomUUID().slice(0, 8),
  );
  await mkdir(target, { recursive: true, mode: 0o700 });
  const connection = new DatabaseSync(path.join(dataDir, "auction.sqlite"), {
    readOnly: true,
  });
  try {
    await backup(connection, path.join(target, "auction.sqlite"));
  } finally {
    connection.close();
  }
  await mkdir(path.join(target, "uploads"), { mode: 0o700 });
  let uploads = [];
  try {
    uploads = await readdir(path.join(dataDir, "uploads"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  for (const filename of uploads) {
    if (!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(filename))
      throw new Error("Unexpected upload filename.");
    await copyFile(
      path.join(dataDir, "uploads", filename),
      path.join(target, "uploads", filename),
    );
  }
  const files = ["auction.sqlite", ...uploads.map((f) => "uploads/" + f)];
  const checksums = {};
  for (const file of files)
    checksums[file] = createHash("sha256")
      .update(await readFile(path.join(target, file)))
      .digest("hex");
  const manifest = {
    format: 1,
    createdAt: new Date().toISOString(),
    checksums,
  };
  await writeFile(
    path.join(target, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    { mode: 0o600 },
  );
  await verifyBackup(target);
  const root = await realpath(backupDir);
  const folders = (await readdir(root, { withFileTypes: true }))
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^\d{4}-\d{2}-\d{2}T[\d.Z-]+-[a-f0-9]{8}$/.test(entry.name),
    )
    .map((entry) => entry.name)
    .sort()
    .reverse();
  for (const name of folders.slice(keep)) {
    const candidate = await realpath(path.join(root, name));
    if (!candidate.startsWith(root + path.sep))
      throw new Error("Backup retention target escaped its directory.");
    await verifyBackup(candidate);
    await rm(candidate, { recursive: true, force: false });
  }
  return target;
}
export async function verifyBackup(target) {
  const manifest = JSON.parse(
    await readFile(path.join(target, "manifest.json"), "utf8"),
  );
  if (
    manifest.format !== 1 ||
    !manifest.checksums ||
    !manifest.checksums["auction.sqlite"]
  )
    throw new Error("Invalid backup manifest.");
  for (const [file, expected] of Object.entries(manifest.checksums)) {
    if (
      file !== "auction.sqlite" &&
      !/^uploads\/[a-f0-9-]+\.(png|jpg|webp)$/.test(file)
    )
      throw new Error("Invalid backup file path.");
    if (
      createHash("sha256")
        .update(await readFile(path.join(target, file)))
        .digest("hex") !== expected
    )
      throw new Error("Backup checksum mismatch.");
  }
  const connection = new DatabaseSync(path.join(target, "auction.sqlite"), {
    readOnly: true,
  });
  try {
    if (
      connection.prepare("PRAGMA integrity_check").get().integrity_check !==
      "ok"
    )
      throw new Error("Backup database integrity check failed.");
  } finally {
    connection.close();
  }
  return manifest;
}
if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 0) {
      const directory = await createBackup(
        process.env.DATA_DIR,
        process.env.BACKUP_DIR,
        { keep: Number(process.env.BACKUP_KEEP || 12) },
      );
      console.log(JSON.stringify({ event: "backup_complete", directory }));
    } else {
      if (args.length !== 2 || args[0] !== "--verify" || !args[1])
        throw new Error("Usage: npm run backup -- [--verify SNAPSHOT]");
      const directory = path.resolve(args[1]);
      await verifyBackup(directory);
      console.log(JSON.stringify({ event: "backup_verified", directory }));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
