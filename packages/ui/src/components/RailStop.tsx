import React from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";

export type RailStopKind = "source" | "author" | "draft";

export interface RailStopProps {
  /**
   * - `source`: ringed stop = primary-source entry
   * - `author`: filled dot = author note
   * - `draft`: dashed ring = draft entry
   */
  kind: RailStopKind;
  /** Active stop renders as a filled ink ring */
  active?: boolean;
  /** Optional key moment highlight */
  isKeyMoment?: boolean;
  /** Optional label for screen readers / tooltip */
  label?: string;
  /** Optional subject color CSS variable/hex for source ring tint */
  subjectColor?: string;
  size?: number;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

function getDefaultLabel(kind: RailStopKind, active: boolean): string {
  const base =
    kind === "source"
      ? MESSAGES.symbols.rail.sourceStop.label
      : kind === "author"
        ? MESSAGES.symbols.rail.authorStop.label
        : MESSAGES.symbols.rail.draftStop.label;
  return active ? `${base} (${MESSAGES.symbols.rail.activeStop.label})` : base;
}

export function RailStop({
  kind,
  active = false,
  isKeyMoment = false,
  label,
  subjectColor,
  size = 18,
  onClick,
  className,
  style,
}: RailStopProps) {
  const accessibleLabel = label ?? getDefaultLabel(kind, active);
  const strokeColor = subjectColor ?? "var(--ink)";

  const graphic = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      aria-hidden={onClick ? true : undefined}
      role={onClick ? undefined : "img"}
      aria-label={onClick ? undefined : accessibleLabel}
      style={{ display: "block", flexShrink: 0 }}
    >
      {isKeyMoment && (
        <circle
          cx="9"
          cy="9"
          r="8"
          fill="none"
          stroke="var(--match-glow)"
          strokeWidth="1.5"
        />
      )}
      {active ? (
        <>
          <circle
            cx="9"
            cy="9"
            r="6"
            fill="var(--ink)"
            stroke="var(--ink)"
            strokeWidth="2"
          />
          <circle cx="9" cy="9" r="2.2" fill="var(--surface-0)" />
        </>
      ) : kind === "source" ? (
        <circle
          cx="9"
          cy="9"
          r="5.5"
          fill="var(--surface-1)"
          stroke={strokeColor}
          strokeWidth="2"
        />
      ) : kind === "author" ? (
        <circle cx="9" cy="9" r="3.75" fill="var(--ink-muted)" />
      ) : (
        <circle
          cx="9"
          cy="9"
          r="5.5"
          fill="none"
          stroke="var(--ink-muted)"
          strokeWidth="1.7"
          strokeDasharray="3 2.5"
        />
      )}
    </svg>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={accessibleLabel}
        aria-current={active ? "step" : undefined}
        title={accessibleLabel}
        data-rail-stop={kind}
        data-active={active ? "true" : "false"}
        className={cx("ct-focusable", className)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 3,
          border: "none",
          background: "transparent",
          borderRadius: "9999px",
          cursor: "pointer",
          ...style,
        }}
      >
        {graphic}
      </button>
    );
  }

  return (
    <span
      title={accessibleLabel}
      data-rail-stop={kind}
      data-active={active ? "true" : "false"}
      className={cx(className)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {graphic}
    </span>
  );
}
