/**
 * The whole model, on purpose small:
 *
 *   Hub (a person's home page)
 *     -> Rabbit holes (ordered; each one is a question worth following)
 *          -> Steps (ordered; a step is either a SOURCE or a NOTE)
 *
 * Notes are steps, so an author's voice sits exactly where they put it:
 * between two sources, before the first, after the last.
 *
 * Every word inside a source's `quote` and `context` fields is typed or pasted
 * by the author. The app never writes source text, never summarizes, and never
 * invents a date, a speaker or a link.
 */

export const SOURCE_TYPES = [
  "article",
  "book",
  "speech",
  "video",
  "audio",
  "record",
  "letter",
  "post",
  "image",
  "other",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  article: "Article",
  book: "Book",
  speech: "Speech",
  video: "Video",
  audio: "Audio",
  record: "Public record",
  letter: "Letter",
  post: "Post",
  image: "Image",
  other: "Source",
};

export const HOLE_COLORS = ["indigo", "teal", "amber", "rose", "violet", "green"] as const;
export type HoleColor = (typeof HOLE_COLORS)[number];

export interface SourceStep {
  id: string;
  kind: "source";
  type: SourceType;
  /** The exact words the reader should see. Author-supplied, never generated. */
  quote: string;
  /** Title of the work (article headline, book title, speech name). */
  title: string;
  /** Who said or wrote it. */
  who: string;
  /** Where it appeared (publication, archive, channel). */
  where: string;
  /** Page, paragraph, timestamp or section. */
  locator: string;
  /** "YYYY", "YYYY-MM" or "YYYY-MM-DD"; empty when the author doesn't know. */
  date: string;
  /** Link to the original, when there is one. */
  url: string;
  /** Optional surrounding text, also author-supplied. */
  contextBefore: string;
  contextAfter: string;
  addedAt: string;
}

export interface NoteStep {
  id: string;
  kind: "note";
  text: string;
  addedAt: string;
}

export type Step = SourceStep | NoteStep;

export interface Hole {
  id: string;
  hubId: string;
  slug: string;
  title: string;
  /** The question this rabbit hole follows. Shown on its door. */
  question: string;
  color: HoleColor;
  steps: Step[];
  /** The rabbit hole this one sits inside, or null for one that opens off the hub. */
  parentId: string | null;
  /** Rabbit holes inside this one, in the owner's order. */
  childOrder: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Hub {
  id: string;
  slug: string;
  /** The person whose hub this is. Notes are signed with this name. */
  name: string;
  /** One line: who they are. */
  tagline: string;
  /** A short welcome in their own voice. */
  intro: string;
  /** Ids of the rabbit holes that open off the hub, in the owner's order. The first is "Start here". */
  holeOrder: string[];
  /** True for the bundled example hub, so the UI can label it as one. */
  example: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Store {
  version: 1;
  hubs: Hub[];
  holes: Hole[];
}

/* ---------- inputs ---------- */

export interface HubInput {
  name: string;
  tagline?: string;
  intro?: string;
}

export interface HoleInput {
  title: string;
  /** Put the new rabbit hole inside this one. Only used when creating. */
  parentId?: string | null;
  question?: string;
  color?: HoleColor;
}

export interface SourceInput {
  kind: "source";
  type?: SourceType;
  quote: string;
  title?: string;
  who?: string;
  where?: string;
  locator?: string;
  date?: string;
  url?: string;
  contextBefore?: string;
  contextAfter?: string;
}

export interface NoteInput {
  kind: "note";
  text: string;
}

export type StepInput = SourceInput | NoteInput;
