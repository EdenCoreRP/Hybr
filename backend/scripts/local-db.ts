// Local PostgreSQL for development without Docker. Data lives in backend/.localdb.
//   npm run db:local          start (no-op if already running)
//   npm run db:local -- stop  stop
import path from "node:path";
import { startCluster, stopClusterAt } from "./pg-cluster.js";

const dir = path.resolve(import.meta.dirname, "../.localdb");

if (process.argv[2] === "stop") {
  await stopClusterAt(dir);
  process.stdout.write("PostgreSQL stopped.\n");
  process.exit(0);
}

const port = Number(process.env.LOCAL_DB_PORT ?? 5432);
const cluster = await startCluster({ dir, port, user: "hybris", password: "hybris_dev_only" });
await cluster.createDatabase("hybris");

process.stdout.write(`PostgreSQL ready on port ${port} (data: ${dir})\n`);
process.stdout.write(`DATABASE_URL=${cluster.url("hybris")}?schema=public\n`);
process.stdout.write("Runs in the background. Stop it with: npm run db:local -- stop\n");
