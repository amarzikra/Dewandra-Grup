import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { root } from "./lib.mjs";
import { postgresCommand, safeError } from "./postgres-tools.mjs";

const { command, args } = postgresCommand("dump");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const directory = resolve(root, "backups");
const file = join(directory, `dewandra-${stamp}.sql`);

const result = spawnSync(
  command,
  [
    ...args,
    "--no-owner",
    "--no-privileges",
    "--clean",
    "--if-exists",
    "--format=plain",
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 },
);
if (result.error) throw result.error;
if (result.status !== 0)
  throw new Error(`pg_dump gagal: ${safeError(result.stderr, result.status)}`);

mkdirSync(directory, { recursive: true });
writeFileSync(file, result.stdout, { mode: 0o600 });
console.log(`Backup database dibuat: ${file}`);
