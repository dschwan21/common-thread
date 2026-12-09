import { resolve } from "node:path";
import { createFileBackedRepository } from "@common-thread/schema";
import { createSeededDataset } from "@common-thread/fixtures";

const dataPath = resolve(
  process.cwd(),
  process.env.COMMON_THREAD_DATA_FILE ?? ".data/common-thread-dev.json"
);

const repo = createFileBackedRepository(dataPath, createSeededDataset);
repo.flush();

const snap = repo.getSnapshot();
console.log(
  `Seeded Common Thread local store at ${dataPath}: ${snap.spaces.length} spaces, ${snap.hubs.length} hubs, ${snap.threads.length} threads, ${snap.entries.length} entries.`
);
