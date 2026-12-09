"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { EntryOrder, ThreadLayout } from "@common-thread/schema";
import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  EmptyState,
  EntryKindIcon,
  ErrorState,
  LoadingState,
  MESSAGES,
  Modal,
  RailStop,
  SegmentedControl,
  SymbolKey,
  VoiceBlock,
  type BreadcrumbItem,
} from "@common-thread/ui";
import {
  ApiError,
  apiFetch,
  type HubGraphResponse,
  type ThreadDetailResponse,
} from "@/lib/api";
import { useAudioPlayer } from "@/lib/audio";
import { useAuth } from "@/lib/auth";
import { useStudio } from "@/lib/studio";
import { EntryDetailInspector } from "./EntryDetailInspector";

const LAYOUT_OPTIONS = [
  { value: "line" as ThreadLayout, label: MESSAGES.nav.lineView },
  { value: "reader" as ThreadLayout, label: MESSAGES.nav.readerView },
  { value: "sources" as ThreadLayout, label: MESSAGES.nav.sourcesView },
] as const;

const ORDER_OPTIONS = [
  { value: "source_date" as EntryOrder, label: "Source date" },
  { value: "event_date" as EntryOrder, label: "Event date" },
] as const;

function getEntryDate(
  entry: ThreadDetailResponse["entries"][number]["entry"],
  order: EntryOrder,
): string {
  if (order === "event_date") {
    return entry.event_date ?? entry.source_date ?? entry.added_at.slice(0, 10);
  }
  return entry.source_date ?? entry.event_date ?? entry.added_at.slice(0, 10);
}

function getYear(dateStr: string): string {
  const m = /^(\d{4})/.exec(dateStr);
  return m ? m[1]! : "Undated";
}

