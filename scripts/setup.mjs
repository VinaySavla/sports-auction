import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
if (existsSync(".env.local")) {
  console.log("Existing .env.local preserved. No credentials were changed.");
} else {
  const password = randomBytes(15).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  mkdirSync(".data", { recursive: true });
  writeFileSync(".env.local", `ADMIN_PASSWORD_HASH=${salt}:${hash}\n`, {
    mode: 0o600,
  });
  writeFileSync(
    ".data/admin-credentials.txt",
    `Sports Auction local admin\nPassword: ${password}\nSign in at http://localhost:3000/login\nKeep this file private. Replace credentials before deployment.\n`,
    { mode: 0o600 },
  );
  console.log(
    "Admin configured. Local credentials saved privately to .data/admin-credentials.txt",
  );
}
