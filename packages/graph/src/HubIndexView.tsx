"use client";

import React, { useMemo, useState } from "react";
import type { HubGraphNodeThread, Subject } from "@common-thread/schema";
import { formatMatchCountLabel } from "./canvasRenderer.js";
import { GRAPH_PALETTES, resolveSubjectColor } from "./palette.js";
import type {
  HubIndexSortKey,
  HubIndexViewProps,
  ThreadPreviewMeta,
} from "./types.js";

/**
 * Deterministic sorting for Hub Index rows (`name`, `recent`, `size`).
 * Exported directly for unit testing (Acceptance Test A5).
 */
export function sortHubIndexThreads(
  threads: readonly HubGraphNodeThread[],
  sortBy: HubIndexSortKey,
  threadMeta?: Record<string, ThreadPreviewMeta>
): HubGraphNodeThread[] {
  const copy = [...threads];

  copy.sort((a, b) => {
    if (sortBy === "name") {
      const titleCmp = a.thread.title.localeCompare(b.thread.title, "en", {
        sensitivity: "base",
      });
      return titleCmp !== 0 ? titleCmp : a.thread.id.localeCompare(b.thread.id);
    }

    if (sortBy === "size") {
      if (b.entry_count !== a.entry_count) {
        return b.entry_count - a.entry_count;
      }
      return a.thread.title.localeCompare(b.thread.title, "en", {
        sensitivity: "base",
      });
    }

    // "recent": most recently updated first
    const aTime = Date.parse(
      threadMeta?.[a.thread.id]?.latestUpdate ?? a.thread.updated_at
    );
    const bTime = Date.parse(
      threadMeta?.[b.thread.id]?.latestUpdate ?? b.thread.updated_at
    );
    const safeA = Number.isNaN(aTime) ? 0 : aTime;
    const safeB = Number.isNaN(bTime) ? 0 : bTime;
    if (safeB !== safeA) return safeB - safeA;
    return a.thread.title.localeCompare(b.thread.title, "en", {
      sensitivity: "base",
    });
  });

  return copy;
}

export interface HubIndexSubjectSection {
  subject: Subject | null;
  threads: HubGraphNodeThread[];
}

/**
 * Group threads into color-coded subject sections (multi-subject threads appear in their
 * primary subject section while displaying all subject pills cleanly, or in all matching sections
 * if requested; default groups by primary subject so counts sum cleanly with zero duplicate noise).
 */
export function groupHubIndexBySubject(
  subjects: readonly Subject[],
  threads: readonly HubGraphNodeThread[],
  sortBy: HubIndexSortKey,
  threadMeta?: Record<string, ThreadPreviewMeta>
): HubIndexSubjectSection[] {
  const orderedSubjects = [...subjects].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id)
  );
  const bySubject = new Map<string, HubGraphNodeThread[]>();
  const unassigned: HubGraphNodeThread[] = [];

  for (const s of orderedSubjects) bySubject.set(s.id, []);

  for (const item of threads) {
    const primaryId = item.primary_subject_id ?? item.subject_ids[0] ?? null;
    if (primaryId && bySubject.has(primaryId)) {
      bySubject.get(primaryId)!.push(item);
    } else {
      unassigned.push(item);
    }
  }

  const sections: HubIndexSubjectSection[] = orderedSubjects.map((subject) => ({
    subject,
    threads: sortHubIndexThreads(bySubject.get(subject.id) ?? [], sortBy, threadMeta),
  }));

  if (unassigned.length > 0) {
    sections.push({
      subject: null,
      threads: sortHubIndexThreads(unassigned, sortBy, threadMeta),
    });
  }

  return sections;
}

