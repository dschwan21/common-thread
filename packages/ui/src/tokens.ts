import {
  SUBJECT_COLOR_TOKENS,
  type EntryKind,
  type SubjectColorToken,
} from "@common-thread/schema";

export type ResolvedTheme = "light" | "dark";
export type ThemeMode = "system" | "light" | "dark";
export type SurfaceMode = "reading" | "graph";

export interface ThemeTokenMap {
  readonly surface0: string;
  readonly surface0Bg: string;
  readonly surface0GradientCenter?: string;
  readonly surface0GradientEdge?: string;
  readonly surface1: string;
  readonly surface1Border: string;
  readonly surfaceGlassBlur: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly inkFaint: string;
  readonly line: string;
  readonly subjects: Record<SubjectColorToken, string>;
  readonly matchGlow: string;
  readonly diffRemovedFg: string;
  readonly diffRemovedBg: string;
  readonly diffAddedFg: string;
  readonly diffAddedBg: string;
}

/**
 * Exact Section 6 Light Theme tokens (`[data-theme="light"]`).
 */
export const LIGHT_TOKENS: ThemeTokenMap = {
  surface0: "#F4F5F7",
  surface0Bg: "#F4F5F7",
  surface1: "#FFFFFF",
  surface1Border: "#D9DCE3",
  surfaceGlassBlur: "0px",
  ink: "#14161C",
  inkMuted: "#5E6573",
  inkFaint: "#8A91A0",
  line: "#D9DCE3",
  subjects: {
    "subject-red": "#E0402A",
    "subject-gold": "#EDA200",
    "subject-blue": "#2062C4",
    "subject-green": "#1A9456",
    "subject-violet": "#6B4FD8",
    "subject-teal": "#0E8A93",
  },
  matchGlow: "#FFE066",
  diffRemovedFg: "#A32A17",
  diffRemovedBg: "#FBE1DC",
  diffAddedFg: "#0E5A33",
  diffAddedBg: "#D6F0E0",
} as const;

/**
 * Exact Section 6 Dark Theme tokens (`[data-theme="dark"]` & Immersive Graph).
 */
export const DARK_TOKENS: ThemeTokenMap = {
  surface0: "#0C1322",
  surface0Bg: "radial-gradient(circle at 50% 45%, #18253D 0%, #070A11 100%)",
  surface0GradientCenter: "#18253D",
  surface0GradientEdge: "#070A11",
  surface1: "rgba(18, 26, 43, 0.68)",
  surface1Border: "rgba(255, 255, 255, 0.12)",
  surfaceGlassBlur: "14px",
  ink: "#EAF0FA",
  inkMuted: "#9AA6BC",
  inkFaint: "#6C788F",
  line: "rgba(255, 255, 255, 0.10)",
  subjects: {
    "subject-red": "#FF7A5C",
    "subject-gold": "#F4BE55",
    "subject-blue": "#6AA8FF",
    "subject-green": "#4FD1A1",
    "subject-violet": "#A590FF",
    "subject-teal": "#4DD3DB",
  },
  matchGlow: "rgba(255, 211, 107, 0.40)",
  diffRemovedFg: "#FF9C88",
  diffRemovedBg: "rgba(255, 122, 92, 0.15)",
  diffAddedFg: "#7BE0B0",
  diffAddedBg: "rgba(79, 209, 161, 0.15)",
} as const;

export const THEME_TOKENS: Record<ResolvedTheme, ThemeTokenMap> = {
  light: LIGHT_TOKENS,
  dark: DARK_TOKENS,
};

/**
 * Exact Section 6 Typography Scale.
 */
