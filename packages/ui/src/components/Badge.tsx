import React from "react";
import type { SubjectColorToken } from "@common-thread/schema";
import { resolveSubjectVisual, type ResolvedTheme } from "../tokens.js";
import { cx } from "../utils.js";

/**
 * Principle 3: Color = Subject only.
 * Use `variant="subject"` ONLY for actual Subjects; all status/voice/meta
 * badges use neutral/ink/draft/diff/match variants.
 */
export type BadgeVariant =
  | "neutral"
  | "ink"
  | "draft"
  | "match"
  | "removed"
  | "added"
  | "success"
  | "warning"
  | "danger"
  | "voice"
  | "subject";

const VARIANT_CLASS_MAP: Record<Exclude<BadgeVariant, "subject">, string> = {
  neutral: "ct-badge--neutral",
  ink: "ct-badge--ink",
  draft: "ct-badge--draft",
  match: "ct-badge--match",
  removed: "ct-badge--removed",
  added: "ct-badge--added",
  success: "ct-badge--added",
  warning: "ct-badge--match",
  danger: "ct-badge--removed",
  voice: "ct-badge--voice",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** Required when variant="subject" — semantic subject color token */
  subjectToken?: SubjectColorToken;
  /** Optional 0-based index for hubs with >6 subjects (triggers dash fallback) */
  subjectIndex?: number;
  theme?: ResolvedTheme;
}

export function Badge({
  variant = "neutral",
  subjectToken,
  subjectIndex,
  theme = "light",
  className,
  style,
  children,
  ...rest
}: BadgeProps) {
  if (variant === "subject" && (subjectToken || typeof subjectIndex === "number")) {
    const visual = resolveSubjectVisual(
      subjectToken ?? subjectIndex ?? 0,
      theme,
      subjectIndex,
    );
    return (
      <span
        className={cx("ct-badge", className)}
        style={{
          color: "var(--ink)",
          background: "var(--btn-subtle-bg)",
          borderColor: visual.cssVar,
          borderStyle: visual.pattern.borderStyle,
          ...style,
        }}
        data-subject-token={visual.token}
        data-subject-pattern={visual.pattern.name}
        {...rest}
      >
        <span
          aria-hidden="true"
          style={{
            width: 8,
            height: 8,
            borderRadius: "9999px",
            backgroundColor: visual.cssVar,
            flexShrink: 0,
          }}
        />
        {children}
      </span>
    );
  }

  const variantClass =
    variant === "subject" ? "ct-badge--neutral" : VARIANT_CLASS_MAP[variant];

  return (
    <span
      className={cx("ct-badge", variantClass, className)}
      style={style}
      {...rest}
    >
      {children}
    </span>
  );
}
