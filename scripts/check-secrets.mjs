import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const paths = git("ls-files", "-co", "--exclude-standard").trim().split("\n");
const hits = [];
for (const file of paths)
  if (
    /(^|\/)\.env(\.(local|production|development|test)(\.local)?)?$|(^|\/)admin-credentials\.txt$|^\.data\//.test(
      file,
    )
  )
    hits.push({ file, rule: "private-file-tracked" });
const patterns = [
  ["private-key", /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  [
    "provider-key",
    /(?:AKIA[A-Z0-9]{16}|sk-(?:proj-)?[a-zA-Z0-9_-]{24,}|gh[pousr]_[a-zA-Z0-9]{30,})/,
  ],
  [
    "password-hash",
    /^\s*ADMIN_PASSWORD_HASH\s*=\s*[a-f0-9]{16,}:[a-f0-9]{128}/im,
  ],
];
const objects = git("rev-list", "--objects", "--all").trim().split("\n");
for (const file of paths) {
  if (!/\.(tsx?|jsx?|mjs|json|md|ya?ml|txt|env)$|(^|\/)\.env/.test(file))
    continue;
  const source = readFileSync(file, "utf8");
  for (const [rule, pattern] of patterns)
    if (pattern.test(source)) hits.push({ file, rule });
}
let checked = 0;
for (const row of objects) {
  const match = row.match(/^([a-f0-9]+) (.+)$/);
  if (!match) continue;
  const [, id, file] = match;
  if (!/\.(tsx?|jsx?|mjs|json|md|ya?ml|txt|env)$|(^|\/)\.env/.test(file))
    continue;
  const source = git("cat-file", "blob", id);
  checked++;
  for (const [rule, pattern] of patterns)
    if (pattern.test(source)) hits.push({ file, rule });
}
// Only filenames and rule names are printed, never matching secret material.
console.log(
  JSON.stringify({ checkedHistoricalTextBlobs: checked, findings: hits }),
);
if (hits.length) process.exitCode = 1;
