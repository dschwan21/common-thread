import { describe, expect, it } from "vitest";
import {
  InputError,
  addStep,
  allHolesOf,
  ancestorsOf,
  branchStats,
  childrenOf,
  createHole,
  createHub,
  deleteHole,
  deleteStep,
  emptyStore,
  holeStats,
  holesOf,
  moveHole,
  moveStep,
  normalizeStore,
  firstReadable,
  setupProgress,
  parseLooseDate,
  siblingsOf,
  slugify,
  updateStep,
  type Env,
} from "../src/lib/ops";
import { searchHub, terms } from "../src/lib/search";
import type { Store } from "../src/lib/types";

function env(): Env {
  let t = 0;
  let i = 0;
  return {
    now: () => new Date(Date.UTC(2026, 11, 11, 12, 0, t++)).toISOString(),
    id: (p) => `${p}_${++i}`,
  };
}

const src = (quote: string, extra: Record<string, string> = {}) => ({
  kind: "source" as const,
  quote,
  title: "A title",
  ...extra,
});
const note = (text: string) => ({ kind: "note" as const, text });

function setup(): { store: Store; e: Env; hubId: string; holeId: string } {
  const store = emptyStore();
  const e = env();
  const hub = createHub(store, { name: "Derek Schwan", tagline: "Filmmaker" }, e);
  const hole = createHole(store, hub.id, { title: "Window light", question: "Why does a window flatter a face?" }, e);
  return { store, e, hubId: hub.id, holeId: hole.id };
}

describe("notes sit between sources", () => {
  it("keeps sources and notes in one ordered path", () => {
    const { store, e, holeId } = setup();
    addStep(store, holeId, src("First source."), undefined, e);
    addStep(store, holeId, src("Second source."), undefined, e);
    // A note inserted at index 1 lands between the two sources.
    addStep(store, holeId, note("Why the second one matters."), 1, e);
    addStep(store, holeId, note("Opening note."), 0, e);
    const kinds = store.holes[0]!.steps.map((s) => (s.kind === "note" ? `note:${s.text}` : `src:${s.quote}`));
    expect(kinds).toEqual(["note:Opening note.", "src:First source.", "note:Why the second one matters.", "src:Second source."]);
  });

  it("moves a note to any position, including after the last source", () => {
    const { store, e, holeId } = setup();
    const a = addStep(store, holeId, src("A"), undefined, e);
    const n = addStep(store, holeId, note("N"), undefined, e);
    addStep(store, holeId, src("B"), undefined, e);
    moveStep(store, holeId, n.id, 99, e);
    expect(store.holes[0]!.steps.map((s) => s.id).at(-1)).toBe(n.id);
    moveStep(store, holeId, n.id, 0, e);
    expect(store.holes[0]!.steps[0]!.id).toBe(n.id);
    expect(store.holes[0]!.steps[1]!.id).toBe(a.id);
  });

  it("clamps insert positions", () => {
    const { store, e, holeId } = setup();
    addStep(store, holeId, src("A"), -5, e);
    addStep(store, holeId, src("B"), 500, e);
    expect(store.holes[0]!.steps.map((s) => s.kind === "source" && s.quote)).toEqual(["A", "B"]);
  });
});

