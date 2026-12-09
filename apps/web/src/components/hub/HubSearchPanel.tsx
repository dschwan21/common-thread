"use client";

import React from "react";
import Link from "next/link";
import { Badge, Button, Card, VoiceBlock } from "@common-thread/ui";
import type { SubjectColorToken } from "@common-thread/schema";
import type {
  HubSearchApiResponse,
  LabeledSuggestedQuestion,
  SearchHighlightSpan,
} from "./types";

function renderHighlightedText(
  text: string,
  spans: SearchHighlightSpan[] | undefined
): React.ReactNode {
  if (!spans || spans.length === 0) return text;
  const sorted = [...spans]
    .filter((s) => s.start >= 0 && s.end > s.start && s.start < text.length)
    .sort((a, b) => a.start - b.start);

  if (sorted.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  sorted.forEach((span, idx) => {
    const start = Math.max(cursor, span.start);
    const end = Math.min(text.length, span.end);
    if (start > cursor) {
      nodes.push(text.slice(cursor, start));
    }
    if (end > start) {
      nodes.push(
        <mark
          key={`hl-${idx}-${start}`}
          style={{
            background: "var(--match-glow, #FFE066)",
            color: "#14161C",
            padding: "0 2px",
            borderRadius: "3px",
          }}
        >
          {text.slice(start, end)}
        </mark>
      );
      cursor = end;
    }
  });
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

export interface HubSearchPanelProps {
  result: HubSearchApiResponse;
  suggestedQuestions: LabeledSuggestedQuestion[];
  onClearSearch: () => void;
  onSelectThreadId: (threadId: string) => void;
  onRunSuggestedQuestion: (question: string) => void;
}

export function HubSearchPanel({
  result,
  suggestedQuestions,
  onClearSearch,
  onSelectThreadId,
  onRunSuggestedQuestion,
}: HubSearchPanelProps) {
  // Acceptance Test D3: No match state
  if (!result.matched) {
    const noMatch = result.noMatch;
    const counts = noMatch ?? result.searchedCounts;
    return (
      <Card
        padding="md"
        data-testid="hub-search-no-match"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
          }}
        >
          <strong style={{ fontSize: "15px" }}>
            {noMatch?.message ?? "Nothing in this record mentions it"}
          </strong>
          <Button variant="ghost" size="sm" onClick={onClearSearch}>
            Clear
          </Button>
        </div>

        {counts && (
          <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-muted)" }}>
            Searched {counts.threadsSearched}{" "}
            {counts.threadsSearched === 1 ? "thread" : "threads"},{" "}
            {counts.entriesSearched}{" "}
            {counts.entriesSearched === 1 ? "entry" : "entries"}, and{" "}
            {counts.notesSearched} {counts.notesSearched === 1 ? "note" : "notes"}.
          </p>
        )}

        {noMatch && noMatch.relatedThreads.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "var(--ink-muted)",
              }}
            >
              Related threads
            </div>
            {noMatch.relatedThreads.slice(0, 3).map((rel) => (
              <div
                key={rel.threadId}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid var(--line)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <Link
                    href={`/threads/${rel.threadId}`}
                    style={{
                      fontWeight: 700,
                      fontSize: "13.5px",
                      color: "var(--ink)",
                      textDecoration: "none",
                    }}
                  >
                    {rel.threadTitle}
                  </Link>
                  <Badge variant="neutral">{rel.label}</Badge>
                </div>
                {rel.summary && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: "12.5px",
                      color: "var(--ink-muted)",
                    }}
                  >
                    {rel.summary}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    );
  }

  // Acceptance Test D2: Question mode chronological passages rail + disagreement compare marker
  if (result.detectedMode === "question" || result.mode_used === "question") {
    const groups = result.questionResults?.groupedByThread ?? [];
    const disagreements = result.disagreements ?? [];

    return (
      <Card
        padding="md"
        data-testid="hub-search-question-results"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          maxHeight: "68vh",
          overflowY: "auto",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
          }}
        >
          <div>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                color: "var(--ink-muted)",
              }}
            >
              Question results · oldest first
            </div>
            <strong style={{ fontSize: "15px" }}>“{result.query}”</strong>
          </div>
          <Button variant="ghost" size="sm" onClick={onClearSearch}>
            Clear
          </Button>
        </div>

        {/* Disagreement markers ("These two may disagree") -> direct Compare link */}
        {disagreements.length > 0 && (
          <div
            data-testid="search-disagreement-markers"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              padding: "10px 12px",
              borderRadius: "10px",
              border: "1px dashed var(--match-glow, #FFD36B)",
              background: "rgba(255, 211, 107, 0.08)",
            }}
          >
            {disagreements.map((d) => {
              const compareHref = `/compare?a=${encodeURIComponent(`${d.fromRefType}:${d.fromRefId}`)}&b=${encodeURIComponent(`${d.toRefType}:${d.toRefId}`)}`;
              return (
                <div
                  key={d.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    <Badge variant="match">{d.label}</Badge>
                    <Link
                      href={compareHref}
                      style={{
                        fontSize: "12.5px",
                        fontWeight: 700,
                        color: "var(--ink)",
                        textDecoration: "underline",
                      }}
                    >
                      Compare side by side →
                    </Link>
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "12.5px",
                      color: "var(--ink-muted)",
                    }}
                  >
                    {d.olderDate ?? "Earlier"} ({d.olderTitle}) vs.{" "}
                    {d.newerDate ?? "Later"} ({d.newerTitle}) — {d.reason}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {/* Chronological passages grouped by thread */}
        {groups.map((group) => (
          <div
            key={group.threadId}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              paddingTop: "10px",
              borderTop: "1px solid var(--line)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
              }}
            >
              <Link
                href={`/threads/${group.threadId}`}
                style={{
                  fontWeight: 700,
                  fontSize: "14px",
                  color: "var(--ink)",
                  textDecoration: "none",
                }}
              >
                {group.threadTitle}
              </Link>
              {group.earliestDate && (
                <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
                  {group.earliestDate}
                  {group.latestDate && group.latestDate !== group.earliestDate
                    ? ` – ${group.latestDate}`
                    : ""}
                </span>
              )}
            </div>

            {group.hits.map((hit) => {
              const targetHref = hit.threadId
                ? `/threads/${hit.threadId}?${hit.entryId ? `entry=${hit.entryId}` : ""}${hit.passageId ? `&passage=${hit.passageId}` : ""}`
                : "#";
              const isNote = hit.label === "commentary" || hit.voice === "author";
              return (
                <VoiceBlock
                  key={`${hit.refType}:${hit.refId}`}
                  voice={isNote ? "author" : "source"}
                  label={isNote ? "commentary" : hit.sourceName ?? "Primary source"}
                  quoteScale="preview"
                  meta={[hit.sourceDate, hit.title].filter(Boolean).join(" · ")}
                >
                  <div>{renderHighlightedText(hit.text, hit.highlightSpans)}</div>
                  <div style={{ marginTop: "6px" }}>
                    <Link
                      href={targetHref}
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: "12px",
                        fontWeight: 600,
                        color: "var(--ink-muted)",
                      }}
                    >
                      Open in thread →
                    </Link>
                  </div>
                </VoiceBlock>
              );
            })}
          </div>
        ))}
      </Card>
    );
  }

  // Acceptance Test D1: Topic Scan results grouped by subject + clickable suggested question
  const topicScan = result.topicScan;
  const threadById = new Map(
    (topicScan?.threads ?? []).map((t) => [t.threadId, t])
  );

  return (
    <Card
      padding="md"
      data-testid="hub-search-topic-results"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        maxHeight: "64vh",
        overflowY: "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
        }}
      >
        <div>
          <div
            style={{
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--ink-muted)",
            }}
          >
            Topic scan · {topicScan?.threads.length ?? 0} matching threads
          </div>
          <strong style={{ fontSize: "15px" }}>“{result.query}”</strong>
        </div>
        <Button variant="ghost" size="sm" onClick={onClearSearch}>
          Clear
        </Button>
      </div>

      {topicScan && topicScan.subjects.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {topicScan.subjects.map((sub) => (
            <div
              key={sub.subjectId}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                paddingTop: "8px",
                borderTop: "1px solid var(--line)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Badge
                  variant="subject"
                  subjectToken={sub.colorToken as SubjectColorToken}
                >
                  {sub.title}
                </Badge>
                <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                  {sub.matchCount} {sub.matchCount === 1 ? "match" : "matches"}
                </span>
              </div>
              {sub.threadIds.map((tid) => {
                const tm = threadById.get(tid);
                if (!tm) return null;
                return (
                  <button
                    key={`${sub.subjectId}-${tid}`}
                    type="button"
                    onClick={() => onSelectThreadId(tid)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "8px",
                      padding: "7px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                      background: "transparent",
                      color: "var(--ink)",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span style={{ fontSize: "13px", fontWeight: 600 }}>
                      {tm.threadTitle}
                    </span>
                    <Badge variant="match">
                      {tm.matchCount} {tm.matchCount === 1 ? "match" : "matches"}
                    </Badge>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        topicScan?.threads.map((tm) => (
          <button
            key={tm.threadId}
            type="button"
            onClick={() => onSelectThreadId(tm.threadId)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "8px 10px",
              borderRadius: "8px",
              border: "1px solid var(--line)",
              background: "transparent",
              color: "var(--ink)",
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: "13px", fontWeight: 600 }}>
              {tm.threadTitle}
            </span>
            <Badge variant="match">
              {tm.matchCount} {tm.matchCount === 1 ? "match" : "matches"}
            </Badge>
          </button>
        ))
      )}

      {/* Clickable Suggested Question prompt alongside Topic Scan */}
      {suggestedQuestions.length > 0 && (
        <div
          style={{
            paddingTop: "10px",
            borderTop: "1px solid var(--line)",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <span
            style={{
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "var(--ink-muted)",
            }}
          >
            Ask a suggested question
          </span>
          <button
            type="button"
            onClick={() => onRunSuggestedQuestion(suggestedQuestions[0]!.question)}
            style={{
              textAlign: "left",
              padding: "8px 10px",
              borderRadius: "8px",
              border: "1px solid var(--line)",
              background: "transparent",
              color: "var(--ink)",
              fontSize: "13px",
              cursor: "pointer",
            }}
          >
            <Badge variant="neutral" style={{ marginRight: "6px" }}>
              suggested
            </Badge>
            {suggestedQuestions[0]!.question}
          </button>
        </div>
      )}
    </Card>
  );
}
