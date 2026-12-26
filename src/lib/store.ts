import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { seed } from "./seed.ts";
import { execute, publicState } from "./auction.ts";
import type { Command, State } from "./types.ts";
import { dataDirectory, productionConfig } from "./config.ts";
import { HttpError } from "./errors.ts";
import { assertState } from "./state-validation.ts";
import { publishAuction } from "./live-auction.ts";

let connection: DatabaseSync | undefined;
let snapshotCache: { raw: string; value: State } | undefined;
export function publicSnapshot(): State {
  const row = db().prepare("SELECT data FROM auction WHERE id=1").get() as {
    data: string;
  };
  if (snapshotCache?.raw === row.data) return snapshotCache.value;
  const state = readState();
  const value = publicState(state);
  snapshotCache = { raw: row.data, value };
  return value;
}
export function db(): DatabaseSync {
  if (connection) return connection;
  productionConfig();
  const dir = dataDirectory();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  connection = new DatabaseSync(path.join(dir, "auction.sqlite"));
  try {
    connection.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS auction (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (id INTEGER PRIMARY KEY CHECK(id=1), failures INTEGER NOT NULL, reset_at INTEGER NOT NULL);`);
    connection.exec(`CREATE TABLE IF NOT EXISTS login_sources (source_hash TEXT PRIMARY KEY, failures INTEGER NOT NULL, reset_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS login_sources_expiry ON login_sources(reset_at);
    CREATE TABLE IF NOT EXISTS auction_revisions (version INTEGER PRIMARY KEY, at TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE INDEX IF NOT EXISTS auction_revisions_at ON auction_revisions(at);`);
    connection.exec(`CREATE TRIGGER IF NOT EXISTS auction_json_update BEFORE UPDATE OF data ON auction WHEN CASE WHEN json_valid(NEW.data)=0 THEN 1 ELSE json_type(NEW.data)!='object' END BEGIN SELECT RAISE(ABORT,'Invalid auction JSON'); END;
    CREATE TRIGGER IF NOT EXISTS auction_json_insert BEFORE INSERT ON auction WHEN CASE WHEN json_valid(NEW.data)=0 THEN 1 ELSE json_type(NEW.data)!='object' END BEGIN SELECT RAISE(ABORT,'Invalid auction JSON'); END;`);
    const columns = connection.prepare("PRAGMA table_info(sessions)").all() as {
      name: string;
    }[];
    if (!columns.some((c) => c.name === "credential_fingerprint"))
      connection.exec(
        "ALTER TABLE sessions ADD COLUMN credential_fingerprint TEXT",
      );
    const existing = connection
      .prepare("SELECT data FROM auction WHERE id=1")
      .get();
    if (
      !existing &&
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_SAMPLE_DATA !== "true"
    )
      throw new Error(
        "Initialize the production database explicitly; automatic sample seeding is disabled.",
      );
    connection
      .prepare("INSERT OR IGNORE INTO auction (id,data) VALUES (1,?)")
      .run(JSON.stringify(seed()));
    connection
      .prepare(
        "INSERT OR IGNORE INTO auction_revisions(version,at,data) SELECT json_extract(data,'$.version'),?,data FROM auction WHERE id=1",
      )
      .run(new Date().toISOString());
    return connection;
  } catch (error) {
    connection.close();
    connection = undefined;
    throw error;
  }
}
export function readState(): State {
  const row = db().prepare("SELECT data FROM auction WHERE id=1").get() as {
    data: string;
  };
  let state: State;
  try {
    state = JSON.parse(row.data) as State;
  } catch {
    throw new Error("Stored auction data could not be read.");
  }
  assertState(state);
  if (
    process.env.NODE_ENV === "production" &&
    state.sampleData &&
    process.env.ALLOW_SAMPLE_DATA !== "true"
  )
    throw new Error("Sample data is disabled in this production environment.");
  return state;
}
export function mutate(cmd: Command, version: number, actor: string): State {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const s = readState();
    if (!Number.isSafeInteger(version) || version !== s.version)
      throw new HttpError(
        409,
        "Another operator updated this auction. Refresh and review before trying again.",
      );
    execute(s, cmd, actor);
    assertState(s);
    s.version++;
    connection
      .prepare("INSERT INTO auction_revisions(version,at,data) VALUES (?,?,?)")
      .run(s.version, new Date().toISOString(), JSON.stringify(s));
    connection
      .prepare(
        "DELETE FROM auction_revisions WHERE version < (SELECT version FROM auction_revisions ORDER BY version DESC LIMIT 1 OFFSET 4999)",
      )
      .run();
    connection
      .prepare("UPDATE auction SET data=? WHERE id=1")
      .run(JSON.stringify(s));
    connection.exec("COMMIT");
    publishAuction(s.version);
    return s;
  } catch (e) {
    connection.exec("ROLLBACK");
    throw e;
  }
}
