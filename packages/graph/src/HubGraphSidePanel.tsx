"use client";

import React, { useMemo } from "react";
import type { Subject } from "@common-thread/schema";
import { formatMatchCountLabel } from "./canvasRenderer.js";
import { GRAPH_PALETTES, resolveSubjectColor } from "./palette.js";
import type { HubGraphSidePanelProps } from "./types.js";

/**
 * Right-side Preview Card, Subject List, and One-Line Plain-Language Symbol Key (Acceptance Test I2).
 * Uses Gelasio serif strictly for primary-source quotes (Principle 2: Three voices, never blended).
 */
export function HubGraphSidePanel({
  graph,
  selectedThreadId = null,
  foldedSubjectIds = [],
  searchMatches,
  threadMeta,
  theme = "dark",
  className,
  onOpenThread,
  onAskThread,
  onSelectThread,
  onToggleSubjectFold,
  onFocusSubject,
  onOpenChildHub,
}: HubGraphSidePanelProps) {
  const palette = GRAPH_PALETTES[theme];
  const isDark = theme === "dark";
  const foldedSet = useMemo(() => new Set(foldedSubjectIds), [foldedSubjectIds]);

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of graph.subjects) map.set(s.id, s);
    return map;
  }, [graph.subjects]);

  const subjectCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of graph.subjects) counts.set(s.id, 0);
    for (const t of graph.threads) {
      for (const sid of t.subject_ids) {
        counts.set(sid, (counts.get(sid) ?? 0) + 1);
      }
    }
    return counts;
  }, [graph.subjects, graph.threads]);

  const selectedThread = useMemo(
    () =>
      selectedThreadId
        ? graph.threads.find((t) => t.thread.id === selectedThreadId) ?? null
        : null,
    [graph.threads, selectedThreadId]
  );

  const selectedMeta = selectedThread
    ? threadMeta?.[selectedThread.thread.id]
    : undefined;
  const selectedMatchCount = selectedThread
    ? searchMatches?.[selectedThread.thread.id] ?? 0
    : 0;

  return (
    <aside
      aria-label="Hub graph preview and subject key"
      data-testid="hub-graph-side-panel"
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        padding: "16px",
        borderRadius: "14px",
        background: palette.panelBg,
        border: `1px solid ${palette.panelBorder}`,
        backdropFilter: isDark ? "blur(14px)" : undefined,
        color: palette.ink,
        fontFamily: "'Fira Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {/* Selected Thread Preview Card */}
      {selectedThread ? (
        <div
          data-testid="thread-preview-card"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            paddingBottom: "14px",
            borderBottom: `1px solid ${palette.line}`,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: "18px",
                fontWeight: 700,
                lineHeight: 1.25,
                color: palette.ink,
              }}
            >
              {selectedThread.thread.title}
            </h2>
            {onSelectThread && (
              <button
                type="button"
                aria-label="Close thread preview"
                onClick={() => onSelectThread(null)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: palette.inkMuted,
                  fontSize: "16px",
                  cursor: "pointer",
                  padding: "2px 6px",
                }}
              >
                ×
              </button>
            )}
          </div>

          {/* Meta row: entry count, new count, date span, search matches */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
              fontSize: "12px",
              fontWeight: 600,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: palette.inkMuted,
            }}
          >
            <span>
              {selectedThread.entry_count}{" "}
              {selectedThread.entry_count === 1 ? "entry" : "entries"}
            </span>
            {selectedMeta?.newCount && selectedMeta.newCount > 0 ? (
              <span
                style={{
                  color: isDark ? "#7BE0B0" : "#0E5A33",
                }}
              >
                · {selectedMeta.newCount} new
              </span>
            ) : null}
            {selectedMeta?.dateSpan ? <span>· {selectedMeta.dateSpan}</span> : null}
            {selectedMatchCount > 0 ? (
              <span
                style={{
                  padding: "2px 7px",
                  borderRadius: "999px",
                  background: palette.matchPillBg,
                  color: palette.matchPillInk,
                  textTransform: "none",
                  letterSpacing: 0,
                }}
              >
                {formatMatchCountLabel(selectedMatchCount)}
              </span>
            ) : null}
          </div>

          {/* Linked Subject Pills */}
          {selectedThread.subject_ids.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {selectedThread.subject_ids.map((sid) => {
                const sub = subjectById.get(sid);
                if (!sub) return null;
                const c = resolveSubjectColor(sub.color_token, theme);
                return (
                  <span
                    key={sid}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "11.5px",
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: "999px",
                      border: `1px solid ${c}`,
                      color: palette.ink,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: "7px",
                        height: "7px",
                        borderRadius: "999px",
                        background: c,
                      }}
                    />
                    {sub.title}
                  </span>
                );
              })}
            </div>
          )}

          {/* Latest quote in Gelasio serif (Source Voice — Principle 2) */}
          {selectedMeta?.latestQuote ? (
            <blockquote
              data-voice="source"
              style={{
                margin: "4px 0",
                padding: "10px 12px",
                borderLeft: `2px solid ${palette.inkFaint}`,
                fontFamily: "'Gelasio', Georgia, 'Times New Roman', serif",
                fontSize: "17px",
                lineHeight: 1.42,
                color: palette.ink,
                background: isDark ? "rgba(255,255,255,0.03)" : "rgba(20,22,28,0.03)",
                borderRadius: "0 8px 8px 0",
              }}
            >
              “{selectedMeta.latestQuote}”
              {(selectedMeta.latestQuoteSource || selectedMeta.latestQuoteDate) && (
                <footer
                  style={{
                    marginTop: "6px",
                    fontFamily: "'Fira Sans', system-ui, sans-serif",
                    fontSize: "11.5px",
                    color: palette.inkMuted,
                  }}
                >
                  {[selectedMeta.latestQuoteSource, selectedMeta.latestQuoteDate]
                    .filter(Boolean)
                    .join(" · ")}
                </footer>
              )}
            </blockquote>
          ) : selectedThread.thread.summary ? (
            <p
              style={{
                margin: "2px 0",
                fontSize: "14px",
                lineHeight: 1.48,
                color: palette.inkMuted,
              }}
            >
              {selectedThread.thread.summary}
            </p>
          ) : null}

          {/* Primary Actions: Open thread & Ask this thread */}
          <div style={{ display: "flex", gap: "8px", marginTop: "4px" }}>
            <button
              type="button"
              onClick={() => onOpenThread?.(selectedThread)}
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: "9px",
                border: `1px solid ${palette.ink}`,
                background: palette.ink,
                color: isDark ? "#0B101B" : "#FFFFFF",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Open thread
            </button>
            <button
              type="button"
              onClick={() => onAskThread?.(selectedThread)}
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: "9px",
                border: `1px solid ${palette.panelBorder}`,
                background: "transparent",
                color: palette.ink,
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Ask this thread
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            paddingBottom: "14px",
            borderBottom: `1px solid ${palette.line}`,
          }}
        >
          <div
            style={{
              fontSize: "11.5px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: palette.inkMuted,
            }}
          >
            Hub Overview
          </div>
          <h2 style={{ margin: "4px 0 6px 0", fontSize: "18px", fontWeight: 700 }}>
            {graph.hub.title}
          </h2>
          {graph.hub.summary && (
            <p style={{ margin: 0, fontSize: "13.5px", color: palette.inkMuted, lineHeight: 1.45 }}>
              {graph.hub.summary}
            </p>
          )}
          <p style={{ margin: "8px 0 0 0", fontSize: "12px", color: palette.inkFaint }}>
            Select any thread node to inspect its record, or click a subject to fold its branch.
          </p>
        </div>
      )}

      {/* Subject List with Counts (click to fold / focus) */}
      <div>
        <div
          style={{
            fontSize: "11.5px",
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: palette.inkMuted,
            marginBottom: "8px",
          }}
        >
          Subjects ({graph.subjects.length})
        </div>
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          {graph.subjects.map((subject) => {
            const color = resolveSubjectColor(subject.color_token, theme);
            const count = subjectCounts.get(subject.id) ?? 0;
            const folded = foldedSet.has(subject.id);

            return (
              <li key={subject.id}>
                <button
                  type="button"
                  aria-expanded={!folded}
                  onClick={() => {
                    onToggleSubjectFold?.(subject.id);
                    onFocusSubject?.(subject.id);
                  }}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "7px 9px",
                    borderRadius: "8px",
                    border: "1px solid transparent",
                    background: folded
                      ? isDark
                        ? "rgba(255,255,255,0.04)"
                        : "rgba(20,22,28,0.04)"
                      : "transparent",
                    color: palette.ink,
                    cursor: "pointer",
                    fontSize: "13.5px",
                    fontWeight: 600,
                    textAlign: "left",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: "10px",
                        height: "10px",
                        borderRadius: "999px",
                        background: folded ? "transparent" : color,
                        border: `2px solid ${color}`,
                        display: "inline-block",
                      }}
                    />
                    <span>{subject.title}</span>
                  </span>
                  <span style={{ fontSize: "12px", color: palette.inkMuted }}>
                    {folded ? `${count} folded` : count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Child Hubs Quick List if present */}
      {graph.child_hubs.length > 0 && (
        <div>
          <div
            style={{
              fontSize: "11.5px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: palette.inkMuted,
              marginBottom: "6px",
            }}
          >
            Child Hubs ({graph.child_hubs.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {graph.child_hubs.map((child) => (
              <button
                key={child.hub.id}
                type="button"
                onClick={() => onOpenChildHub?.(child)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "7px 9px",
                  borderRadius: "8px",
                  border: `1px solid ${palette.panelBorder}`,
                  background: "transparent",
                  color: palette.ink,
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: 600,
                  textAlign: "left",
                }}
              >
                <span>↗ {child.hub.title}</span>
                <span style={{ fontSize: "11.5px", color: palette.inkMuted }}>
                  {child.thread_count} threads
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* One-line Plain-Language Symbol Key (Acceptance Test I2) */}
      <div
        data-testid="hub-graph-symbol-key"
        aria-label="Graph symbol key"
        style={{
          paddingTop: "12px",
          borderTop: `1px solid ${palette.line}`,
          fontSize: "11.5px",
          lineHeight: 1.5,
          color: palette.inkMuted,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "10px",
        }}
      >
        <span title="Larger circles contain more primary-source entries">
          ● Size = entries
        </span>
        <span title="Double-ring nodes open nested child hubs">
          ◎ Double ring = child hub
        </span>
        <span title="Dashed rings mark draft threads visible only to space members">
          ◌ Dashed = draft
        </span>
        <span title="Dotted arcs connect threads with side-by-side compare links">
          ⋯ Dotted = compare link
        </span>
      </div>
    </aside>
  );
}
