import * as sqlite from "./store.ts";
import { mutatePostgres, publicPostgresState, readPostgresState } from "./postgres.ts";
import type { Command } from "./types.ts";

export async function readState() {
  return process.env.DATABASE_URL ? readPostgresState() : sqlite.readState();
}

export async function publicSnapshot() {
  return process.env.DATABASE_URL ? publicPostgresState() : sqlite.publicSnapshot();
}

export async function mutate(command: Command, version: number, actor: string, onSelections?: (ids: string[]) => void) {
  return process.env.DATABASE_URL
    ? mutatePostgres(command, version, actor, onSelections)
    : sqlite.mutate(command, version, actor);
}