export function ThreadViewClient({
  threadId,
  embed = false,
}: {
  threadId: string;
  embed?: boolean;
}) {
  const searchParams = useSearchParams();
  const initialEntryParam = searchParams.get("entry");
  const initialPassageParam = searchParams.get("passage");

  const { spaces } = useAuth();
  const { playTarget, activeEntryId, activePassageId } = useAudioPlayer();
  const { openStudio } = useStudio();

  const [detail, setDetail] = useState<ThreadDetailResponse | null>(null);
  const [hubBreadcrumbs, setHubBreadcrumbs] = useState<
    Array<{ id: string; title: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [layout, setLayout] = useState<ThreadLayout>("line");
  const [order, setOrder] = useState<EntryOrder>("source_date");
  const [keyMomentsOnly, setKeyMomentsOnly] = useState(false);

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(
    initialEntryParam,
  );
  const [selectedPassageId, setSelectedPassageId] = useState<string | null>(
    initialPassageParam,
  );
  const [autoOpenRespond, setAutoOpenRespond] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  const loadThread = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<ThreadDetailResponse>(
        `/v1/threads/${threadId}`,
      );
      setDetail(data);
      setLayout(data.thread.layout_default || "line");
      setOrder(
        data.thread.entry_order === "event_date" ? "event_date" : "source_date",
      );

      // Load nested hub breadcrumbs
      try {
        const graph = await apiFetch<HubGraphResponse>(
          `/v1/hubs/${data.hub.id}/graph`,
        );
        setHubBreadcrumbs(graph.breadcrumbs ?? []);
      } catch {
        setHubBreadcrumbs([{ id: data.hub.id, title: data.hub.title }]);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError("Thread not found or visible only to space members.");
      } else {
        setError(
          err instanceof Error ? err.message : "Could not load thread.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [threadId]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  // Sync URL query params (`?entry=&passage=`)
  useEffect(() => {
    if (initialEntryParam) setSelectedEntryId(initialEntryParam);
    if (initialPassageParam) setSelectedPassageId(initialPassageParam);
  }, [initialEntryParam, initialPassageParam]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const check = () => setIsMobile(window.innerWidth < 900);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const orderedEntries = useMemo(() => {
    if (!detail) return [];
    const filtered = keyMomentsOnly
      ? detail.entries.filter((e) => e.entry.is_key_moment)
      : detail.entries;

    return [...filtered].sort((a, b) => {
      if (detail.thread.entry_order === "manual" && detail.sections.length > 0) {
        return a.entry.position_in_thread - b.entry.position_in_thread;
      }
      const da = getEntryDate(a.entry, order);
      const db = getEntryDate(b.entry, order);
      const cmp = da.localeCompare(db);
      return cmp !== 0
        ? cmp
        : a.entry.position_in_thread - b.entry.position_in_thread;
    });
  }, [detail, keyMomentsOnly, order]);

  // Ensure Sources view always has a selected entry (while preserving existing selection on switch — B2)
  useEffect(() => {
    if (layout === "sources" && !selectedEntryId && orderedEntries[0]) {
      setSelectedEntryId(orderedEntries[0].entry.id);
    }
  }, [layout, selectedEntryId, orderedEntries]);

  // Keyboard j/k navigation in Sources view
  useEffect(() => {
    if (layout !== "sources" || orderedEntries.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const curIdx = orderedEntries.findIndex(
        (item) => item.entry.id === selectedEntryId,
      );
      if (e.key === "j") {
        e.preventDefault();
        const next = orderedEntries[Math.min(orderedEntries.length - 1, curIdx + 1)];
        if (next) setSelectedEntryId(next.entry.id);
      } else if (e.key === "k") {
        e.preventDefault();
        const prev = orderedEntries[Math.max(0, curIdx - 1)];
        if (prev) setSelectedEntryId(prev.entry.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout, orderedEntries, selectedEntryId]);

  // Collect deduplicated compare links referencing entries/passages in this thread
  const compareLinks = useMemo(() => {
    if (!detail) return [];
    const seen = new Set<string>();
    const list: Array<{
      id: string;
      label: string;
      fromType: string;
      fromId: string;
      toType: string;
      toId: string;
    }> = [];
    for (const item of detail.entries) {
      for (const lnk of item.links) {
        if (seen.has(lnk.id)) continue;
        seen.add(lnk.id);
        list.push({
          id: lnk.id,
          label: lnk.label,
          fromType: lnk.from_ref_type,
          fromId: lnk.from_ref_id,
          toType: lnk.to_ref_type,
          toId: lnk.to_ref_id,
        });
      }
    }
    return list;
  }, [detail]);

  const handleCopyLink = (entryId: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/threads/${threadId}?entry=${entryId}`;
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(entryId);
    setTimeout(() => setCopiedId((prev) => (prev === entryId ? null : prev)), 1800);
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 24px" }}>
        <LoadingState label="Loading thread" lines={6} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "48px 24px" }}>
        <ErrorState
          title="Thread unavailable"
          description={error ?? "This thread could not be found."}
          onRetry={() => void loadThread()}
        />
      </div>
    );
  }

  const primarySubject =
    detail.subjects.find((s) => s.is_primary)?.subject ??
    detail.subjects[0]?.subject ??
    null;
  const railColor = primarySubject
    ? `var(--${primarySubject.color_token})`
    : "var(--ink)";

  const isMember = spaces.some((s) => s.space.id === detail.space.id);

  // Date span & counts
  const allDates = orderedEntries
    .map((e) => getEntryDate(e.entry, order))
    .filter(Boolean)
    .sort();
  const dateSpan =
    allDates.length >= 2
      ? `${getYear(allDates[0]!)} – ${getYear(allDates[allDates.length - 1]!)}`
      : allDates[0]
        ? getYear(allDates[0])
        : "—";
  const stopCount = orderedEntries.length + detail.notes.length;

  const sectionById = new Map(detail.sections.map((s) => [s.id, s]));

  const breadcrumbs: BreadcrumbItem[] = [
    {
      id: detail.space.id,
      label: detail.space.handle,
      href: `/spaces/${detail.space.handle}`,
      kind: "space",
    },
    ...(hubBreadcrumbs.length > 0
      ? hubBreadcrumbs.map((hb, idx) => ({
          id: hb.id,
          label: hb.title,
          href: `/hubs/${hb.id}`,
          kind: idx === 0 ? ("hub" as const) : ("child-hub" as const),
        }))
      : [
          {
            id: detail.hub.id,
            label: detail.hub.title,
            href: `/hubs/${detail.hub.id}`,
            kind: "hub" as const,
          },
        ]),
    {
      id: detail.thread.id,
      label: detail.thread.title,
      kind: "thread",
    },
  ];

  // Build section/year headers while iterating entries
  let lastYear = "";
  let lastSectionId: string | null = null;

  return (
    <div
      style={{
        maxWidth: 1280,
        margin: "0 auto",
        padding: embed ? "18px 16px 32px" : "28px 24px 72px",
        display: "grid",
        gap: 24,
      }}
    >
      {/* Breadcrumb + Thread Header */}
      <header style={{ display: "grid", gap: 12 }}>
        {!embed && <Breadcrumb items={breadcrumbs} />}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ display: "grid", gap: 8, maxWidth: 820 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {detail.subjects.map((s) => (
                <Badge
                  key={s.subject.id}
                  variant="subject"
                  subjectToken={s.subject.color_token}
                >
                  {s.subject.title}
                </Badge>
              ))}
              {detail.thread.status === "draft" && (
                <Badge variant="draft">Draft</Badge>
              )}
            </div>
            <h1 className="ct-thread-title" style={{ margin: 0 }}>
              {detail.thread.title}
            </h1>
            {detail.thread.summary && (
              <p
                style={{
                  margin: 0,
                  fontSize: "17px",
                  lineHeight: 1.5,
                  color: "var(--ink-muted)",
                }}
              >
                {detail.thread.summary}
              </p>
            )}
          </div>

          {!embed && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Button
                variant="primary"
                size="md"
                onClick={() =>
                  void playTarget({
                    target_type: "thread",
                    target_id: detail.thread.id,
                    title: detail.thread.title,
                  })
                }
              >
                Listen
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() =>
                  openStudio({
                    tab: "ask",
                    threadId: detail.thread.id,
                    hubId: detail.hub.id,
                    scopeLabel: detail.thread.title,
                  })
                }
              >
                Ask this thread
              </Button>
              {isMember && (
                <Link
                  href={`/author/threads/${detail.thread.id}`}
                  className="ct-btn ct-btn--subtle ct-btn--md ct-focusable"
                >
                  Edit thread
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Content Grid: Side Panel + Active Layout */}
      <div className={embed ? undefined : "ct-thread-shell"}>
        {/* Side Panel */}
        {!embed && (
          <aside
            aria-label="Thread controls and metadata"
            style={{ display: "grid", gap: 16 }}
          >
            <Card padding="md" style={{ display: "grid", gap: 14 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                }}
              >
                <div>
                  <div className="ct-meta-line">Stops</div>
                  <div style={{ fontSize: "20px", fontWeight: 800 }}>
                    {stopCount}
                  </div>
                </div>
                <div>
                  <div className="ct-meta-line">Span</div>
                  <div style={{ fontSize: "16px", fontWeight: 700, marginTop: 3 }}>
                    {dateSpan}
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <div className="ct-section-label">Layout</div>
                <SegmentedControl
                  ariaLabel="Thread layout"
                  value={layout}
                  onChange={setLayout}
                  options={LAYOUT_OPTIONS}
                  size="sm"
                />
              </div>

              <div style={{ display: "grid", gap: 6 }}>
                <div className="ct-section-label">Order by</div>
                <SegmentedControl
                  ariaLabel="Entry order"
                  value={order}
                  onChange={setOrder}
                  options={ORDER_OPTIONS}
                  size="sm"
                />
              </div>

              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: "13.5px",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={keyMomentsOnly}
                  onChange={(e) => setKeyMomentsOnly(e.target.checked)}
                />
                <span>Key Moments only</span>
              </label>

              {compareLinks.length > 0 && (
                <div
                  style={{
                    paddingTop: 10,
                    borderTop: "1px solid var(--line)",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div className="ct-section-label">
                    Comparisons ({compareLinks.length})
                  </div>
                  {compareLinks.map((cl) => (
                    <Link
                      key={cl.id}
                      href={`/compare?a=${cl.fromType}:${cl.fromId}&b=${cl.toType}:${cl.toId}`}
                      className="ct-focusable"
                      style={{
                        fontSize: "13px",
                        fontWeight: 600,
                        textDecoration: "underline",
                      }}
                    >
                      ↔ {cl.label}
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            {/* Plain-language Rail Symbol Key (Acceptance Test I2) */}
            <Card padding="md">
              <SymbolKey variant="rail" />
            </Card>
          </aside>
        )}

        {/* Active View Surface */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              layout !== "sources" && selectedEntryId && !isMobile
                ? "minmax(0, 1fr) minmax(340px, 440px)"
                : "minmax(0, 1fr)",
            gap: 24,
            alignItems: "start",
          }}
        >
          {/* LINE LAYOUT */}
          {layout === "line" && (
            <div data-testid="thread-layout-line" style={{ display: "grid", gap: 20 }}>
              {/* Thread-level Author Notes (filled dot, directly on page background in Fira Sans) */}
              {detail.notes.map((note) => (
                <div
                  key={note.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "34px minmax(0, 1fr)",
                    gap: 14,
                    alignItems: "start",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      paddingTop: 6,
                    }}
                  >
                    <RailStop kind="author" label="Author framing note" />
                  </div>
                  <div style={{ display: "grid", gap: 4 }}>
                    <span className="ct-section-label">
                      {note.framing_tag ?? MESSAGES.voices.author.label}
                    </span>
                    <div className="ct-voice-author">{note.body}</div>
                  </div>
                </div>
              ))}

              {/* Compare Arcs Banner on left rail when compare links exist */}
              {compareLinks.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 14px",
                    borderRadius: "var(--radius-md)",
                    border: "1px dashed var(--ink-muted)",
                    background: "var(--btn-subtle-bg)",
                  }}
                >
                  <svg
                    width={28}
                    height={16}
                    viewBox="0 0 28 16"
                    aria-hidden="true"
                  >
                    <path
                      d="M2 13 Q14 1 26 13"
                      fill="none"
                      stroke="var(--ink)"
                      strokeWidth="1.8"
                      strokeDasharray="2.5 2.5"
                    />
                  </svg>
                  <span className="ct-meta-line">Compare links:</span>
                  {compareLinks.map((cl) => (
                    <Link
                      key={cl.id}
                      href={`/compare?a=${cl.fromType}:${cl.fromId}&b=${cl.toType}:${cl.toId}`}
                      className="ct-badge ct-badge--match ct-focusable"
                      style={{ textDecoration: "none" }}
                    >
                      {cl.label} →
                    </Link>
                  ))}
                </div>
              )}

              {orderedEntries.length === 0 ? (
                <EmptyState
                  title="No entries match this filter"
                  description="Clear the Key Moments filter or add primary-source entries to this thread."
                />
              ) : (
                <div style={{ position: "relative", display: "grid", gap: 18 }}>
                  {/* Vertical rail line colored by primary subject */}
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: 16,
                      top: 12,
                      bottom: 12,
                      width: 2,
                      backgroundColor: railColor,
                      opacity: 0.55,
                    }}
                  />

                  {orderedEntries.map((item, idx) => {
                    const dateStr = getEntryDate(item.entry, order);
                    const year = getYear(dateStr);
                    const showYear = year !== lastYear;
                    lastYear = year;

                    const section = item.entry.section_id
                      ? sectionById.get(item.entry.section_id)
                      : null;
                    const showSection =
                      section && section.id !== lastSectionId;
                    if (section) lastSectionId = section.id;

                    const isSelected = selectedEntryId === item.entry.id;
                    const isAudioCurrent =
                      activeEntryId === item.entry.id ||
                      item.passages.some((p) => p.id === activePassageId);
                    const isNewest = idx === orderedEntries.length - 1;
                    const quoteText =
                      item.passages[0]?.text ??
                      item.current_version?.quote_summary ??
                      item.current_version?.body ??
                      "";

                    return (
                      <React.Fragment key={item.entry.id}>
                        {showSection && section && (
                          <div
                            style={{
                              paddingLeft: 48,
                              paddingTop: 8,
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                            }}
                          >
                            <Badge variant="ink">
                              {section.kind === "phase"
                                ? "Phase"
                                : "Event group"}
                            </Badge>
                            <span
                              style={{
                                fontWeight: 800,
                                fontSize: "17px",
                                letterSpacing: "-0.01em",
                              }}
                            >
                              {section.title}
                            </span>
                            {section.event_date && (
                              <span className="ct-meta-line">
                                {section.event_date}
                              </span>
                            )}
                          </div>
                        )}

                        {showYear && (
                          <div
                            style={{
                              paddingLeft: 48,
                              fontFamily: "var(--font-sans)",
                              fontSize: "13px",
                              fontWeight: 800,
                              letterSpacing: "0.14em",
                              color: "var(--ink-muted)",
                              textTransform: "uppercase",
                            }}
                          >
                            {year}
                          </div>
                        )}

                        <div
                          data-entry-id={item.entry.id}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "34px minmax(0, 1fr)",
                            gap: 14,
                            alignItems: "start",
                          }}
                        >
                          {/* Rail Stop + Dotted Compare Arc hint */}
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              paddingTop: 14,
                              position: "relative",
                              zIndex: 1,
                            }}
                          >
                            <RailStop
                              kind={
                                detail.thread.status === "draft"
                                  ? "draft"
                                  : "source"
                              }
                              active={isSelected || isAudioCurrent}
                              isKeyMoment={item.entry.is_key_moment}
                              subjectColor={railColor}
                              label={item.entry.title}
                              onClick={() => {
                                setAutoOpenRespond(false);
                                setSelectedEntryId(item.entry.id);
                              }}
                            />
                          </div>

                          <div style={{ display: "grid", gap: 12 }}>
                            <Card
                              as="article"
                              padding="md"
                              data-audio-active={
                                isAudioCurrent ? "true" : undefined
                              }
                              style={{
                                borderColor: isSelected
                                  ? "var(--ink)"
                                  : undefined,
                                display: "grid",
                                gap: 10,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                }}
                              >
                                <div
                                  style={{
                                    display: "inline-flex",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    gap: 8,
                                  }}
                                >
                                  <EntryKindIcon
                                    kind={item.entry.kind}
                                    showLabel
                                  />
                                  <span className="ct-meta-line">{dateStr}</span>
                                  {isNewest && <Badge variant="ink">New</Badge>}
                                  {item.entry.is_key_moment && (
                                    <Badge variant="match">Key moment</Badge>
                                  )}
                                  {item.entry.withdrawn_at && (
                                    <Badge variant="removed">
                                      {MESSAGES.history.sourceWithdrawn}
                                    </Badge>
                                  )}
                                </div>

                                {item.links.length > 0 && (
                                  <Link
                                    href={`/compare?a=${item.links[0]!.from_ref_type}:${item.links[0]!.from_ref_id}&b=${item.links[0]!.to_ref_type}:${item.links[0]!.to_ref_id}`}
                                    className="ct-badge ct-badge--match ct-focusable"
                                    style={{ textDecoration: "none" }}
                                  >
                                    ↔ {item.links[0]!.label}
                                  </Link>
                                )}
                              </div>

                              <h2 className="ct-card-title" style={{ margin: 0 }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAutoOpenRespond(false);
                                    setSelectedEntryId(item.entry.id);
                                  }}
                                  className="ct-focusable"
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    padding: 0,
                                    textAlign: "left",
                                    font: "inherit",
                                    color: "inherit",
                                    cursor: "pointer",
                                  }}
                                >
                                  {item.entry.title}
                                </button>
                              </h2>

                              {quoteText && (
                                <blockquote
                                  className={
                                    item.entry.kind === "record"
                                      ? "ct-voice-source ct-voice-source--record"
                                      : "ct-voice-source"
                                  }
                                  style={{ margin: 0 }}
                                >
                                  “{quoteText}”
                                </blockquote>
                              )}

                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 10,
                                  paddingTop: 8,
                                  borderTop: "1px solid var(--line)",
                                  fontSize: "13px",
                                  color: "var(--ink-muted)",
                                }}
                              >
                                <span>
                                  {item.entry.source_name}
                                  {item.response_count > 0 && (
                                    <>
                                      {" · "}
                                      <strong>
                                        {item.response_count}{" "}
                                        {item.response_count === 1
                                          ? "response"
                                          : "responses"}
                                      </strong>
                                    </>
                                  )}
                                </span>

                                <div
                                  style={{
                                    display: "inline-flex",
                                    flexWrap: "wrap",
                                    gap: 6,
                                  }}
                                >
                                  <Button
                                    variant="subtle"
                                    size="sm"
                                    onClick={() => {
                                      setAutoOpenRespond(false);
                                      setSelectedEntryId(item.entry.id);
                                    }}
                                  >
                                    Open
                                  </Button>
                                  {item.entry.source_url && (
                                    <a
                                      href={item.entry.source_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="ct-btn ct-btn--ghost ct-btn--sm ct-focusable"
                                    >
                                      Original link ↗
                                    </a>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleCopyLink(item.entry.id)}
                                  >
                                    {copiedId === item.entry.id
                                      ? "Copied"
                                      : "Copy link"}
                                  </Button>
                                  {!embed && (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => {
                                        setSelectedEntryId(item.entry.id);
                                        setAutoOpenRespond(true);
                                      }}
                                    >
                                      Respond
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </Card>

                            {/* Entry-level Author Notes directly on page background in Fira Sans */}
                            {item.notes.map((n) => (
                              <div
                                key={n.id}
                                style={{
                                  paddingLeft: 12,
                                  borderLeft: `3px solid ${railColor}`,
                                  display: "grid",
                                  gap: 4,
                                }}
                              >
                                <span className="ct-section-label">
                                  {n.framing_tag ?? MESSAGES.voices.author.label}
                                </span>
                                <div className="ct-voice-author">{n.body}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* READER LAYOUT */}
          {layout === "reader" && (
            <div
              data-testid="thread-layout-reader"
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "36px minmax(0, 740px)",
                gap: 20,
                alignItems: "start",
              }}
            >
              {/* Fixed Mini-line on left edge jumping on click */}
              {!isMobile && (
                <nav
                  aria-label="Reading rail"
                  style={{
                    position: "sticky",
                    top: 90,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  {orderedEntries.map((item) => (
                    <RailStop
                      key={item.entry.id}
                      kind={
                        detail.thread.status === "draft" ? "draft" : "source"
                      }
                      active={selectedEntryId === item.entry.id}
                      isKeyMoment={item.entry.is_key_moment}
                      subjectColor={railColor}
                      label={item.entry.title}
                      onClick={() => {
                        setSelectedEntryId(item.entry.id);
                        document
                          .getElementById(`reader-entry-${item.entry.id}`)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                    />
                  ))}
                </nav>
              )}

              <article style={{ display: "grid", gap: 28 }}>
                {detail.notes.map((note) => (
                  <div
                    key={note.id}
                    style={{
                      paddingLeft: 16,
                      borderLeft: `3px solid ${railColor}`,
                      display: "grid",
                      gap: 6,
                    }}
                  >
                    <span className="ct-section-label">
                      {note.framing_tag ?? MESSAGES.voices.author.label}
                    </span>
                    <div className="ct-voice-author">{note.body}</div>
                  </div>
                ))}

                {orderedEntries.map((item) => {
                  const section = item.entry.section_id
                    ? sectionById.get(item.entry.section_id)
                    : null;
                  const showSection = section && section.id !== lastSectionId;
                  if (section) lastSectionId = section.id;

                  return (
                    <React.Fragment key={item.entry.id}>
                      {showSection && section && (
                        <div
                          style={{
                            paddingTop: 12,
                            borderTop: "2px solid var(--line)",
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <Badge variant="ink">
                            {section.kind === "phase" ? "Phase" : "Event group"}
                          </Badge>
                          <h2 style={{ margin: 0, fontSize: "22px", fontWeight: 800 }}>
                            {section.title}
                          </h2>
                        </div>
                      )}

                      <section
                        id={`reader-entry-${item.entry.id}`}
                        data-entry-id={item.entry.id}
                        style={{ display: "grid", gap: 12 }}
                      >
                        <VoiceBlock
                          voice="source"
                          quoteScale={
                            item.entry.kind === "record" ? "record" : "card"
                          }
                          attribution={item.entry.source_name}
                          meta={getEntryDate(item.entry, order)}
                          headerExtra={
                            <EntryKindIcon kind={item.entry.kind} showLabel />
                          }
                          footer={
                            <>
                              <span style={{ fontSize: "13px", fontWeight: 700 }}>
                                {item.entry.title}
                              </span>
                              <div style={{ display: "flex", gap: 8 }}>
                                <Button
                                  variant="subtle"
                                  size="sm"
                                  onClick={() => {
                                    setAutoOpenRespond(false);
                                    setSelectedEntryId(item.entry.id);
                                  }}
                                >
                                  Context
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedEntryId(item.entry.id);
                                    setAutoOpenRespond(true);
                                  }}
                                >
                                  Respond
                                </Button>
                              </div>
                            </>
                          }
                        >
                          {item.current_version?.body ?? ""}
                        </VoiceBlock>

                        {item.notes.map((n) => (
                          <div
                            key={n.id}
                            style={{
                              paddingLeft: 16,
                              borderLeft: `3px solid ${railColor}`,
                              display: "grid",
                              gap: 4,
                            }}
                          >
                            <span className="ct-section-label">
                              {n.framing_tag ?? MESSAGES.voices.author.label}
                            </span>
                            <div className="ct-voice-author">{n.body}</div>
                          </div>
                        ))}
                      </section>
                    </React.Fragment>
                  );
                })}
              </article>
            </div>
          )}

          {/* SOURCES LAYOUT (2-pane rail + full inspector with j/k nav) */}
          {layout === "sources" && (
            <div data-testid="thread-layout-sources" className="ct-sources-grid">
              <div style={{ display: "grid", gap: 8 }}>
                <div
                  className="ct-meta-line"
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span>Primary sources ({orderedEntries.length})</span>
                  <span style={{ fontFamily: "var(--font-mono)" }}>j / k</span>
                </div>
                {orderedEntries.map((item) => {
                  const selected = selectedEntryId === item.entry.id;
                  return (
                    <button
                      key={item.entry.id}
                      type="button"
                      onClick={() => {
                        setAutoOpenRespond(false);
                        setSelectedEntryId(item.entry.id);
                      }}
                      className="ct-card ct-focusable"
                      style={{
                        padding: "12px 14px",
                        textAlign: "left",
                        cursor: "pointer",
                        borderColor: selected ? "var(--ink)" : undefined,
                        borderLeft: selected
                          ? `4px solid ${railColor}`
                          : undefined,
                        display: "grid",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <EntryKindIcon kind={item.entry.kind} showLabel />
                        <span className="ct-meta-line">
                          {getEntryDate(item.entry, order)}
                        </span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: "14.5px" }}>
                        {item.entry.title}
                      </div>
                      <div
                        style={{
                          fontSize: "12.5px",
                          color: "var(--ink-muted)",
                        }}
                      >
                        {item.entry.source_name}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div>
                {selectedEntryId ? (
                  <EntryDetailInspector
                    entryId={selectedEntryId}
                    highlightedPassageId={selectedPassageId}
                    autoOpenRespond={autoOpenRespond}
                    inline
                  />
                ) : (
                  <EmptyState
                    title="Select a source"
                    description="Choose any primary-source entry on the left (or press j / k) to inspect its full provenance."
                  />
                )}
              </div>
            </div>
          )}

          {/* Side-panel Entry Detail on desktop in Line/Reader layouts */}
          {layout !== "sources" && selectedEntryId && !isMobile && (
            <EntryDetailInspector
              entryId={selectedEntryId}
              highlightedPassageId={selectedPassageId}
              autoOpenRespond={autoOpenRespond}
              onClose={() => {
                setSelectedEntryId(null);
                setAutoOpenRespond(false);
              }}
            />
          )}
        </div>
      </div>

      {/* Modal Entry Detail on phone (< 900px) in Line/Reader layouts */}
      {layout !== "sources" && selectedEntryId && isMobile && (
        <Modal
          open={true}
          onClose={() => {
            setSelectedEntryId(null);
            setAutoOpenRespond(false);
          }}
          title="Entry detail & context"
        >
          <EntryDetailInspector
            entryId={selectedEntryId}
            highlightedPassageId={selectedPassageId}
            autoOpenRespond={autoOpenRespond}
            inline
          />
        </Modal>
      )}
    </div>
  );
}
