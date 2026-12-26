import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { db } from "./store.ts";
import { isIP } from "node:net";
import { promisify } from "node:util";
import { HttpError } from "./errors.ts";
import { pgTransaction, postgres } from "./postgres.ts";

export const COOKIE = "sports-auction_session";
export const SESSION_SECONDS = 8 * 60 * 60;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const derive = promisify(scrypt);
export function clientSource(request: Request): string {
  const address =
    process.env.TRUST_PROXY === "true"
      ? request.headers.get("x-real-ip")
      : "127.0.0.1";
  if (!address || !isIP(address))
    throw new HttpError(
      400,
      "The reverse proxy did not provide a valid client address.",
    );
  return address;
}
export async function verifyPassword(password: string): Promise<boolean> {
  const setting = process.env.ADMIN_PASSWORD_HASH;
  if (!setting || password.length > 256) return false;
  const [salt, expected] = setting.split(":");
  if (!salt || !expected || !/^[a-f0-9]{128}$/i.test(expected)) return false;
  const actual = (await derive(password, salt, 64)) as Buffer;
  return timingSafeEqual(Buffer.from(expected, "hex"), actual);
}
export async function authenticate(
  password: string,
  source = "local",
): Promise<string> {
  const now = Date.now();
  const key = hash(`login:${source}`);
  if (process.env.DATABASE_URL) return authenticatePostgres(password, key, now);
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    connection
      .prepare("DELETE FROM login_sources WHERE reset_at <= ?")
      .run(now);
    const row = connection
      .prepare(
        "SELECT failures,reset_at FROM login_sources WHERE source_hash=?",
      )
      .get(key) as { failures: number; reset_at: number } | undefined;
    if (row && row.failures >= 10)
      throw new HttpError(
        429,
        "Too many attempts from this connection. Try again later.",
        Math.ceil((row.reset_at - now) / 1000),
      );
    connection
      .prepare(
        "INSERT INTO login_sources(source_hash,failures,reset_at) VALUES (?,1,?) ON CONFLICT(source_hash) DO UPDATE SET failures=failures+1",
      )
      .run(key, now + 15 * 60 * 1000);
    connection.exec("COMMIT");
  } catch (e) {
    connection.exec("ROLLBACK");
    throw e;
  }
  if (!(await verifyPassword(password))) {
    throw new HttpError(
      401,
      "Incorrect password, or admin setup has not been completed.",
    );
  }
  db().prepare("DELETE FROM login_sources WHERE source_hash=?").run(key);
  db().prepare("DELETE FROM sessions WHERE expires < ?").run(now);
  const token = randomBytes(32).toString("hex");
  db()
    .prepare(
      "INSERT INTO sessions (token_hash,expires,credential_fingerprint) VALUES (?,?,?)",
    )
    .run(
      hash(token),
      now + SESSION_SECONDS * 1000,
      hash(process.env.ADMIN_PASSWORD_HASH || ""),
    );
  return token;
}
async function authenticatePostgres(password: string, key: string, now: number) {
  const pool = postgres();
  const result = await pool.query(
    `INSERT INTO login_sources(source_hash,failures,reset_at) VALUES ($1,1,$2)
     ON CONFLICT(source_hash) DO UPDATE SET
       failures=CASE WHEN login_sources.reset_at <= $3 THEN 1 ELSE login_sources.failures+1 END,
       reset_at=CASE WHEN login_sources.reset_at <= $3 THEN EXCLUDED.reset_at ELSE login_sources.reset_at END
     WHERE login_sources.reset_at <= $3 OR login_sources.failures < 10`,
    [key, now + 15 * 60 * 1000, now],
  );
  if (!result.rowCount) {
    const { rows } = await pool.query<{ reset_at: string }>(
      "SELECT reset_at FROM login_sources WHERE source_hash=$1", [key],
    );
    const expires = Number(rows[0]?.reset_at ?? now);
    throw new HttpError(429, "Too many attempts from this connection. Try again later.", Math.max(1, Math.ceil((expires - now) / 1000)));
  }
  if (!(await verifyPassword(password)))
    throw new HttpError(401, "Incorrect password, or admin setup has not been completed.");
  const token = randomBytes(32).toString("hex");
  await pgTransaction(async (client) => {
    await client.query("DELETE FROM login_sources WHERE source_hash=$1 OR reset_at <= $2", [key, now]);
    await client.query("DELETE FROM sessions WHERE expires < $1", [now]);
    await client.query("INSERT INTO sessions (token_hash,expires,credential_fingerprint) VALUES ($1,$2,$3)",
      [hash(token), now + SESSION_SECONDS * 1000, hash(process.env.ADMIN_PASSWORD_HASH || "")]);
  });
  return token;
}
export function validSession(token: string | undefined): boolean {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const row = db()
    .prepare(
      "SELECT expires,credential_fingerprint FROM sessions WHERE token_hash=?",
    )
    .get(hash(token)) as
    | { expires: number; credential_fingerprint: string | null }
    | undefined;
  return (
    !!row &&
    row.expires > Date.now() &&
    row.credential_fingerprint === hash(process.env.ADMIN_PASSWORD_HASH || "")
  );
}
export function revoke(token?: string) {
  if (token)
    db().prepare("DELETE FROM sessions WHERE token_hash=?").run(hash(token));
}
export async function validAppSession(token: string | undefined) {
  if (!process.env.DATABASE_URL) return validSession(token);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const result = await postgres().query(
    "SELECT 1 FROM sessions WHERE token_hash=$1 AND expires>$2 AND credential_fingerprint=$3",
    [hash(token), Date.now(), hash(process.env.ADMIN_PASSWORD_HASH || "")],
  );
  return result.rowCount === 1;
}
export async function revokeAppSession(token?: string) {
  if (!process.env.DATABASE_URL) return revoke(token);
  if (token) await postgres().query("DELETE FROM sessions WHERE token_hash=$1", [hash(token)]);
}
export function sameOrigin(request: Request): boolean {
  const url = new URL(request.url);
  const expected =
    process.env.APP_ORIGIN ||
    `${url.protocol}//${request.headers.get("host") || url.host}`;
  return request.headers.get("origin") === expected;
}
