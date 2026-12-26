import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { pgTransaction, postgres } from "../src/lib/postgres.ts";
import { assertState } from "../src/lib/state-validation.ts";

const [source] = process.argv.slice(2);
if (!source || !process.env.DATABASE_URL)
  throw new Error("Pass the SQLite snapshot path and set DATABASE_URL.");

const schema = `
  CREATE TABLE IF NOT EXISTS auction (
    id integer PRIMARY KEY CHECK (id=1),
    data jsonb NOT NULL CHECK (jsonb_typeof(data)='object')
  );
  CREATE TABLE IF NOT EXISTS auction_revisions (
    version integer PRIMARY KEY, at text NOT NULL,
    data jsonb NOT NULL CHECK (jsonb_typeof(data)='object')
  );
  CREATE INDEX IF NOT EXISTS auction_revisions_at ON auction_revisions(at);
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY, expires bigint NOT NULL, credential_fingerprint text
  );
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
  CREATE TABLE IF NOT EXISTS login_attempts (
    id integer PRIMARY KEY CHECK(id=1), failures integer NOT NULL, reset_at bigint NOT NULL
  );
  CREATE TABLE IF NOT EXISTS login_sources (
    source_hash text PRIMARY KEY, failures integer NOT NULL, reset_at bigint NOT NULL
  );
  CREATE INDEX IF NOT EXISTS login_sources_expiry ON login_sources(reset_at);
`;
const tables = [
  { name: "auction", key: "id", fields: ["id", "data"] },
  { name: "auction_revisions", key: "version", fields: ["version", "at", "data"] },
  { name: "sessions", key: "token_hash", fields: ["token_hash", "expires", "credential_fingerprint"] },
  { name: "login_attempts", key: "id", fields: ["id", "failures", "reset_at"] },
  { name: "login_sources", key: "source_hash", fields: ["source_hash", "failures", "reset_at"] },
];

const sqlite = new DatabaseSync(source, { readOnly: true });
try {
  sqlite.exec("BEGIN");
  assert.equal(sqlite.prepare("PRAGMA quick_check").get().quick_check, "ok");
  const state = JSON.parse(sqlite.prepare("SELECT data FROM auction WHERE id=1").get().data);
  assertState(state);
  await pgTransaction(async (client) => {
    await client.query(schema);
    await client.query("LOCK TABLE auction, auction_revisions, sessions, login_attempts, login_sources IN ACCESS EXCLUSIVE MODE");
    const counts = {};
    for (const { name, key, fields } of tables) {
      const columns = fields.join(",");
      const { rows: existing } = await client.query(`SELECT count(*)::integer AS count FROM ${name}`);
      assert.equal(existing[0].count, 0, `PostgreSQL table ${name} already contains data.`);
      const rows = sqlite.prepare(`SELECT ${columns} FROM ${name} ORDER BY ${key}`).all();
      const placeholders = fields.map((_, index) => `$${index + 1}`).join(",");
      for (const row of rows)
        await client.query(`INSERT INTO ${name}(${columns}) VALUES (${placeholders})`, fields.map(field => row[field]));
      const order = key.endsWith("hash") ? `${key} COLLATE "C"` : key;
      const { rows: target } = await client.query(`SELECT ${columns} FROM ${name} ORDER BY ${order}`);
      const comparable = (row) => fields.map(field => field === "data" && typeof row[field] === "string"
        ? JSON.parse(row[field])
        : field === "expires" || field === "reset_at" ? Number(row[field]) : row[field]);
      assert.deepEqual(target.map(comparable), rows.map(comparable));
      counts[name] = rows.length;
    }
    console.log(JSON.stringify({ version: state.version, players: state.players.length, teams: state.teams.length, counts }));
  });
} finally {
  sqlite.close();
  await postgres().end();
}
