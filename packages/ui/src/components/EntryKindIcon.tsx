import React from "react";
import type { EntryKind } from "@common-thread/schema";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";

export interface EntryKindIconProps {
  kind: EntryKind;
  size?: number;
  /** Render the plain-language type label alongside the shape icon */
  showLabel?: boolean;
  /** Optional custom accessible label (defaults to catalog entry kind label) */
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
}

function renderShapePath(kind: EntryKind): React.ReactNode {
  switch (kind) {
    case "interview":
      // Speech-bubble half-filled circle
      return (
        <>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8A2.5 2.5 0 0 1 17.5 16H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5v-8Z" />
          <line x1="8" y1="8.5" x2="16" y2="8.5" />
          <line x1="8" y1="12" x2="13.5" y2="12" />
        </>
      );
    case "video":
      // Play triangle inside frame
      return (
        <>
          <polygon points="6,4 20,12 6,20" />
        </>
      );
    case "record":
      // Official seal diamond
      return (
        <>
          <polygon points="12,2.5 21.5,12 12,21.5 2.5,12" />
          <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
        </>
      );
    case "book":
      // Bound book rectangle with spine
      return (
        <>
          <rect x="4.5" y="3" width="15" height="18" rx="1.5" />
          <line x1="8.5" y1="3" x2="8.5" y2="21" />
          <line x1="11.5" y1="8" x2="16.5" y2="8" />
        </>
      );
    case "article":
      // Newspaper/journalism column square
      return (
        <>
          <rect x="3.5" y="4" width="17" height="16" rx="1.5" />
          <line x1="7" y1="8.5" x2="17" y2="8.5" />
          <line x1="7" y1="12" x2="17" y2="12" />
          <line x1="7" y1="15.5" x2="13" y2="15.5" />
        </>
      );
    case "image":
      // Exhibit frame box with horizon/dot
      return (
        <>
          <rect x="3.5" y="4" width="17" height="16" rx="1.5" />
          <circle cx="9" cy="9" r="1.5" fill="currentColor" stroke="none" />
          <polyline points="4.5,17 10,12 14,15.5 16.5,13 19.5,17" />
        </>
      );
    case "document":
      // Hexagon page
      return (
        <>
          <polygon points="12,2.5 20,7 20,17 12,21.5 4,17 4,7" />
          <line x1="8.5" y1="10" x2="15.5" y2="10" />
          <line x1="8.5" y1="14" x2="13.5" y2="14" />
        </>
      );
    case "audio":
      // Concentric soundwave circle
      return (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
        </>
      );
  }
}

/**
 * Principle 3: Shape = Type.
 * Renders a distinct, color-neutral geometric icon for each of the 8 EntryKind values,
 * always providing an accessible name (or hiding the decorative SVG when `showLabel` is true).
 */
export function EntryKindIcon({
  kind,
  size = 16,
  showLabel = false,
  ariaLabel,
  className,
  style,
}: EntryKindIconProps) {
  const copy = MESSAGES.entryKinds[kind];
  const label = ariaLabel ?? copy.label;

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={showLabel ? undefined : "img"}
      aria-label={showLabel ? undefined : label}
      aria-hidden={showLabel ? true : undefined}
      data-entry-kind={kind}
      style={{ flexShrink: 0, display: "inline-block", verticalAlign: "middle" }}
    >
      {!showLabel && <title>{label}</title>}
      {renderShapePath(kind)}
    </svg>
  );

  if (!showLabel) {
    return (
      <span
        className={className}
        style={{
          display: "inline-flex",
          alignItems: "center",
          color: "var(--ink-muted)",
          ...style,
        }}
        title={copy.description}
      >
        {svg}
      </span>
    );
  }

  return (
    <span
      className={cx(className)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: "var(--font-sans)",
        fontSize: "12.5px",
        fontWeight: 600,
        color: "var(--ink-muted)",
        ...style,
      }}
      title={copy.description}
    >
      {svg}
      <span>{label}</span>
    </span>
  );
}
