"use client";

import React from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  MESSAGES,
  Modal,
  VoiceBlock,
  formatMessage,
} from "@common-thread/ui";
import type { SearchApiResponse } from "@/lib/api";
import { useStudio } from "@/lib/studio";
import { renderHighlightedText } from "./StudioPanel";

export interface GlobalSearchOverlayProps {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  error: string | null;
  result: SearchApiResponse | null;
  onRetry?: () => void;
}

export function GlobalSearchOverlay({
  open,
  onClose,
  loading,
  error,
  result,
  onRetry,
}: GlobalSearchOverlayProps) {
  const { openStudio } = useStudio();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={result ? `Search: “${result.query}”` : "Search the record"}
      description="Grounded pointers across public threads, passages, and notes — never invents facts."
      footer={
        result ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onClose();
              openStudio({ tab: "ask", initialQuery: result.query });
            }}
          >
            Continue in Studio
          </Button>
        ) : undefined
      }
    >
      <div style={{ display: "grid", gap: 14 }}>
        {loading && <LoadingState label="Searching primary sources" lines={3} />}
        {error && (
          <ErrorState
            title="Search unavailable"
            description={error}
            onRetry={onRetry}
          />
        )}

        {!loading && result && !result.matched && (
          <Card padding="md" style={{ display: "grid", gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: "16px" }}>
              {result.noMatch?.message ?? MESSAGES.search.noMatchTitle}
            </div>
            <div style={{ fontSize: "13px", color: "var(--ink-muted)" }}>
              {formatMessage(MESSAGES.search.noMatchStats, {
                threads:
                  result.noMatch?.threadsSearched ??
                  result.searchedCounts.threadsSearched,
                entries:
                  result.noMatch?.entriesSearched ??
                  result.searchedCounts.entriesSearched,
                notes:
                  result.noMatch?.notesSearched ??
                  result.searchedCounts.notesSearched,
              })}
            </div>
            {(result.noMatch?.relatedThreads ?? []).length > 0 && (
              <div style={{ display: "grid", gap: 8, marginTop: 6 }}>
                <div className="ct-section-label">Related threads</div>
                {result.noMatch!.relatedThreads.map((rt) => (
                  <Link
                    key={rt.threadId}
                    href={`/threads/${rt.threadId}`}
                    onClick={onClose}
                    className="ct-card ct-focusable"
                    style={{
                      padding: "10px 12px",
                      textDecoration: "none",
                      display: "grid",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontWeight: 700 }}>{rt.threadTitle}</span>
                      <Badge variant="neutral">
                        {MESSAGES.search.relatedFallbackLabel}
                      </Badge>
                    </div>
                    <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                      {rt.summary}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        )}

        {!loading && result && result.matched && (
          <div style={{ display: "grid", gap: 12 }}>
            {result.topicScan && result.topicScan.threads.length > 0 && (
              <section style={{ display: "grid", gap: 8 }}>
                <div className="ct-section-label">
                  Matching threads ({result.topicScan.threads.length})
                </div>
                {result.topicScan.threads.map((t) => (
                  <Link
                    key={t.threadId}
                    href={`/threads/${t.threadId}`}
                    onClick={onClose}
                    className="ct-card ct-focusable"
                    style={{
                      padding: "10px 12px",
                      textDecoration: "none",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>{t.threadTitle}</span>
                    <Badge variant="match">
                      {t.matchCount === 1
                        ? MESSAGES.search.matchCountSingular
                        : formatMessage(MESSAGES.search.matchesCount, {
                            count: t.matchCount,
                          })}
                    </Badge>
                  </Link>
                ))}
              </section>
            )}

            {result.disagreements.length > 0 && (
              <section style={{ display: "grid", gap: 8 }}>
                {result.disagreements.map((d) => (
                  <Card
                    key={d.id}
                    padding="sm"
                    style={{
                      borderLeft: "3px solid var(--diff-removed-fg)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div>
                      <Badge variant="match">{d.label}</Badge>
                      <div style={{ fontSize: "13px", marginTop: 4 }}>
                        {d.olderTitle} ↔ {d.newerTitle}
                      </div>
                    </div>
                    <Link
                      href={`/compare?a=${d.fromRefType}:${d.fromRefId}&b=${d.toRefType}:${d.toRefId}`}
                      onClick={onClose}
                      style={{ fontWeight: 700, fontSize: "13px" }}
                    >
                      Compare →
                    </Link>
                  </Card>
                ))}
              </section>
            )}

            {result.questionResults && result.questionResults.items.length > 0 && (
              <section style={{ display: "grid", gap: 10 }}>
                <div className="ct-section-label">
                  Grounded passages (oldest first)
                </div>
                {result.questionResults.items.map((hit) => (
                  <VoiceBlock
                    key={`${hit.refType}-${hit.refId}`}
                    voice={hit.voice === "author" ? "author" : "source"}
                    quoteScale="preview"
                    label={
                      hit.voice === "author"
                        ? MESSAGES.search.commentaryLabel
                        : MESSAGES.voices.source.shortLabel
                    }
                    attribution={hit.sourceName ?? hit.title}
                    meta={hit.sourceDate ?? undefined}
                    footer={
                      hit.threadId ? (
                        <Link
                          href={`/threads/${hit.threadId}${
                            hit.entryId
                              ? `?entry=${hit.entryId}${
                                  hit.passageId ? `&passage=${hit.passageId}` : ""
                                }`
                              : ""
                          }`}
                          onClick={onClose}
                          style={{ fontSize: "12.5px", fontWeight: 700 }}
                        >
                          Open in {hit.threadTitle ?? "thread"} →
                        </Link>
                      ) : undefined
                    }
                  >
                    {renderHighlightedText(hit.text, hit.highlightSpans)}
                  </VoiceBlock>
                ))}
              </section>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
