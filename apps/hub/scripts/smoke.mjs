/**
 * End-to-end check against a running app, on a brand-new rabbit hole built
 * from scratch through the same endpoint the editor uses. It checks that:
 *   - notes land between sources, in the order they were placed
 *   - moving a note moves it on the page
 *   - the hub shows a door for the new rabbit hole
 *   - search finds the author's own words, and only those
 *   - a source with no quote is refused
 *
 *   node scripts/smoke.mjs http://localhost:3100
 */
import assert from "node:assert/strict";
import { client } from "./api.mjs";

const base = process.argv[2] ?? "http://localhost:3100";
const act = client(base);
const get = async (path) => {
  const res = await fetch(base + path);
  assert.equal(res.status, 200, `${path} answered ${res.status}`);
  return (await res.text()).replaceAll("<!-- -->", "");
};
const order = (html, needles) => needles.map((n) => html.indexOf(n));

const stamp = Date.now().toString(36);
const hub = await act({ action: "createHub", hub: { name: `Smoke Test ${stamp}`, tagline: "Built by the smoke test" } });
const hole = await act({
  action: "createHole",
  hubId: hub.id,
  hole: { title: "Window light", question: "Why does a window flatter a face?" },
});

const s1 = await act({
  action: "addStep",
  holeId: hole.id,
  step: { kind: "source", type: "book", quote: "QUOTE-ONE about the window.", title: "Book One", who: "Author A", date: "2014" },
});
const s2 = await act({
  action: "addStep",
  holeId: hole.id,
  step: { kind: "source", type: "video", quote: "QUOTE-TWO about distance.", who: "Channel B", url: "https://example.org/b" },
});
// Insert a note between the two sources, and one before everything.
const n1 = await act({ action: "addStep", holeId: hole.id, step: { kind: "note", text: "NOTE-BETWEEN the two." }, index: 1 });
await act({ action: "addStep", holeId: hole.id, step: { kind: "note", text: "NOTE-FIRST opens the path." }, index: 0 });

let page = await get(`/${hub.slug}/${hole.slug}`);
let pos = order(page, ["NOTE-FIRST", "QUOTE-ONE", "NOTE-BETWEEN", "QUOTE-TWO"]);
assert.ok(pos.every((p) => p > 0), `all steps render: ${pos}`);
assert.deepEqual([...pos].sort((a, b) => a - b), pos, "notes sit between sources in order");
assert.match(page, /Source 1 of 2/);
assert.match(page, /Source 2 of 2/);
console.log("ok  notes render between sources, in order");

await act({ action: "moveStep", holeId: hole.id, stepId: n1.id, to: 3 });
page = await get(`/${hub.slug}/${hole.slug}`);
pos = order(page, ["NOTE-FIRST", "QUOTE-ONE", "QUOTE-TWO", "NOTE-BETWEEN"]);
assert.deepEqual([...pos].sort((a, b) => a - b), pos, "moved note follows the last source");
console.log("ok  moving a note moves it on the page");

const hubPage = await get(`/${hub.slug}`);
assert.match(hubPage, /Window light/);
assert.match(hubPage, /Why does a window flatter a face\?/);
assert.match(hubPage, /Start here/);
console.log("ok  hub shows the rabbit hole as its first door");

const found = await get(`/${hub.slug}?q=distance`);
assert.match(found, /<mark>distance<\/mark>/);
const none = await get(`/${hub.slug}?q=zeppelin`);
assert.match(none, /Nothing in this hub mentions/);
console.log("ok  search marks the author's words and finds nothing that isn't there");

await assert.rejects(
  act({ action: "addStep", holeId: hole.id, step: { kind: "source", quote: "", title: "No words" } }),
  /exact words/,
);
console.log("ok  a source with no quote is refused");

// Leave nothing behind.
await act({ action: "deleteHub", hubId: hub.id });
console.log("ok  cleaned up");
console.log(`\nSmoke test passed (${s1.id}, ${s2.id}).`);
