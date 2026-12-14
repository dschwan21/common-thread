import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { emptyStore, normalizeStore } from "./ops";
import type { Store } from "./types";

/**
 * A single JSON file holds everything. Good enough for one person on one
 * machine, and easy to read, back up or move.
 *
 *   HUB_DATA_FILE   where the store lives (default: <app>/.data/store.json)
 *
 * On first run the example hub from seed/example-hub.json is copied in.
 */

const DATA_FILE = process.env.HUB_DATA_FILE ?? path.join(process.cwd(), ".data", "store.json");
const SEED_FILE = path.join(process.cwd(), "seed", "example-hub.json");

async function readSeed(): Promise<Store> {
  try {
    const raw = await fs.readFile(SEED_FILE, "utf8");
    return JSON.parse(raw) as Store;
  } catch {
    return emptyStore();
  }
}

export async function loadStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as Store;
    if (parsed.version !== 1 || !Array.isArray(parsed.hubs) || !Array.isArray(parsed.holes)) {
      throw new Error(`Unreadable store at ${DATA_FILE}`);
    }
    return normalizeStore(parsed);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      const seed = normalizeStore(await readSeed());
      await saveStore(seed);
      return seed;
    }
    throw err;
  }
}

async function saveStore(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(store, null, 2) + "\n", "utf8");
  await fs.rename(tmp, DATA_FILE);
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Run a change against the store and save it. Changes run one at a time so two
 * quick edits can't overwrite each other.
 */
export function mutate<T>(fn: (store: Store) => T): Promise<T> {
  const run = queue.then(async () => {
    const store = await loadStore();
    const result = fn(store);
    await saveStore(store);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}
