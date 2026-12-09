import {
  SUBJECT_COLOR_PALETTE,
  type EntryKind,
  type SubjectColorToken,
} from "@common-thread/schema";

/**
 * Principle 2: Three voices, never blended.
 */
export const VOICE_TYPOGRAPHY = {
  source: {
    fontFamily: "'Gelasio', Georgia, serif",
    label: "Primary Source",
    cssVar: "--font-source",
  },
  author: {
    fontFamily: "'Fira Sans', system-ui, -apple-system, sans-serif",
    label: "Author Note",
    cssVar: "--font-author",
  },
  machine: {
    fontFamily: "'Fira Mono', ui-monospace, SFMono-Regular, monospace",
    label: "System / Reader",
    cssVar: "--font-machine",
  },
} as const;

/**
 * Principle 3: Shape = Type (plain-language key beside first-use symbols).
 */
export const ENTRY_KIND_SHAPES: Record<
  EntryKind,
  { shape: string; glyph: string; label: string; description: string }
> = {
  interview: { shape: "speech-bubble", glyph: "◐", label: "Interview", description: "On-the-record Q&A or broadcast interview" },
  video: { shape: "play-triangle", glyph: "▶", label: "Video", description: "Timestamped video clip or forum recording" },
  record: { shape: "seal-diamond", glyph: "◆", label: "Official Record", description: "Roll-call vote, filing, or legislative record" },
  book: { shape: "book-rect", glyph: "▮", label: "Book Excerpt", description: "Bounded excerpt with page reference" },
  article: { shape: "column-square", glyph: "■", label: "Article", description: "Journalism or scholarly excerpt with canonical link" },
  image: { shape: "frame-box", glyph: "▣", label: "Image / Exhibit", description: "Chart, photograph, or visual exhibit" },
  document: { shape: "page-hexagon", glyph: "⬡", label: "Document", description: "Ordinance, brief, memo, or primer" },
  audio: { shape: "wave-circle", glyph: "◉", label: "Audio", description: "Hearing audio or spoken recording" },
};

/**
 * Principle 6: Serious, but inviting — dark luminous graph surfaces & light typographic reading surfaces.
 */
export const SURFACE_TOKENS = {
  graphDark: {
    bg: "#0B101B",
    surface: "#121A2B",
    border: "#22304C",
    text: "#EDF2F9",
    muted: "#94A3B8",
  },
  readingLight: {
    bg: "#FAF8F4",
    surface: "#FFFFFF",
    border: "#E5E0D5",
    text: "#18181B",
    muted: "#57534E",
  },
  readingDark: {
    bg: "#11141B",
    surface: "#171C26",
    border: "#283142",
    text: "#F1F5F9",
    muted: "#94A3B8",
  },
} as const;

export function getSubjectColor(token: SubjectColorToken) {
  return SUBJECT_COLOR_PALETTE[token];
}
