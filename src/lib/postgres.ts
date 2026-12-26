import pg from "pg";
import { execute, publicState } from "./auction.ts";
import { productionConfig } from "./config.ts";
import { HttpError } from "./errors.ts";
import { publishAuction } from "./live-auction.ts";
import { assertState } from "./state-validation.ts";
import type { Command, State } from "./types.ts";

const runtime = globalThis as typeof globalThis & { sportsAuctionPostgres?: pg.Pool };
let publicCache: { version: number; state: State } | undefined;

export function postgres() {
  if (!runtime.sportsAuctionPostgres) {
    productionConfig();
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required.");
    const pool = new pg.Pool({ connectionString, max: 8, connectionTimeoutMillis: 5000 });
    pool.on("error", () => console.error("An idle PostgreSQL connection failed."));
    runtime.sportsAuctionPostgres = pool;
  }
  return runtime.sportsAuctionPostgres;
}

export async function pgTransaction<T>(run: (client: pg.PoolClient) => Promise<T>) {
  const client = await postgres().connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

function checkedState(state: State | undefined) {
  if (!state) throw new Error("Initialize the PostgreSQL auction database before starting.");
  assertState(state);
  if (process.env.NODE_ENV === "production" && state.sampleData && process.env.ALLOW_SAMPLE_DATA !== "true")
    throw new Error("Sample data is disabled in this production environment.");
  return state;
}

export async function readPostgresState() {
  const { rows } = await postgres().query<{ data: State }>("SELECT data FROM auction WHERE id=1");
  return checkedState(rows[0]?.data);
}

export async function publicPostgresState() {
  if (publicCache) {
    const { rows } = await postgres().query<{ version: number }>(
      "SELECT (data->>'version')::integer AS version FROM auction WHERE id=1",
    );
    if (rows[0]?.version === publicCache.version) return publicCache.state;
  }
  const state = await readPostgresState();
  const snapshot = publicState(state);
  publicCache = { version: state.version, state: snapshot };
  return snapshot;
}

export async function updatePostgresAuction(run: (state: State) => void | Promise<void>) {
  const state = await pgTransaction(async (client) => {
    const { rows } = await client.query<{ data: State }>("SELECT data FROM auction WHERE id=1 FOR UPDATE");
    const s = checkedState(rows[0]?.data);
    await run(s);
    assertState(s);
    s.version++;
    const data = JSON.stringify(s);
    await client.query("INSERT INTO auction_revisions(version,at,data) VALUES ($1,$2,$3)", [s.version, new Date().toISOString(), data]);
    await client.query("DELETE FROM auction_revisions WHERE version < (SELECT version FROM auction_revisions ORDER BY version DESC LIMIT 1 OFFSET 4999)");
    await client.query("UPDATE auction SET data=$1 WHERE id=1", [data]);
    return s;
  });
  publishAuction(state.version);
  return state;
}

export function mutatePostgres(cmd: Command, version: number, actor: string, onSelections?: (ids: string[]) => void) {
  return updatePostgresAuction((state) => {
    if (!Number.isSafeInteger(version) || version !== state.version)
      throw new HttpError(409, "Another operator updated this auction. Refresh and review before trying again.");
    const firstNewNotification = state.notifications.length;
    execute(state, cmd, actor);
    if (!state.sampleData && state.notifications.length > firstNewNotification)
      onSelections?.(state.notifications.slice(firstNewNotification).map(({ id }) => id));
  });
}
