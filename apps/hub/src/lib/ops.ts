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

export function normalizeDate(value: unknown): string {
  const v = clean(value, 10, "date");
  if (!v) return "";
  if (!DATE_RE.test(v)) throw new InputError("Use a date like 1961, 1961-01 or 1961-01-17", "date");
  return v;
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

/** Holes of a hub in the owner's order. Unknown or missing ids are skipped. */
export function holesOf(store: Store, hub: Hub): Hole[] {
  const byId = new Map(store.holes.filter((h) => h.hubId === hub.id).map((h) => [h.id, h]));
  const ordered: Hole[] = [];
  for (const id of hub.holeOrder) {
    const h = byId.get(id);
    if (h) {
      ordered.push(h);
      byId.delete(id);
    }
  }
  // Anything not in holeOrder (shouldn't happen) goes last, oldest first.
  return ordered.concat([...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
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

function nextColor(store: Store, hub: Hub): HoleColor {
  const used = holesOf(store, hub).map((h) => h.color);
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
  const now = env.now();
  const taken = new Set(store.holes.filter((h) => h.hubId === hubId).map((h) => h.slug));
  const hole: Hole = {
    id: env.id("hole"),
    hubId,
    slug: uniqueSlug(slugify(title), taken),
    title,
    question: clean(input.question, LIMITS.question, "question"),
    color: input.color ? checkColor(input.color) : nextColor(store, hub),
    steps: [],
    createdAt: now,
    updatedAt: now,
  };
  store.holes.push(hole);
  hub.holeOrder.push(hole.id);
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

export function deleteHole(store: Store, holeId: string): void {
  const hole = getHole(store, holeId);
  store.holes = store.holes.filter((h) => h.id !== holeId);
  const hub = store.hubs.find((h) => h.id === hole.hubId);
  if (hub) hub.holeOrder = hub.holeOrder.filter((id) => id !== holeId);
}

function moveInArray<T>(arr: T[], from: number, to: number): void {
  const target = Math.max(0, Math.min(arr.length - 1, to));
  const [item] = arr.splice(from, 1);
  arr.splice(target, 0, item as T);
}

export function moveHole(store: Store, holeId: string, toIndex: number, env: Env = defaultEnv): Hub {
  const hole = getHole(store, holeId);
  const hub = getHub(store, hole.hubId);
  // Normalize holeOrder to the visible order first.
  hub.holeOrder = holesOf(store, hub).map((h) => h.id);
  const from = hub.holeOrder.indexOf(holeId);
  moveInArray(hub.holeOrder, from, toIndex);
  hub.updatedAt = env.now();
  return hub;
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
    throw new InputError("Say where this came from: a title, who said it, where it appeared or a link", "title");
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