describe("the app never invents source text", () => {
  it("refuses a source with no quote", () => {
    const { store, e, holeId } = setup();
    expect(() => addStep(store, holeId, src("   "), undefined, e)).toThrow(InputError);
  });

  it("refuses a source with no origin at all", () => {
    const { store, e, holeId } = setup();
    expect(() => addStep(store, holeId, { kind: "source", quote: "Words from nowhere." }, undefined, e)).toThrow(
      /where it came from/,
    );
  });

  it("stores exactly what the author typed, trimmed", () => {
    const { store, e, holeId } = setup();
    const s = addStep(store, holeId, src("  Exact words, kept.  ", { who: "Someone" }), undefined, e);
    expect(s.kind === "source" && s.quote).toBe("Exact words, kept.");
    expect(s.kind === "source" && s.date).toBe("");
    expect(s.kind === "source" && s.url).toBe("");
  });

  it("checks dates and links instead of guessing", () => {
    const { store, e, holeId } = setup();
    expect(() => addStep(store, holeId, src("x", { date: "3/4/1961" }), undefined, e)).toThrow(/date/);
    expect(() => addStep(store, holeId, src("x", { date: "February 30 1961" }), undefined, e)).toThrow(/date/);
    expect(() => addStep(store, holeId, src("x", { url: "javascript:alert(1)" }), undefined, e)).toThrow(/http/);
    expect(() => addStep(store, holeId, src("x", { url: "example.com" }), undefined, e)).toThrow(/http/);
    const ok = addStep(store, holeId, src("x", { date: "1961-01", url: "https://example.org/a" }), undefined, e);
    expect(ok.kind === "source" && ok.date).toBe("1961-01");
  });

  it("won't turn a note into a source on edit", () => {
    const { store, e, holeId } = setup();
    const n = addStep(store, holeId, note("N"), undefined, e);
    expect(() => updateStep(store, holeId, n.id, src("now a source"), e)).toThrow(InputError);
  });

  it("keeps the step id and added date when edited", () => {
    const { store, e, holeId } = setup();
    const s = addStep(store, holeId, src("Old"), undefined, e);
    const u = updateStep(store, holeId, s.id, src("New"), e);
    expect(u.id).toBe(s.id);
    expect(u.addedAt).toBe(s.addedAt);
  });
});

describe("hubs and rabbit holes", () => {
  it("orders holes, and the first one is the owner's start", () => {
    const { store, e, hubId, holeId } = setup();
    const b = createHole(store, hubId, { title: "Lenses" }, e);
    const c = createHole(store, hubId, { title: "Lenses" }, e);
    expect(c.slug).toBe("lenses-2");
    moveHole(store, c.id, 0, e);
    const hub = store.hubs[0]!;
    expect(holesOf(store, hub).map((h) => h.id)).toEqual([c.id, holeId, b.id]);
    deleteHole(store, b.id);
    expect(hub.holeOrder).toEqual([c.id, holeId]);
  });

  it("gives each new hole its own color until they run out", () => {
    const { store, e, hubId } = setup();
    const colors = [1, 2, 3, 4, 5].map((i) => createHole(store, hubId, { title: `H${i}` }, e).color);
    expect(new Set(colors).size).toBe(5);
  });

  it("slugs are readable and avoid route names", () => {
    expect(slugify("Eisenhower’s Farewell, 1961!")).toBe("eisenhowers-farewell-1961");
    const store = emptyStore();
    expect(createHub(store, { name: "API" }).slug).toBe("api-2");
  });

  it("counts sources, notes and years", () => {
    const { store, e, holeId } = setup();
    addStep(store, holeId, src("a", { date: "1958" }), undefined, e);
    addStep(store, holeId, note("n"), undefined, e);
    addStep(store, holeId, src("b", { date: "1961-01-17" }), undefined, e);
    const st = holeStats(store.holes[0]!);
    expect(st.sources).toBe(2);
    expect(st.notes).toBe(1);
    expect(st.years).toEqual(["1958", "1961"]);
  });

  it("deleting a step removes only that step", () => {
    const { store, e, holeId } = setup();
    const a = addStep(store, holeId, src("A"), undefined, e);
    addStep(store, holeId, note("N"), undefined, e);
    deleteStep(store, holeId, a.id, e);
    expect(store.holes[0]!.steps.map((s) => s.kind)).toEqual(["note"]);
  });
});

