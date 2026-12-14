import {
  HOLE_COLORS,
  SOURCE_TYPES,
  type Hole,
  type HoleColor,
  type HoleInput,
  type Hub,
  type HubInput,
  type NoteStep,
  type SourceStep,
  type SourceType,
  type Step,
  type StepInput,
  type Store,
} from "./types";

/**
 * Pure operations on the store. Each one mutates the store object it is given
 * and returns what it created or changed. File IO lives in store.ts.
 */

export class InputError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = "InputError";
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}

export interface Env {
  now: () => string;
  id: (prefix: string) => string;
}

let counter = 0;
export const defaultEnv: Env = {
  now: () => new Date().toISOString(),
  id: (prefix) =>
    `${prefix}_${Date.now().toString(36)}${(counter++ % 1296).toString(36).padStart(2, "0")}${Math.random()
      .toString(36)
      .slice(2, 6)}`,
};

export function emptyStore(): Store {
  return { version: 1, hubs: [], holes: [] };
}

/**
 * Bring a store saved by an older version up to date. Rabbit holes saved
 * before nesting existed open off the hub and have nothing inside them.
 * Safe to run more than once.
 */
export function normalizeStore(store: Store): Store {
  for (const h of store.holes) {
    if (h.parentId === undefined) h.parentId = null;
    if (!Array.isArray(h.childOrder)) h.childOrder = [];
  }
  return store;
}

/* ---------- text helpers ---------- */

const LIMITS = {
  name: 80,
  tagline: 160,
  intro: 1200,
  title: 160,
  question: 240,
  quote: 4000,
  context: 4000,
  note: 4000,
  short: 200,
  url: 2000,
};

function clean(value: unknown, max: number, field: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new InputError(`${field} must be text`, field);
  const v = value.replace(/\r\n/g, "\n").trim();
  if (v.length > max) throw new InputError(`${field} is too long (max ${max} characters)`, field);
  return v;
}

export function slugify(text: string): string {
  const s = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return s || "untitled";
}

function uniqueSlug(base: string, taken: Set<string>): string {
  // "edit" and "api" collide with routes or controls.
  const reserved = new Set(["api", "edit", "new", "search", "_next"]);
  let slug = base;
  let n = 2;
  while (taken.has(slug) || reserved.has(slug)) slug = `${base}-${n++}`;
  return slug;
}

const DATE_RE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function build(year: number, month?: number, day?: number): string | null {
  if (year < 1 || year > 9999) return null;
  if (month === undefined) return String(year).padStart(4, "0");
  if (month < 1 || month > 12) return null;
  if (day === undefined) return `${String(year).padStart(4, "0")}-${pad(month)}`;
  if (day < 1 || day > daysIn(year, month)) return null;
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
}

/**
 * Turn the way people write dates into 1961, 1961-01 or 1961-01-17.
 * Takes "1961", "January 1961", "Jan 17, 1961", "17 January 1961",
 * "1/1961" and "1961-01-17". Day-first or month-first numbers like 3/4/1961
 * are refused, because they're ambiguous.
 */
export function parseLooseDate(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  if (DATE_RE.test(t)) return t;
  let m: RegExpMatchArray | null;
  // 1961-1-7 or 1961/01/07
  if ((m = t.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/))) return build(+m[1]!, +m[2]!, m[3] ? +m[3] : undefined);
  // 1/1961 or 01-1961
  if ((m = t.match(/^(\d{1,2})[-/](\d{4})$/))) return build(+m[2]!, +m[1]!);
  // January 1961, Jan 17 1961
  if ((m = t.match(/^([a-z]+) (?:(\d{1,2}) )?(\d{4})$/)) && MONTHS[m[1]!]) return build(+m[3]!, MONTHS[m[1]!], m[2] ? +m[2] : undefined);
  // 17 January 1961
  if ((m = t.match(/^(\d{1,2}) ([a-z]+) (\d{4})$/)) && MONTHS[m[2]!]) return build(+m[3]!, MONTHS[m[2]!], +m[1]!);
  return null;
}

export function normalizeDate(value: unknown): string {
  const v = clean(value, 40, "date");
  if (!v) return "";
  const d = parseLooseDate(v);
  if (!d) throw new InputError("Write the date like 1961, March 1961 or 17 March 1961", "date");
  return d;
}

