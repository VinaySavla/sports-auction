import { spawn } from "node:child_process";
import { productionConfig } from "../src/lib/config.ts";
process.env.NODE_ENV = "production";
try {
  productionConfig();
  if (process.env.DATABASE_URL) {
    const { readPostgresState, postgres } = await import("../src/lib/postgres.ts");
    await readPostgresState();
    await postgres().end();
  } else {
    const { readState, db } = await import("../src/lib/store.ts");
    readState();
    db().close();
  }
  const child = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      process.env.PORT || "3000",
    ],
    { stdio: "inherit", env: process.env },
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => child.kill(signal));
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  child.on("error", () => {
    console.error("Production server could not start.");
    process.exitCode = 1;
  });
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : "Production configuration is invalid.",
  );
  process.exitCode = 1;
}