describe("search returns only what the author wrote", () => {
  it("finds quotes, notes and titles with the words marked", () => {
    const { store, e, holeId } = setup();
    addStep(store, holeId, src("A window is an area that tells the truth about its size.", { who: "Sallow" }), undefined, e);
    addStep(store, holeId, note("Distance is the whole lesson here."), undefined, e);
    const hub = store.hubs[0]!;
    const hits = searchHub(store, hub, "window");
    expect(hits.length).toBeGreaterThan(0);
    const marked = hits.flatMap((h) => h.segments.filter((s) => s.hit).map((s) => s.text.toLowerCase()));
    expect(marked.every((m) => m.startsWith("window"))).toBe(true);
    const noteHits = searchHub(store, hub, "distance");
    expect(noteHits[0]!.field).toBe("note");
  });

  it("ranks results with every term above partial ones", () => {
    const { store, e, holeId } = setup();
    addStep(store, holeId, src("Light falls off with distance.", { title: "One" }), undefined, e);
    addStep(store, holeId, src("Light from a window.", { title: "Two" }), undefined, e);
    const hits = searchHub(store, store.hubs[0]!, "window light");
    // The rabbit hole itself is titled "Window light", so it comes first.
    expect(hits[0]!.step).toBeNull();
    const steps = hits.filter((h) => h.step);
    expect(steps[0]!.step!.kind === "source" && steps[0]!.step!.title).toBe("Two");
  });

  it("returns nothing for stop words or unknown words, and never invents text", () => {
    const { store, e, holeId } = setup();
    addStep(store, holeId, src("Light falls off.", { title: "One" }), undefined, e);
    expect(terms("the and of")).toEqual([]);
    expect(searchHub(store, store.hubs[0]!, "the")).toEqual([]);
    expect(searchHub(store, store.hubs[0]!, "zeppelin")).toEqual([]);
  });
});

describe("rabbit holes inside rabbit holes", () => {
  function build() {
    const store = emptyStore();
    const e = env();
    const hub = createHub(store, { name: "Derek" }, e);
    const econ = createHole(store, hub.id, { title: "Econ policies" }, e);
    const other = createHole(store, hub.id, { title: "Film" }, e);
    const price = createHole(store, hub.id, { title: "Price control", parentId: econ.id }, e);
    const rent = createHole(store, hub.id, { title: "Rent control", parentId: econ.id }, e);
    const tariffs = createHole(store, hub.id, { title: "Tariffs", parentId: econ.id }, e);
    const steel = createHole(store, hub.id, { title: "Steel tariffs of 2002", parentId: tariffs.id }, e);
    return { store, e, hub, econ, other, price, rent, tariffs, steel };
  }

  it("keeps children off the hub and in their parent, in order", () => {
    const { store, hub, econ, other, price, rent, tariffs, steel } = build();
    expect(holesOf(store, hub).map((h) => h.title)).toEqual(["Econ policies", "Film"]);
    expect(childrenOf(store, econ).map((h) => h.id)).toEqual([price.id, rent.id, tariffs.id]);
    expect(childrenOf(store, tariffs).map((h) => h.id)).toEqual([steel.id]);
    expect(childrenOf(store, other)).toEqual([]);
    expect(allHolesOf(store, hub).map((h) => h.title)).toEqual([
      "Econ policies",
      "Price control",
      "Rent control",
      "Tariffs",
      "Steel tariffs of 2002",
      "Film",
    ]);
  });

  it("knows the chain back up to the hub", () => {
    const { store, econ, tariffs, steel } = build();
    expect(ancestorsOf(store, steel).map((h) => h.id)).toEqual([econ.id, tariffs.id]);
    expect(ancestorsOf(store, econ)).toEqual([]);
  });

  it("reorders a rabbit hole only among the ones beside it", () => {
    const { store, e, hub, econ, price, rent, tariffs } = build();
    moveHole(store, tariffs.id, 0, e);
    expect(childrenOf(store, econ).map((h) => h.id)).toEqual([tariffs.id, price.id, rent.id]);
    expect(siblingsOf(store, rent).map((h) => h.id)).toEqual([tariffs.id, price.id, rent.id]);
    expect(holesOf(store, hub).map((h) => h.title)).toEqual(["Econ policies", "Film"]);
  });

  it("won't delete a rabbit hole that still has rabbit holes inside", () => {
    const { store, econ, tariffs, steel } = build();
    expect(() => deleteHole(store, econ.id)).toThrow(InputError);
    expect(() => deleteHole(store, tariffs.id)).toThrow(InputError);
    deleteHole(store, steel.id);
    expect(childrenOf(store, tariffs)).toEqual([]);
    deleteHole(store, tariffs.id);
    expect(childrenOf(store, econ).map((h) => h.title)).toEqual(["Price control", "Rent control"]);
  });

  it("refuses a parent from another hub", () => {
    const { store, e, econ } = build();
    const hub2 = createHub(store, { name: "Someone else" }, e);
    expect(() => createHole(store, hub2.id, { title: "Sneaky", parentId: econ.id }, e)).toThrow(InputError);
  });

  it("finds sources at any depth and counts the whole branch", () => {
    const { store, e, hub, econ, steel, rent } = build();
    addStep(store, steel.id, src("Safeguard tariffs on imported steel.", { date: "2002-03-05" }), undefined, e);
    addStep(store, rent.id, src("Rents were frozen at their 1943 level.", { date: "1943" }), undefined, e);
    addStep(store, econ.id, note("An overview."), undefined, e);
    const hits = searchHub(store, hub, "steel");
    expect(hits.some((h) => h.hole.id === steel.id && h.step)).toBe(true);
    const b = branchStats(store, econ);
    expect(b).toEqual({ inside: 4, sources: 2, years: ["1943", "2002"] });
  });

  it("upgrades a store saved before nesting existed", () => {
    const { store, hubId, holeId } = setup();
    const old = JSON.parse(JSON.stringify(store));
    delete old.holes[0].parentId;
    delete old.holes[0].childOrder;
    const fixed = normalizeStore(old);
    expect(fixed.holes[0]).toMatchObject({ id: holeId, parentId: null, childOrder: [] });
    expect(holesOf(fixed, fixed.hubs.find((h: { id: string }) => h.id === hubId)!).map((h) => h.id)).toEqual([holeId]);
  });
});