export const TYPOGRAPHY_TOKENS = {
  families: {
    serif: '"Gelasio", Georgia, "Times New Roman", serif',
    sans: '"Fira Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    mono: 'ui-monospace, "SFMono-Regular", Menlo, monospace',
  },
  scale: {
    hubTitle: { size: "46px", weight: 800, tracking: "-0.025em", lineHeight: 1.08 },
    threadTitle: { size: "44px", weight: 800, tracking: "-0.025em", lineHeight: 1.08 },
    sectionLabel: { size: "11.5px", weight: 700, tracking: "0.14em", transform: "uppercase" as const },
    cardTitle: { size: "16px", weight: 700, lineHeight: 1.3 },
    authorNote: { size: "19px", weight: 500, lineHeight: 1.5 },
    metaLine: { size: "12px", weight: 600, tracking: "0.08em", transform: "uppercase" as const },
    sourceQuoteCard: { size: "24px", lineHeight: 1.42 },
    sourceQuoteCompare: { size: "30px", lineHeight: 1.42 },
    sourceQuotePreview: { size: "19px", lineHeight: 1.42 },
    uiSm: { size: "13.5px", lineHeight: 1.45 },
    uiMd: { size: "15px", lineHeight: 1.45 },
    uiLg: { size: "17px", lineHeight: 1.45 },
  },
} as const;

/**
 * Principle 2: Three voices, never blended.
 */
export const VOICE_TYPOGRAPHY = {
  source: {
    fontFamily: TYPOGRAPHY_TOKENS.families.serif,
    label: "Primary Source",
    cssVar: "--font-serif",
  },
  author: {
    fontFamily: TYPOGRAPHY_TOKENS.families.sans,
    label: "Author Note",
    cssVar: "--font-sans",
  },
  reader: {
    fontFamily: TYPOGRAPHY_TOKENS.families.sans,
    label: "Reader Response",
    cssVar: "--font-sans",
  },
  machine: {
    fontFamily: TYPOGRAPHY_TOKENS.families.mono,
    label: "System / Studio",
    cssVar: "--font-mono",
  },
} as const;

/**
 * Principle 3: Shape = Type (plain-language key beside first-use symbols).
 */
export const ENTRY_KIND_SHAPES: Record<
  EntryKind,
  { shape: string; glyph: string; label: string; description: string }
> = {
  interview: {
    shape: "speech-bubble",
    glyph: "◐",
    label: "Interview",
    description: "On-the-record Q&A or broadcast interview",
  },
  video: {
    shape: "play-triangle",
    glyph: "▶",
    label: "Video",
    description: "Timestamped video clip or forum recording",
  },
  record: {
    shape: "seal-diamond",
    glyph: "◆",
    label: "Official Record",
    description: "Roll-call vote, filing, or legislative record",
  },
  book: {
    shape: "book-rect",
    glyph: "▮",
    label: "Book Excerpt",
    description: "Bounded excerpt with page reference",
  },
  article: {
    shape: "column-square",
    glyph: "■",
    label: "Article",
    description: "Journalism or scholarly excerpt with canonical link",
  },
  image: {
    shape: "frame-box",
    glyph: "▣",
    label: "Image / Exhibit",
    description: "Chart, photograph, or visual exhibit",
  },
  document: {
    shape: "page-hexagon",
    glyph: "⬡",
    label: "Document",
    description: "Ordinance, brief, memo, or primer",
  },
  audio: {
    shape: "wave-circle",
    glyph: "◉",
    label: "Audio",
    description: "Hearing audio or spoken recording",
  },
};

export const SUBJECT_LABELS: Record<SubjectColorToken, string> = {
  "subject-red": "Red",
  "subject-gold": "Gold",
  "subject-blue": "Blue",
  "subject-green": "Green",
  "subject-violet": "Violet",
  "subject-teal": "Teal",
};

export interface SubjectDashPattern {
  readonly name: "solid" | "dashed" | "dotted" | "dash-dot";
  readonly strokeDasharray: string | undefined;
  readonly borderStyle: "solid" | "dashed" | "dotted";
  readonly description: string;
}

/**
 * Deterministic dash pattern tiers for subjects beyond the 6 core semantic colors.
 * Cycle 0 (indices 0..5): solid
 * Cycle 1 (indices 6..11): dashed
 * Cycle 2 (indices 12..17): dotted
 * Cycle 3+ (indices 18+): dash-dot
 */
