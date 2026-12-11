/**
 * Builds the example hub by using the running app exactly as a person would:
 * create a hub, open rabbit holes, add sources and notes in order.
 *
 *   node scripts/build-example.mjs http://localhost:3100
 *
 * Then copy .data/store.json to seed/example-hub.json (the script prints how).
 */
import { client } from "./api.mjs";
import { holes, hub } from "./example-content.mjs";

const base = process.argv[2] ?? "http://localhost:3100";
const act = client(base);

const created = await act({ action: "createHub", hub });
for (const h of holes) {
  const hole = await act({ action: "createHole", hubId: created.id, hole: { title: h.title, question: h.question } });
  for (const step of h.steps) await act({ action: "addStep", holeId: hole.id, step });
  console.log(`  ${hole.title}: ${h.steps.length} steps`);
}
console.log(`Built ${base}/${created.slug}`);