describe("dates are written the way people write them", () => {
  it.each([
    ["1961", "1961"],
    ["2018", "2018"],
    ["March 2018", "2018-03"],
    ["mar 2018", "2018-03"],
    ["Jan 17, 1961", "1961-01-17"],
    ["January 17th, 1961", "1961-01-17"],
    ["17 January 1961", "1961-01-17"],
    ["3/2018", "2018-03"],
    ["1961-01-17", "1961-01-17"],
    ["1961/1/7", "1961-01-07"],
    ["Sept. 12, 1962", "1962-09-12"],
  ])("reads %s as %s", (input, out) => {
    expect(parseLooseDate(input)).toBe(out);
  });

  it.each(["3/4/1961", "yesterday", "February 30 1961", "13/1961", "Smarch 1961"])("refuses %s", (input) => {
    expect(parseLooseDate(input)).toBeNull();
  });
});

describe("getting a new hub started", () => {
  it("tracks the three steps and points at the right rabbit hole", () => {
    const store = emptyStore();
    const e = env();
    const hub = createHub(store, { name: "New person" }, e);
    let p = setupProgress(store, hub);
    expect(p).toMatchObject({ hasHole: false, hasSource: false, hasNote: false, hasWelcome: false, done: false });
    expect(p.target).toBeUndefined();

    const econ = createHole(store, hub.id, { title: "Econ policies" }, e);
    const rent = createHole(store, hub.id, { title: "Rent control", parentId: econ.id }, e);
    p = setupProgress(store, hub);
    expect(p.hasHole).toBe(true);
    // A category with rabbit holes inside isn't where the first source goes.
    expect(p.target?.id).toBe(rent.id);

    addStep(store, rent.id, src("Words."), undefined, e);
    addStep(store, rent.id, note("Why."), undefined, e);
    p = setupProgress(store, hub);
    expect(p.done).toBe(true);
  });

  it("starts readers at the first thing there is to read, however deep", () => {
    const store = emptyStore();
    const e = env();
    const hub = createHub(store, { name: "Reader" }, e);
    const econ = createHole(store, hub.id, { title: "Econ policies" }, e);
    createHole(store, hub.id, { title: "Price control", parentId: econ.id }, e);
    const tariffs = createHole(store, hub.id, { title: "Tariffs", parentId: econ.id }, e);
    const film = createHole(store, hub.id, { title: "Film" }, e);
    expect(firstReadable(store, hub)).toBeUndefined();
    addStep(store, film.id, src("Later."), undefined, e);
    addStep(store, tariffs.id, src("Earlier in the owner's order."), undefined, e);
    expect(firstReadable(store, hub)?.id).toBe(tariffs.id);
  });
});
