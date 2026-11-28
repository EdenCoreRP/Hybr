// Drives the PostgreSQL binaries shipped by the embedded-postgres packages with initdb + pg_ctl.
// pg_ctl stop -m fast shuts the cluster down cleanly on every OS; killing the postmaster
// (what the embedded-postgres class does on Windows) can leave orphaned worker processes behind.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";

type Binaries = { initdb: string; pg_ctl: string; postgres: string };

async function binaries(): Promise<Binaries> {
  const platform = process.platform === "win32" ? "windows" : process.platform;
  const pkg = `@embedded-postgres/${platform}-${process.arch}`;
  return (await import(pkg)) as Binaries;
}

export type ClusterOptions = { dir: string; port: number; user: string; password: string };

export type Cluster = {
  url(database: string): string;
  createDatabase(name: string): Promise<void>;
  stop(): void;
};

// stdio must not be piped: the detached postmaster would inherit the pipes and block execFileSync.
const quiet = { stdio: "ignore" as const, windowsHide: true };

export function isRunning(bin: Binaries, dir: string): boolean {
  try {
    execFileSync(bin.pg_ctl, ["status", "-D", dir], quiet);
    return true;
  } catch {
    return false;
  }
}

export async function startCluster(opts: ClusterOptions): Promise<Cluster> {
  const bin = await binaries();
  if (!fs.existsSync(path.join(opts.dir, "PG_VERSION"))) {
    fs.mkdirSync(opts.dir, { recursive: true });
    const pwfile = path.join(os.tmpdir(), `hybris-pg-${process.pid}-${Date.now()}`);
    fs.writeFileSync(pwfile, `${opts.password}\n`, { mode: 0o600 });
    try {
      execFileSync(
        bin.initdb,
        ["-D", opts.dir, "-U", opts.user, "--pwfile", pwfile, "--auth=scram-sha-256", "-E", "UTF8", "--no-locale"],
        quiet,
      );
    } finally {
      fs.rmSync(pwfile, { force: true });
    }
  }

  if (!isRunning(bin, opts.dir)) {
    execFileSync(
      bin.pg_ctl,
      ["start", "-D", opts.dir, "-w", "-t", "60", "-l", path.join(opts.dir, "server.log"), "-o", `-p ${opts.port} -c listen_addresses=localhost`],
      quiet,
    );
  }

  const url = (database: string) =>
    `postgresql://${encodeURIComponent(opts.user)}:${encodeURIComponent(opts.password)}@localhost:${opts.port}/${database}`;

  return {
    url,
    async createDatabase(name: string) {
      const client = new pg.Client({ connectionString: url("postgres") });
      await client.connect();
      try {
        const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
        if (exists.rowCount === 0) await client.query(`CREATE DATABASE "${name.replace(/"/g, "")}"`);
      } finally {
        await client.end();
      }
    },
    stop() {
      try {
        execFileSync(bin.pg_ctl, ["stop", "-D", opts.dir, "-m", "fast", "-w", "-t", "60"], quiet);
      } catch {
        // Not running.
      }
    },
  };
}

export async function stopClusterAt(dir: string) {
  const bin = await binaries();
  try {
    execFileSync(bin.pg_ctl, ["stop", "-D", dir, "-m", "fast", "-w", "-t", "60"], quiet);
  } catch {
    // Not running.
  }
}