export const SUBJECT_DASH_PATTERNS: readonly SubjectDashPattern[] = [
  {
    name: "solid",
    strokeDasharray: undefined,
    borderStyle: "solid",
    description: "Solid ring",
  },
  {
    name: "dashed",
    strokeDasharray: "6 3",
    borderStyle: "dashed",
    description: "Dashed ring (secondary palette cycle)",
  },
  {
    name: "dotted",
    strokeDasharray: "2 3",
    borderStyle: "dotted",
    description: "Dotted ring (tertiary palette cycle)",
  },
  {
    name: "dash-dot",
    strokeDasharray: "7 3 2 3",
    borderStyle: "dashed",
    description: "Dash-dot ring (extended palette cycle)",
  },
] as const;

export interface ResolvedSubjectVisual {
  readonly token: SubjectColorToken;
  readonly cssVar: string;
  readonly hex: string;
  readonly glow: string;
  readonly label: string;
  readonly cycle: number;
  readonly isExtendedFallback: boolean;
  readonly pattern: SubjectDashPattern;
}

function hexToGlow(hex: string, alpha = 0.35): string {
  const rgb = parseColor(hex);
  if (!rgb) return `rgba(255, 255, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

/**
 * Resolves a subject's color and optional dash-pattern fallback.
 * - Accepts a `SubjectColorToken` (optionally with `subjectIndex` >= 6 when a hub has >6 subjects).
 * - Or accepts a numeric `subjectIndex` directly (0-based), wrapping across the 6 semantic colors
 *   and applying a deterministic dash pattern for subjects beyond 6.
 */
export function resolveSubjectVisual(
  tokenOrIndex: SubjectColorToken | number,
  theme: ResolvedTheme = "dark",
  subjectIndex?: number,
): ResolvedSubjectVisual {
  const paletteCount = SUBJECT_COLOR_TOKENS.length;
  let token: SubjectColorToken;
  let effectiveIndex: number;

  if (typeof tokenOrIndex === "number") {
    const safeIndex = Math.max(0, Math.floor(tokenOrIndex));
    effectiveIndex = safeIndex;
    token = SUBJECT_COLOR_TOKENS[safeIndex % paletteCount] ?? "subject-red";
  } else {
    token = tokenOrIndex;
    const baseIdx = SUBJECT_COLOR_TOKENS.indexOf(token);
    effectiveIndex =
      typeof subjectIndex === "number" && subjectIndex >= 0
        ? Math.floor(subjectIndex)
        : Math.max(0, baseIdx);
  }

  const cycle = Math.floor(effectiveIndex / paletteCount);
  const pattern =
    SUBJECT_DASH_PATTERNS[Math.min(cycle, SUBJECT_DASH_PATTERNS.length - 1)] ??
    SUBJECT_DASH_PATTERNS[0]!;
  const hex = THEME_TOKENS[theme].subjects[token];

  return {
    token,
    cssVar: `var(--${token})`,
    hex,
    glow: hexToGlow(hex, theme === "dark" ? 0.38 : 0.24),
    label: SUBJECT_LABELS[token],
    cycle,
    isExtendedFallback: cycle > 0,
    pattern,
  };
}

/**
 * Backwards-compatible subject color lookup.
 */
export function getSubjectColor(
  token: SubjectColorToken,
  theme: ResolvedTheme = "dark",
): { hex: string; glow: string; label: string; cssVar: string } {
  const resolved = resolveSubjectVisual(token, theme);
  return {
    hex: resolved.hex,
    glow: resolved.glow,
    label: resolved.label,
    cssVar: resolved.cssVar,
  };
}

/**
 * Backwards-compatible surface tokens summary aligned with Section 6.
 */
export const SURFACE_TOKENS = {
  graphDark: {
    bg: DARK_TOKENS.surface0,
    bgGradient: DARK_TOKENS.surface0Bg,
    surface: DARK_TOKENS.surface1,
    border: DARK_TOKENS.surface1Border,
    text: DARK_TOKENS.ink,
    muted: DARK_TOKENS.inkMuted,
  },
  readingLight: {
    bg: LIGHT_TOKENS.surface0,
    surface: LIGHT_TOKENS.surface1,
    border: LIGHT_TOKENS.surface1Border,
    text: LIGHT_TOKENS.ink,
    muted: LIGHT_TOKENS.inkMuted,
  },
  readingDark: {
    bg: DARK_TOKENS.surface0,
    surface: DARK_TOKENS.surface1,
    border: DARK_TOKENS.surface1Border,
    text: DARK_TOKENS.ink,
    muted: DARK_TOKENS.inkMuted,
  },
} as const;

/* ==========================================================================
   WCAG 2.1 Color Contrast & Alpha-Compositing Helpers
   ========================================================================== */

export interface RgbaColor {
  readonly r: number; // 0..255
  readonly g: number; // 0..255
  readonly b: number; // 0..255
  readonly a: number; // 0..1
}

export function parseColor(input: string): RgbaColor | null {
  const trimmed = input.trim();

  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      if ([r, g, b].some(Number.isNaN)) return null;
      return { r, g, b, a: 1 };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    return null;
  }

  const rgbaMatch =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(
      trimmed,
    );
  if (rgbaMatch) {
    const r = Number(rgbaMatch[1]);
    const g = Number(rgbaMatch[2]);
    const b = Number(rgbaMatch[3]);
    const a = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
    if ([r, g, b, a].some(Number.isNaN)) return null;
    return {
      r: Math.max(0, Math.min(255, r)),
      g: Math.max(0, Math.min(255, g)),
      b: Math.max(0, Math.min(255, b)),
      a: Math.max(0, Math.min(1, a)),
    };
  }

  return null;
}

/**
 * Alpha-composites a foreground RGBA color over an opaque (or semi-transparent) backdrop.
 */
export function compositeOver(
  foreground: RgbaColor,
  backdrop: RgbaColor,
): RgbaColor {
  const alpha = foreground.a + backdrop.a * (1 - foreground.a);
  if (alpha <= 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  const r =
    (foreground.r * foreground.a + backdrop.r * backdrop.a * (1 - foreground.a)) /
    alpha;
  const g =
    (foreground.g * foreground.a + backdrop.g * backdrop.a * (1 - foreground.a)) /
    alpha;
  const b =
    (foreground.b * foreground.a + backdrop.b * backdrop.a * (1 - foreground.a)) /
    alpha;
  return { r, g, b, a: alpha };
}

function linearizeChannel(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Computes WCAG 2.1 relative luminance (0..1) of an opaque color.
 */
export function relativeLuminance(color: string | RgbaColor): number {
  const parsed = typeof color === "string" ? parseColor(color) : color;
  if (!parsed) {
    throw new Error(`Invalid color string: ${String(color)}`);
  }
  const r = linearizeChannel(parsed.r);
  const g = linearizeChannel(parsed.g);
  const b = linearizeChannel(parsed.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio between `foreground` and `background`.
 * If `background` or `foreground` has alpha < 1, pass `backdrop` (the underlying opaque surface)
 * so colors are alpha-composited accurately before computing luminance.
 */
export function contrastRatio(
  foreground: string,
  background: string,
  backdrop?: string,
): number {
  const fgParsed = parseColor(foreground);
  const bgParsed = parseColor(background);
  if (!fgParsed || !bgParsed) {
    throw new Error(`Invalid color pair: ${foreground} / ${background}`);
  }

  const baseParsed = backdrop ? parseColor(backdrop) : null;
  if (backdrop && !baseParsed) {
    throw new Error(`Invalid backdrop color: ${backdrop}`);
  }

  const resolvedBg =
    bgParsed.a < 1 && baseParsed ? compositeOver(bgParsed, baseParsed) : bgParsed;
  const resolvedFg =
    fgParsed.a < 1 ? compositeOver(fgParsed, resolvedBg) : fgParsed;

  const l1 = relativeLuminance(resolvedFg);
  const l2 = relativeLuminance(resolvedBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcagAA(
  foreground: string,
  background: string,
  options?: { largeText?: boolean; backdrop?: string },
): boolean {
  const threshold = options?.largeText ? 3.0 : 4.5;
  return contrastRatio(foreground, background, options?.backdrop) >= threshold;
}

export function meetsWcagAAA(
  foreground: string,
  background: string,
  options?: { largeText?: boolean; backdrop?: string },
): boolean {
  const threshold = options?.largeText ? 4.5 : 7.0;
  return contrastRatio(foreground, background, options?.backdrop) >= threshold;
}
