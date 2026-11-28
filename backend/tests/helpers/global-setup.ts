import { execSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type { TestProject } from "vitest/node";
import { startCluster } from "../../scripts/pg-cluster.js";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const backendDir = path.resolve(import.meta.dirname, "../..");

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

/**
 * Integration tests run against a real PostgreSQL: TEST_DATABASE_URL when provided (CI, Docker),
 * otherwise a throwaway local cluster that is stopped and deleted when the run ends.
 */
export default async function setup(project: TestProject) {
  let url = process.env.TEST_DATABASE_URL;
  let teardown: (() => void) | undefined;

  if (!url) {
    const dir = path.join(backendDir, ".testdb");
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    const cluster = await startCluster({ dir, port: await freePort(), user: "hybris_test", password: "hybris_test" });
    await cluster.createDatabase("hybris_test");
    url = cluster.url("hybris_test");
    teardown = () => {
      cluster.stop();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    };
  }

  execSync("npx prisma migrate deploy", {
    cwd: backendDir,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });

  project.provide("databaseUrl", url);
  return () => teardown?.();
}
