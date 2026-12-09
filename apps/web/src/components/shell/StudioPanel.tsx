"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SEED_IDS } from "@common-thread/fixtures";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  MESSAGES,
  StudioDrawer,
  VoiceBlock,
  formatMessage,
} from "@common-thread/ui";
import {
  apiFetch,
  type DisagreementCandidate,
  type HighlightSpan,
  type LinkSuggestionItem,
  type SearchApiResponse,
  type SuggestedQuestionsResponse,
} from "@/lib/api";
import { useAudioPlayer } from "@/lib/audio";
import { useStudio } from "@/lib/studio";

export function renderHighlightedText(
  text: string,
  spans: readonly HighlightSpan[],
): React.ReactNode {
  if (!spans || spans.length === 0) return text;
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < sorted.length; i++) {
    const span = sorted[i]!;
    const start = Math.max(cursor, Math.min(text.length, span.start));
    const end = Math.max(start, Math.min(text.length, span.end));
    if (start > cursor) {
      parts.push(text.slice(cursor, start));
    }
    if (end > start) {
      parts.push(
        <mark key={`${start}-${end}-${i}`} className="ct-match-highlight">
          {text.slice(start, end)}
        </mark>,
      );
    }
    cursor = end;
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

export function StudioPanel() {
  const {
    isOpen,
    activeTab,
    scope,
    initialQuery,
    closeStudio,
    setActiveTab,
    openStudio,
  } = useStudio();
  const { state: audioState, playTarget, togglePlay, seekToChunk } =
    useAudioPlayer();

  const [query, setQuery] = useState("");
  const [includeNotes, setIncludeNotes] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<SearchApiResponse | null>(
    null,
  );

  const [suggested, setSuggested] = useState<
    SuggestedQuestionsResponse["questions"]
  >([]);
  const [suggestedLoading, setSuggestedLoading] = useState(false);

  const [disagreements, setDisagreements] = useState<LinkSuggestionItem[]>([]);
  const [disagreementsLoading, setDisagreementsLoading] = useState(false);

  const effectiveHubId = scope.hubId ?? SEED_IDS.hubs.housingPolicy;
  const effectiveThreadId = scope.threadId ?? SEED_IDS.threads.rentPricingSoftware;

  const buildScopeParam = useCallback(() => {
    if (scope.threadId) return `thread:${scope.threadId}`;
    if (scope.hubId) return `hub:${scope.hubId}`;
    if (scope.spaceId) return `space:${scope.spaceId}`;
    return "";
  }, [scope.hubId, scope.spaceId, scope.threadId]);

  const runSearch = useCallback(
    async (q: string, notesToggle = includeNotes) => {
      const trimmed = q.trim();
      if (!trimmed) return;
      setSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({
          q: trimmed,
          mode: "question",
          includeNotes: notesToggle ? "true" : "false",
        });
        const scopeVal = buildScopeParam();
        if (scopeVal) params.set("scope", scopeVal);
        const res = await apiFetch<SearchApiResponse>(
          `/v1/search?${params.toString()}`,
        );
        setSearchResult(res);
      } catch (err) {
        setSearchError(
          err instanceof Error ? err.message : "Could not search the record.",
        );
      } finally {
        setSearching(false);
      }
    },
    [buildScopeParam, includeNotes],
  );

  // Run initial query whenever opened with one
  useEffect(() => {
    if (isOpen && initialQuery.trim()) {
      setQuery(initialQuery);
      void runSearch(initialQuery);
    }
  }, [isOpen, initialQuery, runSearch]);

  // Load suggested questions when drawer opens or hub changes
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setSuggestedLoading(true);
    void apiFetch<SuggestedQuestionsResponse>(
      `/v1/hubs/${effectiveHubId}/suggested-questions`,
    )
      .then((res) => {
        if (!cancelled) setSuggested(res.questions ?? []);
      })
      .catch(() => {
        if (!cancelled) setSuggested([]);
      })
      .finally(() => {
        if (!cancelled) setSuggestedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, effectiveHubId]);

  // Load thread disagreement suggestions
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setDisagreementsLoading(true);
    void apiFetch<{ thread_id: string; suggestions: LinkSuggestionItem[] }>(
      `/v1/links/suggestions?thread=${effectiveThreadId}`,
    )
      .then((res) => {
        if (!cancelled) setDisagreements(res.suggestions ?? []);
      })
      .catch(() => {
        if (!cancelled) setDisagreements([]);
      })
      .finally(() => {
        if (!cancelled) setDisagreementsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, effectiveThreadId]);

  if (!isOpen) return null;

  const questionHits = searchResult?.questionResults?.items ?? [];
  const searchDisagreements: DisagreementCandidate[] =
    searchResult?.disagreements ?? [];

  const askContent = (
    <div style={{ display: "grid", gap: 14 }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        style={{ display: "grid", gap: 8 }}
      >
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask a question about this record…"
            aria-label="Ask a question"
            className="ct-focusable"
            style={{
              flex: 1,
              padding: "8px 10px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--surface-1-border)",
              background: "var(--surface-1)",
              color: "var(--ink)",
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
            }}
          />
          <Button type="submit" variant="primary" size="sm" loading={searching}>
            Ask
          </Button>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: "12px",
            color: "var(--ink-muted)",
          }}
        >
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={(e) => {
                setIncludeNotes(e.target.checked);
                if (query.trim()) void runSearch(query, e.target.checked);
              }}
            />
            <span>{MESSAGES.search.includeAuthorNotes}</span>
          </label>
          {scope.label && <Badge variant="neutral">{scope.label}</Badge>}
        </div>
      </form>

      {searching && <LoadingState label="Searching record" lines={3} />}
      {searchError && (
        <ErrorState
          title="Search failed"
          description={searchError}
          onRetry={() => void runSearch(query)}
        />
      )}

      {!searching && searchResult && !searchResult.matched && (
        <Card padding="sm" style={{ display: "grid", gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: "14.5px" }}>
            {searchResult.noMatch?.message ?? MESSAGES.search.noMatchTitle}
          </div>
          <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
            {formatMessage(MESSAGES.search.noMatchStats, {
              threads:
                searchResult.noMatch?.threadsSearched ??
                searchResult.searchedCounts.threadsSearched,
              entries:
                searchResult.noMatch?.entriesSearched ??
                searchResult.searchedCounts.entriesSearched,
              notes:
                searchResult.noMatch?.notesSearched ??
                searchResult.searchedCounts.notesSearched,
            })}
          </div>
          {(searchResult.noMatch?.relatedThreads ?? []).length > 0 && (
            <div style={{ display: "grid", gap: 6, marginTop: 4 }}>
              <div className="ct-section-label">Related threads</div>
              {searchResult.noMatch!.relatedThreads.map((rt) => (
                <Link
                  key={rt.threadId}
                  href={`/threads/${rt.threadId}`}
                  onClick={closeStudio}
                  className="ct-card ct-focusable"
                  style={{
                    padding: "8px 10px",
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
                      gap: 6,
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: "13.5px" }}>
                      {rt.threadTitle}
                    </span>
                    <Badge variant="neutral">
                      {MESSAGES.search.relatedFallbackLabel}
                    </Badge>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      )}

      {!searching && searchResult && searchResult.matched && (
        <div style={{ display: "grid", gap: 12 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span className="ct-meta-line">
              {questionHits.length} grounded pointers (oldest first)
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void playTarget({
                  target_type: "thread",
                  target_id:
                    questionHits[0]?.threadId ?? effectiveThreadId,
                  title: `Results: ${searchResult.query}`,
                })
              }
            >
              Listen to results
            </Button>
          </div>

          {/* Disagreement markers */}
          {searchDisagreements.map((d) => (
            <Card
              key={d.id}
              padding="sm"
              style={{
                borderLeft: "3px solid var(--diff-removed-fg)",
                display: "grid",
                gap: 6,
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
                <Badge variant="match">{d.label}</Badge>
                <Link
                  href={`/compare?a=${d.fromRefType}:${d.fromRefId}&b=${d.toRefType}:${d.toRefId}`}
                  onClick={closeStudio}
                  style={{
                    fontSize: "12.5px",
                    fontWeight: 700,
                    textDecoration: "underline",
                  }}
                >
                  Compare side by side →
                </Link>
              </div>
              <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                {d.olderDate ?? ""} {d.olderTitle} ↔ {d.newerDate ?? ""}{" "}
                {d.newerTitle}
              </div>
            </Card>
          ))}

          {/* Chronological grounded passage pointers */}
          {questionHits.map((hit) => {
            const href = hit.threadId
              ? `/threads/${hit.threadId}${
                  hit.entryId
                    ? `?entry=${hit.entryId}${
                        hit.passageId ? `&passage=${hit.passageId}` : ""
                      }`
                    : ""
                }`
              : "#";
            return (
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
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      width: "100%",
                      fontSize: "12px",
                    }}
                  >
                    <span style={{ color: "var(--ink-muted)" }}>
                      {hit.threadTitle ?? "Record"}
                    </span>
                    <Link
                      href={href}
                      onClick={closeStudio}
                      style={{ fontWeight: 700, textDecoration: "underline" }}
                    >
                      Open in context →
                    </Link>
                  </div>
                }
              >
                {renderHighlightedText(hit.text, hit.highlightSpans)}
              </VoiceBlock>
            );
          })}
        </div>
      )}

      {!searching && !searchResult && (
        <p style={{ margin: 0, fontSize: "13.5px", color: "var(--ink-muted)" }}>
          {MESSAGES.studio.emptyAsk}
        </p>
      )}
    </div>
  );

  const listenContent = (
    <div style={{ display: "grid", gap: 14 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <Badge variant="voice">Synthetic voice</Badge>
        <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
          {MESSAGES.audio.cachedUnlimited}
        </span>
      </div>

      <Card padding="sm" style={{ display: "grid", gap: 10 }}>
        <div style={{ fontWeight: 700, fontSize: "14.5px" }}>
          {scope.label ? `Listen: ${scope.label}` : "Listen to current record"}
        </div>
        <p style={{ margin: 0, fontSize: "13px", color: "var(--ink-muted)" }}>
          Multi-voice reading separates verbatim primary-source quotes (Voice A
          with tone cues), author notes (Voice B), and Author&apos;s reply flags
          (Voice C).
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              void playTarget({
                target_type: "thread",
                target_id: effectiveThreadId,
                title: scope.label ?? "Rent-pricing software",
              })
            }
          >
            Play thread briefing
          </Button>
          {audioState.audio && (
            <Button variant="secondary" size="sm" onClick={togglePlay}>
              {audioState.status === "playing" ? "Pause" : "Resume"}
            </Button>
          )}
        </div>
      </Card>

      {audioState.audio && audioState.audio.chunks.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          <div className="ct-section-label">
            Synchronized transcript ({audioState.audio.chunks.length} segments)
          </div>
          {audioState.audio.chunks.map((chunk, idx) => {
            const active = idx === audioState.currentChunkIndex;
            return (
              <button
                key={`${chunk.index}-${idx}`}
                type="button"
                onClick={() => seekToChunk(idx)}
                className="ct-card ct-focusable"
                style={{
                  padding: "8px 10px",
                  textAlign: "left",
                  cursor: "pointer",
                  borderColor: active ? "var(--ink)" : undefined,
                  background: active ? "var(--btn-subtle-bg)" : undefined,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                    marginBottom: 4,
                  }}
                >
                  <Badge variant="voice">{chunk.voice}</Badge>
                  <span className="ct-meta-line">{chunk.speaker}</span>
                </div>
                <div style={{ fontSize: "13px", lineHeight: 1.4 }}>
                  {chunk.text}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const suggestedContent = (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="ct-meta-line">
        Hub questions · labeled &ldquo;{MESSAGES.search.suggestedLabel}&rdquo;
      </div>
      {suggestedLoading ? (
        <LoadingState label="Loading questions" lines={3} />
      ) : suggested.length === 0 ? (
        <p style={{ margin: 0, fontSize: "13.5px", color: "var(--ink-muted)" }}>
          {MESSAGES.studio.emptySuggested}
        </p>
      ) : (
        suggested.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => {
              setQuery(q.question);
              openStudio({ tab: "ask", initialQuery: q.question });
              void runSearch(q.question);
            }}
            className="ct-card ct-focusable"
            style={{
              padding: "12px 14px",
              textAlign: "left",
              cursor: "pointer",
              display: "grid",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Badge variant="neutral">{MESSAGES.search.suggestedLabel}</Badge>
            </div>
            <div style={{ fontWeight: 700, fontSize: "14px", lineHeight: 1.35 }}>
              {q.question}
            </div>
          </button>
        ))
      )}
    </div>
  );

  const disagreementsContent = (
    <div style={{ display: "grid", gap: 10 }}>
      {disagreementsLoading ? (
        <LoadingState label="Checking compare markers" lines={2} />
      ) : disagreements.length === 0 && searchDisagreements.length === 0 ? (
        <p style={{ margin: 0, fontSize: "13.5px", color: "var(--ink-muted)" }}>
          {MESSAGES.studio.emptyDisagreements}
        </p>
      ) : (
        <>
          {disagreements.map((item, idx) => (
            <Card key={`${item.from_ref_id}-${idx}`} padding="sm" style={{ display: "grid", gap: 6 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                }}
              >
                <Badge variant="match">{item.marker}</Badge>
                <span className="ct-meta-line">
                  {Math.round(item.confidence * 100)}% match
                </span>
              </div>
              <div style={{ fontWeight: 700, fontSize: "13.5px" }}>
                {item.label}
              </div>
              <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                {item.reason}
              </div>
              <Link
                href={`/compare?a=${item.from_ref_type}:${item.from_ref_id}&b=${item.to_ref_type}:${item.to_ref_id}`}
                onClick={closeStudio}
                style={{
                  fontSize: "13px",
                  fontWeight: 700,
                  textDecoration: "underline",
                }}
              >
                Open comparison →
              </Link>
            </Card>
          ))}
        </>
      )}
    </div>
  );

  return (
    <div
      style={{
        position: "fixed",
        top: 64,
        right: 16,
        bottom: audioState.status === "idle" ? 16 : 112,
        zIndex: 55,
        width: "min(420px, calc(100vw - 32px))",
        display: "flex",
      }}
    >
      <StudioDrawer
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) closeStudio();
        }}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        counts={{
          suggested: suggested.length,
          disagreements: disagreements.length + searchDisagreements.length,
        }}
        askContent={askContent}
        listenContent={listenContent}
        suggestedContent={suggestedContent}
        disagreementsContent={disagreementsContent}
      />
    </div>
  );
}
