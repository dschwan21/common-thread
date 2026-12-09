import type { SubjectColorToken } from "@common-thread/schema";
import type { GraphTheme, StarPoint } from "./types.js";

export interface GraphPalette {
  surfaceBgCss: string;
  bgInner: string;
  bgOuter: string;
  panelBg: string;
  panelBorder: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  line: string;
  orbitRing: string;
  labelHalo: string;
  hubFill: string;
  hubStroke: string;
  hubGlow: string;
  portalOuterStroke: string;
  portalInnerStroke: string;
  portalFill: string;
  currentThreadFill: string;
  currentThreadInk: string;
  draftRing: string;
  compareStroke: string;
  compareMarkerFill: string;
  selectionRing: string;
  matchGlow: string;
  matchGlowAlpha: string;
  matchPillBg: string;
  matchPillInk: string;
  subjects: Record<SubjectColorToken, string>;
}

/**
 * Exact Section 6 visual tokens for dark luminous graph surfaces and light reading/graph mode.
 */
export const GRAPH_PALETTES: Record<GraphTheme, GraphPalette> = {
  dark: {
    surfaceBgCss: "radial-gradient(circle at 50% 45%, #18253D 0%, #070A11 100%)",
    bgInner: "#18253D",
    bgOuter: "#070A11",
    panelBg: "rgba(18, 26, 43, 0.72)",
    panelBorder: "rgba(255, 255, 255, 0.12)",
    ink: "#EAF0FA",
    inkMuted: "#9AA6BC",
    inkFaint: "#6C788F",
    line: "rgba(255, 255, 255, 0.12)",
    orbitRing: "rgba(234, 240, 250, 0.08)",
    labelHalo: "rgba(7, 10, 17, 0.90)",
    hubFill: "#142038",
    hubStroke: "#EAF0FA",
    hubGlow: "rgba(138, 180, 248, 0.32)",
    portalOuterStroke: "#8EC5FF",
    portalInnerStroke: "#EAF0FA",
    portalFill: "#12213A",
    currentThreadFill: "#EAF0FA",
    currentThreadInk: "#0B101B",
    draftRing: "rgba(234, 240, 250, 0.65)",
    compareStroke: "#FFD36B",
    compareMarkerFill: "#18253D",
    selectionRing: "#EAF0FA",
    matchGlow: "#FFD36B",
    matchGlowAlpha: "rgba(255, 211, 107, 0.42)",
    matchPillBg: "#FFD36B",
    matchPillInk: "#14161C",
    subjects: {
      "subject-red": "#FF7A5C",
      "subject-gold": "#F4BE55",
      "subject-blue": "#6AA8FF",
      "subject-green": "#4FD1A1",
      "subject-violet": "#A590FF",
      "subject-teal": "#4DD3DB",
    },
  },
  light: {
    surfaceBgCss: "radial-gradient(circle at 50% 45%, #FFFFFF 0%, #ECEFF4 100%)",
    bgInner: "#FFFFFF",
    bgOuter: "#ECEFF4",
    panelBg: "rgba(255, 255, 255, 0.92)",
    panelBorder: "#D9DCE3",
    ink: "#14161C",
    inkMuted: "#5E6573",
    inkFaint: "#8A91A0",
    line: "#D9DCE3",
    orbitRing: "rgba(20, 22, 28, 0.08)",
    labelHalo: "rgba(244, 245, 247, 0.92)",
    hubFill: "#FFFFFF",
    hubStroke: "#14161C",
    hubGlow: "rgba(32, 98, 196, 0.16)",
    portalOuterStroke: "#2062C4",
    portalInnerStroke: "#14161C",
    portalFill: "#F4F7FC",
    currentThreadFill: "#14161C",
    currentThreadInk: "#FFFFFF",
    draftRing: "#5E6573",
    compareStroke: "#B87A00",
    compareMarkerFill: "#FFFFFF",
    selectionRing: "#14161C",
    matchGlow: "#FFE066",
    matchGlowAlpha: "rgba(237, 162, 0, 0.35)",
    matchPillBg: "#FFE066",
    matchPillInk: "#14161C",
    subjects: {
      "subject-red": "#E0402A",
      "subject-gold": "#EDA200",
      "subject-blue": "#2062C4",
      "subject-green": "#1A9456",
      "subject-violet": "#6B4FD8",
      "subject-teal": "#0E8A93",
    },
  },
};

/**
 * Dash-pattern fallback for hubs with more than 6 subjects (reuses 6 semantic colors
 * paired with distinct stroke dash patterns so every subject remains distinguishable).
 */
export const SUBJECT_DASH_PATTERNS: readonly (number[] | null)[] = [
  null,
  [6, 3],
  [2, 3],
  [8, 3, 2, 3],
];

export function resolveSubjectColor(
  token: SubjectColorToken | undefined,
  theme: GraphTheme = "dark"
): string {
  const palette = GRAPH_PALETTES[theme];
  if (!token) return palette.inkMuted;
  return palette.subjects[token] ?? palette.inkMuted;
}

export function resolveSubjectDashPattern(subjectIndex: number): number[] | null {
  const tier = Math.floor(Math.max(0, subjectIndex) / 6);
  return SUBJECT_DASH_PATTERNS[tier % SUBJECT_DASH_PATTERNS.length] ?? null;
}

/**
 * Deterministic hash from any string to a 32-bit unsigned integer (FNV-1a).
 */
export function hashString32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic sparse starfield generator (8%–30% opacity) anchored to hub ID.
 * Returns normalized coordinates in [0, 1] x [0, 1] so it scales cleanly to any viewport.
 */
export function generateStarfield(seed: string, count: number = 72): StarPoint[] {
  let state = hashString32(seed || "common-thread-stars") || 0x13579bdf;
  const next = (): number => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const stars: StarPoint[] = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: next(),
      y: next(),
      r: 0.6 + next() * 1.3,
      opacity: 0.08 + next() * 0.22, // strictly 8%–30%
    });
  }
  return stars;
}
