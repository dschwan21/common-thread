import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SUBJECT_COLOR_TOKENS } from "@common-thread/schema";
import {
  DARK_TOKENS,
  LIGHT_TOKENS,
  SUBJECT_DASH_PATTERNS,
  TYPOGRAPHY_TOKENS,
  compositeOver,
  contrastRatio,
  meetsWcagAA,
  parseColor,
  resolveSubjectVisual,
} from "../src/tokens.js";

const TOKENS_CSS = readFileSync(
  resolve(import.meta.dirname, "../src/tokens.css"),
  "utf8",
);

describe("Section 6 Design Tokens & CSS parity", () => {
  it("matches exact Section 6 light theme values in TS and CSS", () => {
    expect(LIGHT_TOKENS.surface0).toBe("#F4F5F7");
    expect(LIGHT_TOKENS.surface1).toBe("#FFFFFF");
    expect(LIGHT_TOKENS.ink).toBe("#14161C");
    expect(LIGHT_TOKENS.inkMuted).toBe("#5E6573");
    expect(LIGHT_TOKENS.inkFaint).toBe("#8A91A0");
    expect(LIGHT_TOKENS.line).toBe("#D9DCE3");
    expect(LIGHT_TOKENS.subjects).toEqual({
      "subject-red": "#E0402A",
      "subject-gold": "#EDA200",
      "subject-blue": "#2062C4",
      "subject-green": "#1A9456",
      "subject-violet": "#6B4FD8",
      "subject-teal": "#0E8A93",
    });
    expect(LIGHT_TOKENS.matchGlow).toBe("#FFE066");
    expect(LIGHT_TOKENS.diffRemovedFg).toBe("#A32A17");
    expect(LIGHT_TOKENS.diffRemovedBg).toBe("#FBE1DC");
    expect(LIGHT_TOKENS.diffAddedFg).toBe("#0E5A33");
    expect(LIGHT_TOKENS.diffAddedBg).toBe("#D6F0E0");

    for (const tokenValue of [
      "#F4F5F7",
      "#FFFFFF",
      "#14161C",
      "#5E6573",
      "#8A91A0",
      "#D9DCE3",
      "#E0402A",
      "#EDA200",
      "#2062C4",
      "#1A9456",
      "#6B4FD8",
      "#0E8A93",
      "#FFE066",
      "#A32A17",
      "#FBE1DC",
      "#0E5A33",
      "#D6F0E0",
    ]) {
      expect(TOKENS_CSS).toContain(tokenValue);
    }
  });

  it("matches exact Section 6 dark & immersive graph theme values in TS and CSS", () => {
    expect(DARK_TOKENS.surface0Bg).toBe(
      "radial-gradient(circle at 50% 45%, #18253D 0%, #070A11 100%)",
    );
    expect(DARK_TOKENS.surface1).toBe("rgba(18, 26, 43, 0.68)");
    expect(DARK_TOKENS.ink).toBe("#EAF0FA");
    expect(DARK_TOKENS.inkMuted).toBe("#9AA6BC");
    expect(DARK_TOKENS.inkFaint).toBe("#6C788F");
    expect(DARK_TOKENS.line).toBe("rgba(255, 255, 255, 0.10)");
    expect(DARK_TOKENS.subjects).toEqual({
      "subject-red": "#FF7A5C",
      "subject-gold": "#F4BE55",
      "subject-blue": "#6AA8FF",
      "subject-green": "#4FD1A1",
      "subject-violet": "#A590FF",
      "subject-teal": "#4DD3DB",
    });
    expect(DARK_TOKENS.matchGlow).toBe("rgba(255, 211, 107, 0.40)");
    expect(DARK_TOKENS.diffRemovedFg).toBe("#FF9C88");
    expect(DARK_TOKENS.diffRemovedBg).toBe("rgba(255, 122, 92, 0.15)");
    expect(DARK_TOKENS.diffAddedFg).toBe("#7BE0B0");
    expect(DARK_TOKENS.diffAddedBg).toBe("rgba(79, 209, 161, 0.15)");

    expect(TOKENS_CSS).toContain('[data-theme="dark"]');
    expect(TOKENS_CSS).toContain('[data-surface="graph"]');
    expect(TOKENS_CSS).toContain("backdrop-filter: blur(");
    expect(TOKENS_CSS).toContain("rgba(18, 26, 43, 0.68)");
    expect(TOKENS_CSS).toContain("rgba(255, 255, 255, 0.12)");
  });

  it("defines the exact Section 6 typography scale", () => {
    expect(TYPOGRAPHY_TOKENS.families.serif).toContain("Gelasio");
    expect(TYPOGRAPHY_TOKENS.families.sans).toContain("Fira Sans");
    expect(TYPOGRAPHY_TOKENS.families.mono).toContain("ui-monospace");
    expect(TYPOGRAPHY_TOKENS.scale.sourceQuoteCard).toEqual({
      size: "24px",
      lineHeight: 1.42,
    });
    expect(TYPOGRAPHY_TOKENS.scale.sourceQuoteCompare).toEqual({
      size: "30px",
      lineHeight: 1.42,
    });
    expect(TYPOGRAPHY_TOKENS.scale.sourceQuotePreview).toEqual({
      size: "19px",
      lineHeight: 1.42,
    });
  });
});