export function normalizeUrl(value: unknown): string {
  const v = clean(value, LIMITS.url, "url");
  if (!v) return "";
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new InputError("The link must be a full web address starting with http:// or https://", "url");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new InputError("The link must start with http:// or https://", "url");
  }
  return u.toString();
}

/* ---------- lookups ---------- */

export function getHub(store: Store, hubId: string): Hub {
  const hub = store.hubs.find((h) => h.id === hubId);
  if (!hub) throw new NotFoundError("Hub");
  return hub;
}

export function getHubBySlug(store: Store, slug: string): Hub | undefined {
  return store.hubs.find((h) => h.slug === slug);
}

export function getHole(store: Store, holeId: string): Hole {
  const hole = store.holes.find((h) => h.id === holeId);
  if (!hole) throw new NotFoundError("Rabbit hole");
  return hole;
}

function ordered(holes: Hole[], order: string[]): Hole[] {
  const byId = new Map(holes.map((h) => [h.id, h]));
  const out: Hole[] = [];
  for (const id of order) {
    const h = byId.get(id);
    if (h) {
      out.push(h);
      byId.delete(id);
    }
  }
  // Anything missing from the order (shouldn't happen) goes last, oldest first.
  return out.concat([...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
}

/** The rabbit holes that open off the hub itself, in the owner's order. */
export function holesOf(store: Store, hub: Hub): Hole[] {
  return ordered(
    store.holes.filter((h) => h.hubId === hub.id && !h.parentId),
    hub.holeOrder,
  );
}

/** The rabbit holes inside this one, in the owner's order. */
export function childrenOf(store: Store, hole: Hole): Hole[] {
  return ordered(
    store.holes.filter((h) => h.parentId === hole.id),
    hole.childOrder ?? [],
  );
}

/** Every rabbit hole in the hub, each followed by the ones inside it. */
export function allHolesOf(store: Store, hub: Hub): Hole[] {
  const out: Hole[] = [];
  const seen = new Set<string>();
  const walk = (list: Hole[]) => {
    for (const h of list) {
      if (seen.has(h.id)) continue;
      seen.add(h.id);
      out.push(h);
      walk(childrenOf(store, h));
    }
  };
  walk(holesOf(store, hub));
  return out;
}

/** The chain of rabbit holes above this one, outermost first. */
export function ancestorsOf(store: Store, hole: Hole): Hole[] {
  const chain: Hole[] = [];
  const seen = new Set<string>([hole.id]);
  let cur = hole.parentId ? store.holes.find((h) => h.id === hole.parentId) : undefined;
  while (cur && !seen.has(cur.id)) {
    chain.unshift(cur);
    seen.add(cur.id);
    cur = cur.parentId ? store.holes.find((h) => h.id === cur!.parentId) : undefined;
  }
  return chain;
}

/** The rabbit holes at the same level as this one, itself included, in order. */
export function siblingsOf(store: Store, hole: Hole): Hole[] {
  const parent = hole.parentId ? store.holes.find((h) => h.id === hole.parentId) : undefined;
  if (parent) return childrenOf(store, parent);
  const hub = getHub(store, hole.hubId);
  return holesOf(store, hub);
}

/** This rabbit hole and everything inside it, at any depth. */
export function subtreeOf(store: Store, hole: Hole): Hole[] {
  const out: Hole[] = [];
  const seen = new Set<string>();
  const walk = (h: Hole) => {
    if (seen.has(h.id)) return;
    seen.add(h.id);
    out.push(h);
    for (const c of childrenOf(store, h)) walk(c);
  };
  walk(hole);
  return out;
}

export function getHoleBySlug(store: Store, hub: Hub, slug: string): Hole | undefined {
  return store.holes.find((h) => h.hubId === hub.id && h.slug === slug);
}

/* ---------- hubs ---------- */

export function createHub(store: Store, input: HubInput, env: Env = defaultEnv): Hub {
  const name = clean(input.name, LIMITS.name, "name");
  if (!name) throw new InputError("Give the hub a name", "name");
  const now = env.now();
  const hub: Hub = {
    id: env.id("hub"),
    slug: uniqueSlug(slugify(name), new Set(store.hubs.map((h) => h.slug))),
    name,
    tagline: clean(input.tagline, LIMITS.tagline, "tagline"),
    intro: clean(input.intro, LIMITS.intro, "intro"),
    holeOrder: [],
    example: false,
    createdAt: now,
    updatedAt: now,
  };
  store.hubs.push(hub);
  return hub;
}

export function updateHub(store: Store, hubId: string, input: Partial<HubInput>, env: Env = defaultEnv): Hub {
  const hub = getHub(store, hubId);
  if (input.name !== undefined) {
    const name = clean(input.name, LIMITS.name, "name");
    if (!name) throw new InputError("Give the hub a name", "name");
    hub.name = name;
  }
  if (input.tagline !== undefined) hub.tagline = clean(input.tagline, LIMITS.tagline, "tagline");
  if (input.intro !== undefined) hub.intro = clean(input.intro, LIMITS.intro, "intro");
  hub.updatedAt = env.now();
  return hub;
}

export function deleteHub(store: Store, hubId: string): void {
  getHub(store, hubId);
  store.hubs = store.hubs.filter((h) => h.id !== hubId);
  store.holes = store.holes.filter((h) => h.hubId !== hubId);
}

/* ---------- rabbit holes ---------- */

function nextColor(siblings: Hole[]): HoleColor {
  const used = siblings.map((h) => h.color);
  for (const c of HOLE_COLORS) if (!used.includes(c)) return c;
  return HOLE_COLORS[used.length % HOLE_COLORS.length]!;
}

function checkColor(value: unknown): HoleColor {
  if (typeof value === "string" && (HOLE_COLORS as readonly string[]).includes(value)) return value as HoleColor;
  throw new InputError("Unknown color", "color");
}

export function createHole(store: Store, hubId: string, input: HoleInput, env: Env = defaultEnv): Hole {
  const hub = getHub(store, hubId);
  const title = clean(input.title, LIMITS.title, "title");
  if (!title) throw new InputError("Give the rabbit hole a title", "title");
  let parent: Hole | undefined;
  if (input.parentId) {
    parent = getHole(store, input.parentId);
    if (parent.hubId !== hubId) throw new InputError("That rabbit hole belongs to another hub", "parentId");
  }
  const siblings = parent ? childrenOf(store, parent) : holesOf(store, hub);
  const now = env.now();
  const taken = new Set(store.holes.filter((h) => h.hubId === hubId).map((h) => h.slug));
  const hole: Hole = {
    id: env.id("hole"),
    hubId,
    slug: uniqueSlug(slugify(title), taken),
    title,
    question: clean(input.question, LIMITS.question, "question"),
    color: input.color ? checkColor(input.color) : nextColor(siblings),
    steps: [],
    parentId: parent ? parent.id : null,
    childOrder: [],
    createdAt: now,
    updatedAt: now,
  };
  store.holes.push(hole);
  if (parent) {
    parent.childOrder = [...childrenOf(store, parent).filter((h) => h.id !== hole.id).map((h) => h.id), hole.id];
    parent.updatedAt = now;
  } else {
    hub.holeOrder.push(hole.id);
  }
  hub.updatedAt = now;
  return hole;
}

export function updateHole(
  store: Store,
  holeId: string,
  input: Partial<HoleInput>,
  env: Env = defaultEnv,
): Hole {
  const hole = getHole(store, holeId);
  if (input.title !== undefined) {
    const title = clean(input.title, LIMITS.title, "title");
    if (!title) throw new InputError("Give the rabbit hole a title", "title");
    hole.title = title;
  }
  if (input.question !== undefined) hole.question = clean(input.question, LIMITS.question, "question");
  if (input.color !== undefined) hole.color = checkColor(input.color);
  hole.updatedAt = env.now();
  return hole;
}

/**
 * Remove a rabbit hole. One that still has rabbit holes inside it is refused,
 * so nobody loses a whole branch with one click.
 */
export function deleteHole(store: Store, holeId: string): void {
  const hole = getHole(store, holeId);
  if (childrenOf(store, hole).length > 0) {
    throw new InputError("Remove or empty the rabbit holes inside this one first", "holeId");
  }
  store.holes = store.holes.filter((h) => h.id !== holeId);
  const hub = store.hubs.find((h) => h.id === hole.hubId);
  if (hub) hub.holeOrder = hub.holeOrder.filter((id) => id !== holeId);
  const parent = hole.parentId ? store.holes.find((h) => h.id === hole.parentId) : undefined;
  if (parent) parent.childOrder = parent.childOrder.filter((id) => id !== holeId);
}

function moveInArray<T>(arr: T[], from: number, to: number): void {
  const target = Math.max(0, Math.min(arr.length - 1, to));
  const [item] = arr.splice(from, 1);
  arr.splice(target, 0, item as T);
}

/** Move a rabbit hole among the ones at its own level. */
export function moveHole(store: Store, holeId: string, toIndex: number, env: Env = defaultEnv): Hole[] {
  const hole = getHole(store, holeId);
  const hub = getHub(store, hole.hubId);
  const parent = hole.parentId ? store.holes.find((h) => h.id === hole.parentId) : undefined;
  // Normalize the order to what's shown first.
  const order = (parent ? childrenOf(store, parent) : holesOf(store, hub)).map((h) => h.id);
  moveInArray(order, order.indexOf(holeId), Math.trunc(toIndex));
  if (parent) {
    parent.childOrder = order;
    parent.updatedAt = env.now();
  } else {
    hub.holeOrder = order;
  }
  hub.updatedAt = env.now();
  return siblingsOf(store, hole);
}

/* ---------- steps ---------- */

function checkType(value: unknown): SourceType {
  if (value === undefined || value === null || value === "") return "other";
  if (typeof value === "string" && (SOURCE_TYPES as readonly string[]).includes(value)) return value as SourceType;
  throw new InputError("Unknown kind of source", "type");
}

function buildSource(input: Record<string, unknown>, id: string, addedAt: string): SourceStep {
  const quote = clean(input.quote, LIMITS.quote, "quote");
  if (!quote) {
    throw new InputError("Paste the exact words you want readers to see", "quote");
  }
  const step: SourceStep = {
    id,
    kind: "source",
    type: checkType(input.type),
    quote,
    title: clean(input.title, LIMITS.title, "title"),
    who: clean(input.who, LIMITS.short, "who"),
    where: clean(input.where, LIMITS.short, "where"),
    locator: clean(input.locator, LIMITS.short, "locator"),
    date: normalizeDate(input.date),
    url: normalizeUrl(input.url),
    contextBefore: clean(input.contextBefore, LIMITS.context, "contextBefore"),
    contextAfter: clean(input.contextAfter, LIMITS.context, "contextAfter"),
    addedAt,
  };
  if (!step.title && !step.who && !step.where && !step.url) {
    throw new InputError("Add who said it, a title or a link, so readers know where it came from", "title");
  }
  return step;
}

function buildNote(input: Record<string, unknown>, id: string, addedAt: string): NoteStep {
  const text = clean(input.text, LIMITS.note, "text");
  if (!text) throw new InputError("Write the note first", "text");
  return { id, kind: "note", text, addedAt };
}

function buildStep(input: StepInput, id: string, addedAt: string): Step {
  const raw = input as unknown as Record<string, unknown>;
  if (input.kind === "source") return buildSource(raw, id, addedAt);
  if (input.kind === "note") return buildNote(raw, id, addedAt);
  throw new InputError("A step is either a source or a note", "kind");
}

/**
 * Insert a step at `index` (0 = first). Omit index to add at the end.
 */
export function addStep(
  store: Store,
  holeId: string,
  input: StepInput,
  index?: number,
  env: Env = defaultEnv,
): Step {
  const hole = getHole(store, holeId);
  const now = env.now();
  const step = buildStep(input, env.id(input.kind === "note" ? "note" : "src"), now);
  const at = index === undefined || !Number.isFinite(index) ? hole.steps.length : Math.max(0, Math.min(hole.steps.length, Math.trunc(index)));
  hole.steps.splice(at, 0, step);
  hole.updatedAt = now;
  return step;
}

function findStep(hole: Hole, stepId: string): number {
  const i = hole.steps.findIndex((s) => s.id === stepId);
  if (i < 0) throw new NotFoundError("Step");
  return i;
}

/** Replace a step's fields. The kind and the date it was added stay the same. */
export function updateStep(
  store: Store,
  holeId: string,
  stepId: string,
  input: StepInput,
  env: Env = defaultEnv,
): Step {
  const hole = getHole(store, holeId);
  const i = findStep(hole, stepId);
  const old = hole.steps[i]!;
  if (input.kind !== old.kind) throw new InputError("A source can't become a note, or the other way round", "kind");
  const step = buildStep(input, old.id, old.addedAt);
  hole.steps[i] = step;
  hole.updatedAt = env.now();
  return step;
}

export function deleteStep(store: Store, holeId: string, stepId: string, env: Env = defaultEnv): void {
  const hole = getHole(store, holeId);
  const i = findStep(hole, stepId);
  hole.steps.splice(i, 1);
  hole.updatedAt = env.now();
}

export function moveStep(store: Store, holeId: string, stepId: string, toIndex: number, env: Env = defaultEnv): Hole {
  const hole = getHole(store, holeId);
  const from = findStep(hole, stepId);
  moveInArray(hole.steps, from, Math.trunc(toIndex));
  hole.updatedAt = env.now();
  return hole;
}

/* ---------- derived facts for display ---------- */

export interface HoleStats {
  sources: number;
  notes: number;
  minutes: number;
  updatedAt: string;
  years: [string, string] | null;
}

function words(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function holeStats(hole: Hole): HoleStats {
  let sources = 0;
  let notes = 0;
  let w = 0;
  const years: string[] = [];
  for (const s of hole.steps) {
    if (s.kind === "source") {
      sources++;
      w += words(s.quote) + words(s.title) + 6;
      if (s.date) years.push(s.date.slice(0, 4));
    } else {
      notes++;
      w += words(s.text);
    }
  }
  years.sort();
  return {
    sources,
    notes,
    minutes: Math.max(1, Math.round(w / 220)),
    updatedAt: hole.updatedAt,
    years: years.length ? [years[0]!, years[years.length - 1]!] : null,
  };
}

export interface BranchStats {
  /** Rabbit holes inside, at any depth. */
  inside: number;
  /** Sources here and in every rabbit hole inside. */
  sources: number;
  years: [string, string] | null;
}

/** Totals for a rabbit hole and everything inside it. */
export function branchStats(store: Store, hole: Hole): BranchStats {
  const all = subtreeOf(store, hole);
  let sources = 0;
  const years: string[] = [];
  for (const h of all) {
    const st = holeStats(h);
    sources += st.sources;
    if (st.years) years.push(...st.years);
  }
  years.sort();
  return {
    inside: all.length - 1,
    sources,
    years: years.length ? [years[0]!, years[years.length - 1]!] : null,
  };
}

export interface SetupProgress {
  hasHole: boolean;
  hasSource: boolean;
  hasNote: boolean;
  hasWelcome: boolean;
  /** The first three steps are what make a hub readable. */
  done: boolean;
  /** Where the next source or note should go: the first rabbit hole that has a path, or the first one at all. */
  target: Hole | undefined;
}

/** How far a new hub has got, for the getting-started guide. */
export function setupProgress(store: Store, hub: Hub): SetupProgress {
  const all = allHolesOf(store, hub);
  const steps = all.flatMap((h) => h.steps);
  const hasHole = all.length > 0;
  const hasSource = steps.some((s) => s.kind === "source");
  const hasNote = steps.some((s) => s.kind === "note");
  const leaf = all.find((h) => h.steps.length > 0) ?? all.find((h) => childrenOf(store, h).length === 0) ?? all[0];
  return {
    hasHole,
    hasSource,
    hasNote,
    hasWelcome: Boolean(hub.tagline || hub.intro),
    done: hasHole && hasSource && hasNote,
    target: leaf,
  };
}

/** The first rabbit hole, in reading order at any depth, that has something to read. */
export function firstReadable(store: Store, hub: Hub): Hole | undefined {
  return allHolesOf(store, hub).find((h) => h.steps.length > 0);
}

