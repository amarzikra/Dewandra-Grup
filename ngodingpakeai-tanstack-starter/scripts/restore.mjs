import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./lib.mjs";
import { postgresCommand, safeError } from "./postgres-tools.mjs";

const file = process.argv[2];
if (!file)
  throw new Error("Usage: npm run db:restore -- backups/<file>.sql --force");
if (!process.argv.includes("--force"))
  throw new Error(
    "Restore menimpa data. Tambahkan --force jika Anda benar-benar ingin melanjutkan.",
  );

const absolute = resolve(process.cwd(), file);
const sql = readFileSync(absolute, "utf8");
const { command, args } = postgresCommand("psql");
const result = spawnSync(command, [...args, "-v", "ON_ERROR_STOP=1"], {
  cwd: root,
  input: sql,
  encoding: "utf8",
  maxBuffer: 512 * 1024 * 1024,
});
if (result.error) throw result.error;
if (result.status !== 0)
  throw new Error(`psql gagal: ${safeError(result.stderr, result.status)}`);
console.log(`Database dipulihkan dari ${absolute}`);