function formatShortDate(iso: string | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Accessible Hub Index View (Section 5.2 & Acceptance Test A5).
 * Full feature parity with the radial Hub Graph: Child Hubs shelf, color-coded subject sections,
 * sortable rich thread rows (entry count, date span, latest update, New/Draft badges,
 * multi-subject pills, compare indicator, and Search Topic Scan match counts & filtering).
 */
export function HubIndexView({
  graph,
  selectedThreadId = null,
  currentThreadId = null,
  foldedSubjectIds = [],
  searchMatches,
  threadMeta,
  sortBy: controlledSort,
  defaultSortBy = "recent",
  theme = "light",
  className,
  onSortChange,
  onSelectThread,
  onOpenThread,
  onToggleSubjectFold,
  onOpenChildHub,
  onAskThread,
}: HubIndexViewProps) {
  const [internalSort, setInternalSort] = useState<HubIndexSortKey>(defaultSortBy);
  const [onlyMatches, setOnlyMatches] = useState(false);

  const sortBy = controlledSort ?? internalSort;
  const handleSort = (next: HubIndexSortKey) => {
    setInternalSort(next);
    onSortChange?.(next);
  };

  const palette = GRAPH_PALETTES[theme];
  const foldedSet = useMemo(() => new Set(foldedSubjectIds), [foldedSubjectIds]);
  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of graph.subjects) map.set(s.id, s);
    return map;
  }, [graph.subjects]);

  const compareCountByThread = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of graph.cross_links) {
      map.set(c.from_thread_id, (map.get(c.from_thread_id) ?? 0) + 1);
      map.set(c.to_thread_id, (map.get(c.to_thread_id) ?? 0) + 1);
    }
    return map;
  }, [graph.cross_links]);

  const hasSearch =
    searchMatches !== undefined && Object.keys(searchMatches).length > 0;

  const filteredThreads = useMemo(() => {
    if (!hasSearch || !onlyMatches || !searchMatches) return graph.threads;
    return graph.threads.filter((t) => (searchMatches[t.thread.id] ?? 0) > 0);
  }, [graph.threads, hasSearch, onlyMatches, searchMatches]);

  const sections = useMemo(
    () => groupHubIndexBySubject(graph.subjects, filteredThreads, sortBy, threadMeta),
    [graph.subjects, filteredThreads, sortBy, threadMeta]
  );

  const totalMatchingThreads = useMemo(() => {
    if (!hasSearch || !searchMatches) return 0;
    return graph.threads.filter((t) => (searchMatches[t.thread.id] ?? 0) > 0).length;
  }, [graph.threads, hasSearch, searchMatches]);

  const isDark = theme === "dark";
  const surfaceBg = isDark ? "#0D1422" : "#F4F5F7";
  const cardBg = isDark ? "rgba(18, 26, 43, 0.78)" : "#FFFFFF";
  const borderCol = isDark ? "rgba(255, 255, 255, 0.12)" : "#D9DCE3";

  return (
    <section
      aria-label={`Hub index for ${graph.hub.title}`}
      data-testid="hub-index-view"
      data-sort={sortBy}
      className={className}
      style={{
        background: surfaceBg,
        color: palette.ink,
        padding: "20px 24px",
        fontFamily: "'Fira Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {/* Top Toolbar: Sort controls + Search filter */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "20px",
          paddingBottom: "14px",
          borderBottom: `1px solid ${borderCol}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <span
            style={{
              fontSize: "12px",
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: palette.inkMuted,
            }}
          >
            Index ({filteredThreads.length} threads)
          </span>
          {hasSearch && (
            <button
              type="button"
              aria-pressed={onlyMatches}
              onClick={() => setOnlyMatches((v) => !v)}
              style={{
                padding: "4px 10px",
                borderRadius: "999px",
                border: `1px solid ${palette.matchGlow}`,
                background: onlyMatches ? palette.matchPillBg : "transparent",
                color: onlyMatches ? palette.matchPillInk : palette.ink,
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {onlyMatches
                ? `Showing ${totalMatchingThreads} matching`
                : `Filter to ${totalMatchingThreads} matching`}
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Sort threads"
          style={{ display: "flex", alignItems: "center", gap: "6px" }}
        >
          <span style={{ fontSize: "12px", color: palette.inkMuted, marginRight: "4px" }}>
            Sort by:
          </span>
          {(
            [
              { key: "name", label: "Name" },
              { key: "recent", label: "Recent" },
              { key: "size", label: "Size" },
            ] as const
          ).map((opt) => {
            const active = sortBy === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                data-sort-option={opt.key}
                onClick={() => handleSort(opt.key)}
                style={{
                  padding: "5px 11px",
                  borderRadius: "8px",
                  border: `1px solid ${active ? palette.ink : borderCol}`,
                  background: active ? palette.ink : "transparent",
                  color: active ? (isDark ? "#0B101B" : "#FFFFFF") : palette.ink,
                  fontSize: "12.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Child Hubs Shelf (FIX #1) */}
      {graph.child_hubs.length > 0 && (
        <div
          aria-label="Child hubs"
          data-testid="hub-index-child-hubs"
          style={{ marginBottom: "24px" }}
        >
          <h3
            style={{
              margin: "0 0 10px 0",
              fontSize: "11.5px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: palette.inkMuted,
            }}
          >
            Child Hubs
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: "12px",
            }}
          >
            {graph.child_hubs.map((child) => (
              <button
                key={child.hub.id}
                type="button"
                onClick={() => onOpenChildHub?.(child)}
                style={{
                  textAlign: "left",
                  padding: "12px 14px",
                  borderRadius: "10px",
                  border: `1px solid ${borderCol}`,
                  background: cardBg,
                  color: palette.ink,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                }}
              >
                {/* Double-ring portal glyph matching Graph view */}
                <span
                  aria-hidden="true"
                  style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "999px",
                    border: `2px solid ${palette.portalOuterStroke}`,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      width: "16px",
                      height: "16px",
                      borderRadius: "999px",
                      border: `1.5px solid ${palette.portalInnerStroke}`,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "10px",
                    }}
                  >
                    ↗
                  </span>
                </span>
                <span style={{ minWidth: 0 }}>
                  <span
                    style={{
                      display: "block",
                      fontSize: "14px",
                      fontWeight: 700,
                    }}
                  >
                    {child.hub.title}
                  </span>
                  <span
                    style={{
                      display: "block",
                      fontSize: "12px",
                      color: palette.inkMuted,
                      marginTop: "2px",
                    }}
                  >
                    {child.subject_count} subjects · {child.thread_count} threads
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Color-Coded Subject Sections */}
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {sections.map((section) => {
          const subject = section.subject;
          const color = subject
            ? resolveSubjectColor(subject.color_token, theme)
            : palette.inkMuted;
          const isFolded = subject ? foldedSet.has(subject.id) : false;

          return (
            <div
              key={subject?.id ?? "unassigned"}
              data-subject-section={subject?.id ?? "unassigned"}
              style={{
                borderRadius: "12px",
                border: `1px solid ${borderCol}`,
                background: cardBg,
                overflow: "hidden",
              }}
            >
              {/* Subject Header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 16px",
                  borderLeft: `4px solid ${color}`,
                  borderBottom: isFolded ? "none" : `1px solid ${borderCol}`,
                }}
              >
                <button
                  type="button"
                  aria-expanded={!isFolded}
                  onClick={() => subject && onToggleSubjectFold?.(subject.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    color: palette.ink,
                    cursor: subject ? "pointer" : "default",
                    fontWeight: 700,
                    fontSize: "14px",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: "11px",
                      height: "11px",
                      borderRadius: "999px",
                      background: color,
                      display: "inline-block",
                    }}
                  />
                  <span>{subject ? subject.title : "General"}</span>
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: 600,
                      color: palette.inkMuted,
                    }}
                  >
                    ({section.threads.length})
                  </span>
                </button>
                {subject && (
                  <span style={{ fontSize: "12px", color: palette.inkMuted }}>
                    {isFolded ? "Folded" : "Expanded"}
                  </span>
                )}
              </div>

              {/* Thread Rows */}
              {!isFolded && (
                <ul
                  style={{
                    listStyle: "none",
                    margin: 0,
                    padding: 0,
                  }}
                >
                  {section.threads.length === 0 ? (
                    <li
                      style={{
                        padding: "14px 16px",
                        fontSize: "13px",
                        color: palette.inkMuted,
                      }}
                    >
                      No threads in this subject.
                    </li>
                  ) : (
                    section.threads.map((item, idx) => {
                      const meta = threadMeta?.[item.thread.id];
                      const isSelected = selectedThreadId === item.thread.id;
                      const isCurrent = currentThreadId === item.thread.id;
                      const isDraft =
                        item.thread.status === "draft" ||
                        item.thread.visibility === "draft";
                      const matchCount = searchMatches?.[item.thread.id] ?? 0;
                      const isMatched = hasSearch && matchCount > 0;
                      const isDimmed = hasSearch && !isMatched;
                      const isNew = Boolean(meta?.isNew || (meta?.newCount ?? 0) > 0);
                      const compareCount =
                        compareCountByThread.get(item.thread.id) ?? 0;

                      const rowSubjects = item.subject_ids
                        .map((sid) => subjectById.get(sid))
                        .filter((s): s is Subject => s !== undefined);

                      return (
                        <li
                          key={item.thread.id}
                          data-thread-row={item.thread.id}
                          style={{
                            borderTop: idx > 0 ? `1px solid ${borderCol}` : "none",
                            opacity: isDimmed ? 0.42 : 1,
                            background: isSelected
                              ? isDark
                                ? "rgba(234, 240, 250, 0.08)"
                                : "rgba(20, 22, 28, 0.04)"
                              : "transparent",
                          }}
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            aria-pressed={isSelected}
                            onClick={() => onSelectThread?.(item)}
                            onDoubleClick={() => onOpenThread?.(item)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                onOpenThread?.(item);
                              } else if (e.key === " ") {
                                e.preventDefault();
                                onSelectThread?.(item);
                              }
                            }}
                            style={{
                              padding: "13px 16px",
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "12px",
                              cursor: "pointer",
                            }}
                          >
                            <div style={{ minWidth: "220px", flex: "1 1 320px" }}>
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  gap: "8px",
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: "15px",
                                    fontWeight: 700,
                                    color: isMatched
                                      ? isDark
                                        ? palette.matchGlow
                                        : palette.ink
                                      : palette.ink,
                                  }}
                                >
                                  {item.thread.title}
                                </span>

                                {isCurrent && (
                                  <span
                                    style={{
                                      fontSize: "11px",
                                      fontWeight: 700,
                                      padding: "2px 7px",
                                      borderRadius: "999px",
                                      background: palette.ink,
                                      color: isDark ? "#0B101B" : "#FFFFFF",
                                    }}
                                  >
                                    Current
                                  </span>
                                )}

                                {isNew && (
                                  <span
                                    style={{
                                      fontSize: "11px",
                                      fontWeight: 700,
                                      padding: "2px 7px",
                                      borderRadius: "999px",
                                      background: isDark
                                        ? "rgba(79, 209, 161, 0.2)"
                                        : "#D6F0E0",
                                      color: isDark ? "#7BE0B0" : "#0E5A33",
                                    }}
                                  >
                                    {meta?.newCount ? `New (${meta.newCount})` : "New"}
                                  </span>
                                )}

                                {isDraft && (
                                  <span
                                    style={{
                                      fontSize: "11px",
                                      fontWeight: 700,
                                      padding: "2px 7px",
                                      borderRadius: "999px",
                                      border: `1px dashed ${palette.draftRing}`,
                                      color: palette.inkMuted,
                                    }}
                                  >
                                    Draft
                                  </span>
                                )}

                                {isMatched && (
                                  <span
                                    style={{
                                      fontSize: "11px",
                                      fontWeight: 700,
                                      padding: "2px 8px",
                                      borderRadius: "999px",
                                      background: palette.matchPillBg,
                                      color: palette.matchPillInk,
                                    }}
                                  >
                                    {formatMatchCountLabel(matchCount)}
                                  </span>
                                )}
                              </div>

                              {/* Multi-subject pills + meta line */}
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  gap: "8px",
                                  marginTop: "6px",
                                  fontSize: "12px",
                                  color: palette.inkMuted,
                                }}
                              >
                                <span>
                                  {item.entry_count}{" "}
                                  {item.entry_count === 1 ? "entry" : "entries"}
                                </span>
                                {meta?.dateSpan && <span>· {meta.dateSpan}</span>}
                                <span>
                                  · Updated{" "}
                                  {formatShortDate(
                                    meta?.latestUpdate ?? item.thread.updated_at
                                  )}
                                </span>
                                {compareCount > 0 && (
                                  <span>
                                    · {compareCount} compare{" "}
                                    {compareCount === 1 ? "link" : "links"}
                                  </span>
                                )}
                                {rowSubjects.length > 1 && (
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "5px",
                                    }}
                                  >
                                    {rowSubjects.map((rs) => (
                                      <span
                                        key={`${item.thread.id}-pill-${rs.id}`}
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: "4px",
                                          padding: "1px 7px",
                                          borderRadius: "999px",
                                          border: `1px solid ${resolveSubjectColor(rs.color_token, theme)}`,
                                          fontSize: "11px",
                                          color: palette.ink,
                                        }}
                                      >
                                        <span
                                          aria-hidden="true"
                                          style={{
                                            width: "6px",
                                            height: "6px",
                                            borderRadius: "999px",
                                            background: resolveSubjectColor(
                                              rs.color_token,
                                              theme
                                            ),
                                          }}
                                        />
                                        {rs.title}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Quick actions */}
                            <div style={{ display: "flex", gap: "8px" }}>
                              {onAskThread && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onAskThread(item);
                                  }}
                                  style={{
                                    padding: "6px 10px",
                                    borderRadius: "8px",
                                    border: `1px solid ${borderCol}`,
                                    background: "transparent",
                                    color: palette.ink,
                                    fontSize: "12px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  Ask
                                </button>
                              )}
                              {onOpenThread && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenThread(item);
                                  }}
                                  style={{
                                    padding: "6px 12px",
                                    borderRadius: "8px",
                                    border: `1px solid ${palette.ink}`,
                                    background: palette.ink,
                                    color: isDark ? "#0B101B" : "#FFFFFF",
                                    fontSize: "12px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  Open thread
                                </button>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })
                  )}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
