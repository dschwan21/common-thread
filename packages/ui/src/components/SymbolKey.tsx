import React from "react";
import { ENTRY_KINDS } from "@common-thread/schema";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";
import { EntryKindIcon } from "./EntryKindIcon.js";

export type SymbolKeyVariant = "graph" | "rail" | "entry-kinds" | "all";

export interface SymbolKeyProps {
  variant: SymbolKeyVariant;
  compact?: boolean;
  heading?: string;
  className?: string;
  style?: React.CSSProperties;
}

interface KeyRow {
  id: string;
  swatch: React.ReactNode;
  label: string;
  description: string;
}

function GraphSwatches(): KeyRow[] {
  const g = MESSAGES.symbols.graph;
  return [
    {
      id: "hub-center",
      swatch: (
        <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden="true">
          <circle
            cx="9"
            cy="9"
            r="6"
            fill="var(--ink)"
            stroke="var(--ink)"
            strokeWidth="1.5"
          />
        </svg>
      ),
      label: g.hubCenter.label,
      description: g.hubCenter.description,
    },
    {
      id: "subject-orbit",
      swatch: (
        <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden="true">
          <circle
            cx="9"
            cy="9"
            r="6"
            fill="var(--subject-blue)"
            fillOpacity="0.25"
            stroke="var(--subject-blue)"
            strokeWidth="2"
          />
        </svg>
      ),
      label: g.subjectOrbit.label,
      description: g.subjectOrbit.description,
    },
    {
      id: "child-hub-portal",
      swatch: (
        <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden="true">
          <circle
            cx="9"
            cy="9"
            r="7"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.4"
          />
          <circle
            cx="9"
            cy="9"
            r="4"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.4"
          />
        </svg>
      ),
      label: g.childHubPortal.label,
      description: g.childHubPortal.description,
    },
    {
      id: "thread-size",
      swatch: (
        <svg width={22} height={18} viewBox="0 0 22 18" aria-hidden="true">
          <circle
            cx="5"
            cy="9"
            r="3"
            fill="none"
            stroke="var(--ink-muted)"
            strokeWidth="1.5"
          />
          <circle
            cx="15"
            cy="9"
            r="5.5"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.5"
          />
        </svg>
      ),
      label: g.threadSize.label,
      description: g.threadSize.description,
    },
    {
      id: "draft-node",
      swatch: (
        <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden="true">
          <circle
            cx="9"
            cy="9"
            r="6"
            fill="none"
            stroke="var(--ink-muted)"
            strokeWidth="1.6"
            strokeDasharray="3 2.5"
          />
        </svg>
      ),
      label: g.draftNode.label,
      description: g.draftNode.description,
    },
    {
      id: "compare-arc",
      swatch: (
        <svg width={22} height={18} viewBox="0 0 22 18" aria-hidden="true">
          <path
            d="M2 13 Q11 2 20 13"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.6"
            strokeDasharray="2 3"
          />
        </svg>
      ),
      label: g.compareArc.label,
      description: g.compareArc.description,
    },
  ];
}

function RailSwatches(): KeyRow[] {
  const r = MESSAGES.symbols.rail;
  return [
    {
      id: "rail-source",
      swatch: (
        <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
          <circle
            cx="8"
            cy="8"
            r="5"
            fill="var(--surface-1)"
            stroke="var(--ink)"
            strokeWidth="2"
          />
        </svg>
      ),
      label: r.sourceStop.label,
      description: r.sourceStop.description,
    },
    {
      id: "rail-author",
      swatch: (
        <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="3.5" fill="var(--ink-muted)" />
        </svg>
      ),
      label: r.authorStop.label,
      description: r.authorStop.description,
    },
    {
      id: "rail-draft",
      swatch: (
        <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
          <circle
            cx="8"
            cy="8"
            r="5"
            fill="none"
            stroke="var(--ink-muted)"
            strokeWidth="1.6"
            strokeDasharray="2.5 2"
          />
        </svg>
      ),
      label: r.draftStop.label,
      description: r.draftStop.description,
    },
    {
      id: "rail-active",
      swatch: (
        <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
          <circle
            cx="8"
            cy="8"
            r="6"
            fill="var(--ink)"
            stroke="var(--ink)"
            strokeWidth="2"
          />
        </svg>
      ),
      label: r.activeStop.label,
      description: r.activeStop.description,
    },
  ];
}

function EntryKindRows(): KeyRow[] {
  return ENTRY_KINDS.map((kind) => ({
    id: `entry-kind-${kind}`,
    swatch: <EntryKindIcon kind={kind} size={15} />,
    label: MESSAGES.entryKinds[kind].label,
    description: MESSAGES.entryKinds[kind].description,
  }));
}

/**
 * Principle 3 & Acceptance Test I2:
 * Plain-language symbol key sitting beside first-use symbols for Graph, Thread Rail, and Entry Types.
 */
export function SymbolKey({
  variant,
  compact = false,
  heading,
  className,
  style,
}: SymbolKeyProps) {
  const resolvedHeading =
    heading ??
    (variant === "graph"
      ? MESSAGES.symbols.graphHeading
      : variant === "rail"
        ? MESSAGES.symbols.railHeading
        : variant === "entry-kinds"
          ? MESSAGES.symbols.entryKindsHeading
          : MESSAGES.symbols.heading);

  const rows: KeyRow[] =
    variant === "graph"
      ? GraphSwatches()
      : variant === "rail"
        ? RailSwatches()
        : variant === "entry-kinds"
          ? EntryKindRows()
          : [...GraphSwatches(), ...RailSwatches(), ...EntryKindRows()];

  return (
    <section
      aria-label={resolvedHeading}
      data-symbol-key={variant}
      className={cx(className)}
      style={{
        fontFamily: "var(--font-sans)",
        color: "var(--ink)",
        ...style,
      }}
    >
      <div
        className="ct-section-label"
        style={{ marginBottom: compact ? 6 : 10 }}
      >
        {resolvedHeading}
      </div>

      {compact ? (
        <ul
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px 14px",
            listStyle: "none",
            margin: 0,
            padding: 0,
            fontSize: "12.5px",
            color: "var(--ink-muted)",
          }}
        >
          {rows.map((row) => (
            <li
              key={row.id}
              title={row.description}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {row.swatch}
              <span style={{ color: "var(--ink)", fontWeight: 600 }}>
                {row.label}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <dl
          style={{
            display: "grid",
            gap: 8,
            margin: 0,
            padding: 0,
          }}
        >
          {rows.map((row) => (
            <div
              key={row.id}
              style={{
                display: "grid",
                gridTemplateColumns: "24px 1fr",
                alignItems: "start",
                gap: 8,
              }}
            >
              <dt
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  paddingTop: 2,
                }}
              >
                {row.swatch}
              </dt>
              <dd style={{ margin: 0, fontSize: "13px", lineHeight: 1.4 }}>
                <strong style={{ color: "var(--ink)", fontWeight: 600 }}>
                  {row.label}
                </strong>
                <span style={{ color: "var(--ink-muted)" }}>
                  {" — "}
                  {row.description}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
