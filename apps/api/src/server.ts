import { resolve } from "node:path";
import { buildServer } from "./index.js";

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? "127.0.0.1";
const dataFilePath = resolve(
  process.cwd(),
  process.env.COMMON_THREAD_DATA_FILE ?? "../../.data/common-thread-dev.json"
);

const { app } = await buildServer({ dataFilePath, logger: true });
await app.listen({ port, host });
console.log(`Common Thread API listening on http://${host}:${port}`);