describe("Acceptance Test I1 — WCAG AA >= 4.5:1 Contrast Verification", () => {
  it("passes WCAG AA (>= 4.5:1) for all primary text, muted ink, and diff pairs in LIGHT theme", () => {
    const pairs: Array<{ name: string; fg: string; bg: string }> = [
      { name: "light ink on surface-0", fg: LIGHT_TOKENS.ink, bg: LIGHT_TOKENS.surface0 },
      { name: "light ink on surface-1", fg: LIGHT_TOKENS.ink, bg: LIGHT_TOKENS.surface1 },
      { name: "light ink-muted on surface-0", fg: LIGHT_TOKENS.inkMuted, bg: LIGHT_TOKENS.surface0 },
      { name: "light ink-muted on surface-1", fg: LIGHT_TOKENS.inkMuted, bg: LIGHT_TOKENS.surface1 },
      { name: "light diff-removed-fg on diff-removed-bg", fg: LIGHT_TOKENS.diffRemovedFg, bg: LIGHT_TOKENS.diffRemovedBg },
      { name: "light diff-added-fg on diff-added-bg", fg: LIGHT_TOKENS.diffAddedFg, bg: LIGHT_TOKENS.diffAddedBg },
      { name: "light ink on match-glow", fg: LIGHT_TOKENS.ink, bg: LIGHT_TOKENS.matchGlow },
    ];

    for (const pair of pairs) {
      const ratio = contrastRatio(pair.fg, pair.bg);
      expect(
        ratio,
        `${pair.name} contrast ratio ${ratio.toFixed(2)}:1 must be >= 4.5:1`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(meetsWcagAA(pair.fg, pair.bg)).toBe(true);
    }
  });

  it("passes WCAG AA (>= 4.5:1) for all primary text, muted ink, glass panels, and diff pairs in DARK theme", () => {
    const backdrops = [
      { label: "gradient-center (#18253D)", hex: DARK_TOKENS.surface0GradientCenter! },
      { label: "gradient-edge (#070A11)", hex: DARK_TOKENS.surface0GradientEdge! },
      { label: "surface-0 fallback (#0C1322)", hex: DARK_TOKENS.surface0 },
    ];

    for (const backdrop of backdrops) {
      const pairs: Array<{ name: string; fg: string; bg: string; base?: string }> = [
        {
          name: `dark ink on ${backdrop.label}`,
          fg: DARK_TOKENS.ink,
          bg: backdrop.hex,
        },
        {
          name: `dark ink-muted on ${backdrop.label}`,
          fg: DARK_TOKENS.inkMuted,
          bg: backdrop.hex,
        },
        {
          name: `dark ink on glass surface-1 over ${backdrop.label}`,
          fg: DARK_TOKENS.ink,
          bg: DARK_TOKENS.surface1,
          base: backdrop.hex,
        },
        {
          name: `dark ink-muted on glass surface-1 over ${backdrop.label}`,
          fg: DARK_TOKENS.inkMuted,
          bg: DARK_TOKENS.surface1,
          base: backdrop.hex,
        },
        {
          name: `dark diff-removed-fg on diff-removed-bg over ${backdrop.label}`,
          fg: DARK_TOKENS.diffRemovedFg,
          bg: DARK_TOKENS.diffRemovedBg,
          base: backdrop.hex,
        },
        {
          name: `dark diff-added-fg on diff-added-bg over ${backdrop.label}`,
          fg: DARK_TOKENS.diffAddedFg,
          bg: DARK_TOKENS.diffAddedBg,
          base: backdrop.hex,
        },
      ];

      for (const pair of pairs) {
        const ratio = contrastRatio(pair.fg, pair.bg, pair.base);
        expect(
          ratio,
          `${pair.name} contrast ratio ${ratio.toFixed(2)}:1 must be >= 4.5:1`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(meetsWcagAA(pair.fg, pair.bg, { backdrop: pair.base })).toBe(true);
      }
    }
  });

  it("correctly composites translucent colors via parseColor and compositeOver", () => {
    const overlay = parseColor("rgba(255, 255, 255, 0.5)");
    const black = parseColor("#000000");
    expect(overlay).not.toBeNull();
    expect(black).not.toBeNull();
    const composited = compositeOver(overlay!, black!);
    expect(Math.round(composited.r)).toBe(128);
    expect(Math.round(composited.g)).toBe(128);
    expect(Math.round(composited.b)).toBe(128);
    expect(composited.a).toBe(1);
  });
});

describe("Subject color palette & >6 subjects dash-pattern fallback", () => {
  it("resolves all 6 core semantic subject tokens cleanly with solid rings", () => {
    for (let i = 0; i < SUBJECT_COLOR_TOKENS.length; i++) {
      const token = SUBJECT_COLOR_TOKENS[i]!;
      const light = resolveSubjectVisual(token, "light");
      const dark = resolveSubjectVisual(token, "dark");

      expect(light.token).toBe(token);
      expect(light.hex).toBe(LIGHT_TOKENS.subjects[token]);
      expect(light.cycle).toBe(0);
      expect(light.isExtendedFallback).toBe(false);
      expect(light.pattern.name).toBe("solid");
      expect(light.pattern.strokeDasharray).toBeUndefined();

      expect(dark.token).toBe(token);
      expect(dark.hex).toBe(DARK_TOKENS.subjects[token]);
      expect(dark.cssVar).toBe(`var(--${token})`);
    }
  });

  it("cycles through the 6 subject colors with deterministic dash patterns for subjects beyond 6", () => {
    // Indices 0..5 -> solid
    for (let idx = 0; idx < 6; idx++) {
      const visual = resolveSubjectVisual(idx, "dark");
      expect(visual.cycle).toBe(0);
      expect(visual.isExtendedFallback).toBe(false);
      expect(visual.pattern.name).toBe("solid");
    }

    // Indices 6..11 -> dashed
    for (let idx = 6; idx < 12; idx++) {
      const visual = resolveSubjectVisual(idx, "dark");
      expect(visual.token).toBe(SUBJECT_COLOR_TOKENS[idx % 6]);
      expect(visual.cycle).toBe(1);
      expect(visual.isExtendedFallback).toBe(true);
      expect(visual.pattern.name).toBe("dashed");
      expect(visual.pattern.strokeDasharray).toBeTruthy();
      expect(visual.pattern.borderStyle).toBe("dashed");
    }

    // Indices 12..17 -> dotted
    const idx12 = resolveSubjectVisual(12, "light");
    expect(idx12.token).toBe("subject-red");
    expect(idx12.cycle).toBe(2);
    expect(idx12.pattern.name).toBe("dotted");
    expect(idx12.pattern.borderStyle).toBe("dotted");

    // Indices 18+ -> dash-dot (clamped to final pattern tier)
    const idx20 = resolveSubjectVisual(20, "dark");
    expect(idx20.cycle).toBe(3);
    expect(idx20.pattern.name).toBe(
      SUBJECT_DASH_PATTERNS[SUBJECT_DASH_PATTERNS.length - 1]!.name,
    );

    // Passing explicit token + subjectIndex >= 6 also activates fallback pattern
    const explicitExtended = resolveSubjectVisual("subject-blue", "dark", 8);
    expect(explicitExtended.token).toBe("subject-blue");
    expect(explicitExtended.isExtendedFallback).toBe(true);
    expect(explicitExtended.pattern.name).toBe("dashed");
  });
});
