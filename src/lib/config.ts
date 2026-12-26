import path from "node:path";

export function productionConfig(
  env: Record<string, string | undefined> = process.env,
) {
  if (env.NODE_ENV !== "production") return;
  let origin: URL;
  try {
    origin = new URL(env.APP_ORIGIN || "");
  } catch {
    throw new Error("APP_ORIGIN must be the production HTTPS origin.");
  }
  if (
    origin.protocol !== "https:" ||
    origin.origin !== env.APP_ORIGIN ||
    origin.username ||
    origin.password
  )
    throw new Error(
      "APP_ORIGIN must be an HTTPS origin without a path or credentials.",
    );
  if (!env.DATA_DIR || !path.isAbsolute(env.DATA_DIR))
    throw new Error("DATA_DIR must be an absolute persistent directory.");
  const relative = path.relative(process.cwd(), env.DATA_DIR);
  if (
    !relative.startsWith(`..${path.sep}`) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  )
    throw new Error(
      "Production DATA_DIR must be outside the deployment directory.",
    );
  if (!/^[a-f0-9]{32,}:[a-f0-9]{128}$/i.test(env.ADMIN_PASSWORD_HASH || ""))
    throw new Error("Set a valid production ADMIN_PASSWORD_HASH.");
  if (!["staging", "production"].includes(env.SITE_ENV || ""))
    throw new Error("Set SITE_ENV to staging or production.");
  if (env.TRUST_PROXY !== "true")
    throw new Error(
      "Production requires a trusted reverse proxy that overwrites X-Real-IP.",
    );
}
export const dataDirectory = () =>
  process.env.DATA_DIR || path.join(process.cwd(), ".data");
