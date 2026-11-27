import { spawnSync } from "node:child_process";
import { loadEnvironment } from "./lib.mjs";

function hasBinary(name) {
  return spawnSync(name, ["--version"], { stdio: "ignore" }).status === 0;
}

export function postgresCommand(tool) {
  loadEnvironment();
  const binary = tool === "dump" ? "pg_dump" : "psql";
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      "DATABASE_URL belum diatur. Jalankan npm run setup terlebih dahulu.",
    );

  if (hasBinary(binary)) return { command: binary, args: ["--dbname", url] };

  const project = process.env.COMPOSE_PROJECT_NAME;
  const localUser = process.env.POSTGRES_USER;
  const localDatabase = process.env.POSTGRES_DB;
  if (project && localUser && localDatabase)
    return {
      command: "docker",
      args: [
        "compose",
        "-p",
        project,
        "-f",
        "compose.dev.yaml",
        "exec",
        "-T",
        "postgres",
        binary,
        "-U",
        localUser,
        "-d",
        localDatabase,
      ],
    };

  throw new Error(
    `Tidak menemukan ${binary}. Pasang postgresql-client atau jalankan backup terhadap database Docker lokal dengan npm run setup.`,
  );
}

export function safeError(error, status) {
  const detail = String(error ?? "")
    .replaceAll(process.env.DATABASE_URL ?? "", "[redacted]")
    .trim();
  return `${detail || "perintah database gagal"} (exit ${status})`.slice(
    0,
    600,
  );
}
