/**
 * End-to-end check against a running app, on a brand-new rabbit hole built
 * from scratch through the same endpoint the editor uses. It checks that:
 *   - notes land between sources, in the order they were placed
 *   - moving a note moves it on the page
 *   - the hub shows a door for the new rabbit hole
 *   - search finds the author's own words, and only those
 *   - a source with no quote is refused
 *   - rabbit holes nest: a parent shows doors to the ones inside it, each one
 *     links back up the chain, and search reaches sources at any depth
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

// A brand-new hub tells you what to do first, and hides what doesn't apply yet.
const fresh = await get(`/${hub.slug}?edit=1`);
assert.match(fresh, /Set up your hub · 0 of 3 done/);
assert.match(fresh, /Open your first rabbit hole/);
assert.ok(!fresh.includes('class="searchbox"'), "no search box on an empty hub");
const freshVisitor = await get(`/${hub.slug}`);
assert.match(freshVisitor, /Set up your hub/);
console.log("ok  a new hub shows a getting-started guide");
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

// Loose dates are understood.
const dated = await act({ action: "addStep", holeId: hole.id, step: { kind: "source", quote: "DATED", who: "Someone", date: "March 2018" } });
assert.equal(dated.date, "2018-03");
await act({ action: "deleteStep", holeId: hole.id, stepId: dated.id });
console.log("ok  a date like March 2018 is accepted");

// Rabbit holes inside rabbit holes.
const econ = await act({ action: "createHole", hubId: hub.id, hole: { title: "Econ policies", question: "What happens when governments set prices?" } });
const rent = await act({ action: "createHole", hubId: hub.id, hole: { title: "Rent control", parentId: econ.id } });
const tariffs = await act({ action: "createHole", hubId: hub.id, hole: { title: "Tariffs", parentId: econ.id } });
const steel = await act({ action: "createHole", hubId: hub.id, hole: { title: "Steel 2002", parentId: tariffs.id } });
await act({
  action: "addStep",
  holeId: steel.id,
  step: { kind: "source", quote: "DEEP-QUOTE on imported steel.", title: "Proclamation", date: "2002" },
});
await act({ action: "addStep", holeId: rent.id, step: { kind: "source", quote: "RENT-QUOTE frozen rents.", who: "Someone" } });

const econPage = await get(`/${hub.slug}/${econ.slug}`);
assert.match(econPage, /Rabbit holes inside/);
assert.ok(econPage.includes(`href="/${hub.slug}/${rent.slug}"`), "parent links to Rent control");
assert.ok(econPage.includes(`href="/${hub.slug}/${tariffs.slug}"`), "parent links to Tariffs");
assert.match(econPage, /Steel 2002/, "a child's door names what's inside it");
const steelPage = await get(`/${hub.slug}/${steel.slug}`);
assert.match(steelPage, /DEEP-QUOTE/);
const crumbs = steelPage.slice(steelPage.indexOf('class="crumbs'), steelPage.indexOf("</nav>", steelPage.indexOf('class="crumbs')));
const crumbOrder = order(crumbs, [`href="/${hub.slug}"`, `href="/${hub.slug}/${econ.slug}"`, `href="/${hub.slug}/${tariffs.slug}"`]);
assert.ok(crumbOrder.every((p) => p >= 0), `breadcrumbs link every level: ${crumbOrder}`);
assert.deepEqual([...crumbOrder].sort((a, b) => a - b), crumbOrder, "breadcrumbs run hub, parent, grandparent");
assert.match(steelPage, /Back to Tariffs/);
const hubAgain = await get(`/${hub.slug}`);
assert.match(hubAgain, /2 rabbit holes inside/);
assert.match(hubAgain, /class="room /, "a rabbit hole with others inside shows as a room");
assert.ok(hubAgain.includes(`href="/${hub.slug}/${rent.slug}"`), "the room shows doors to what's inside it");
assert.ok(!hubAgain.includes(`href="/${hub.slug}/${steel.slug}"`), "nested holes don't appear as hub doors");
const deep = await get(`/${hub.slug}?q=steel`);
assert.match(deep, /<mark>steel<\/mark>/);
assert.match(deep, /Econ policies › Tariffs › Steel 2002/);
await assert.rejects(act({ action: "deleteHole", holeId: econ.id }), /inside this one first/);
console.log("ok  rabbit holes nest, link back up, and search reaches every level");

// With a category first, Start here goes to something readable inside it.
const hub2 = await act({ action: "createHub", hub: { name: `Smoke Cat ${stamp}` } });
const cat = await act({ action: "createHole", hubId: hub2.id, hole: { title: "Econ policies" } });
const leaf = await act({ action: "createHole", hubId: hub2.id, hole: { title: "Rent control", parentId: cat.id } });
await act({ action: "addStep", holeId: leaf.id, step: { kind: "source", quote: "LEAF-QUOTE", who: "Someone" } });
await act({ action: "addStep", holeId: leaf.id, step: { kind: "note", text: "LEAF-NOTE" } });
const catHub = await get(`/${hub2.slug}`);
const startCard = catHub.slice(catHub.indexOf('class="start '), catHub.indexOf("</a>", catHub.indexOf('class="start ')));
assert.ok(startCard.includes(`href="/${hub2.slug}/${leaf.slug}"`), "Start here opens the readable rabbit hole");
assert.match(startCard, /inside Econ policies/);
assert.ok(!catHub.includes("Set up your hub"), "the guide goes away once the hub is readable");
await act({ action: "deleteHub", hubId: hub2.id });
console.log("ok  Start here skips a category and opens something to read");

// Leave nothing behind.
await act({ action: "deleteHub", hubId: hub.id });
console.log("ok  cleaned up");
console.log(`\nSmoke test passed (${s1.id}, ${s2.id}).`);
