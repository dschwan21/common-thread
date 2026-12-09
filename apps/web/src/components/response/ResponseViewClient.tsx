"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  ErrorState,
  LoadingState,
  MESSAGES,
  VoiceBlock,
  formatMessage,
} from "@common-thread/ui";
import {
  ApiError,
  apiFetch,
  type AnnotatedResponseWithFlag,
  type EntryDetailApiResponse,
  type ThreadDetailResponse,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function ResponseViewClient({ responseId }: { responseId: string }) {
  const { user, spaces, openAuthModal } = useAuth();

  const [item, setItem] = useState<AnnotatedResponseWithFlag | null>(null);
  const [responseThread, setResponseThread] =
    useState<ThreadDetailResponse | null>(null);
  const [originalEntry, setOriginalEntry] =
    useState<EntryDetailApiResponse | null>(null);
  const [originalPassageText, setOriginalPassageText] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Version integrity toggle ("View as quoted" vs "View current")
  const [viewMode, setViewMode] = useState<"quoted" | "current">("quoted");
  const [showFlagHistory, setShowFlagHistory] = useState(false);

  // Quoted author Reply Flag form
  const [editingFlag, setEditingFlag] = useState(false);
  const [flagBody, setFlagBody] = useState("");
  const [canonicalGroupId, setCanonicalGroupId] = useState("");
  const [flagSaving, setFlagSaving] = useState(false);
  const [flagError, setFlagError] = useState<string | null>(null);

  // Responder one-level-down follow-up form
  const [responderReply, setResponderReply] = useState("");
  const [replySaving, setReplySaving] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const loadResponse = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<AnnotatedResponseWithFlag>(
        `/v1/responses/${responseId}`,
      );
      setItem(data);
      setFlagBody(data.reply_flag?.body ?? "");
      setCanonicalGroupId(data.reply_flag?.canonical_group_id ?? "");

      // Hydrate the response's own thread
      try {
        const respThread = await apiFetch<ThreadDetailResponse>(
          `/v1/threads/${data.response.thread_id}`,
        );
        setResponseThread(respThread);
      } catch {
        setResponseThread(null);
      }

      // Hydrate anchor passage -> original entry to check version drift & full context link
      try {
        const passageRes = await apiFetch<{
          passage: {
            id: string;
            entry_version_id: string;
            text: string;
            speaker: string | null;
          };
        }>(`/v1/passages/${data.response.anchor_passage_id}`);
        setOriginalPassageText(passageRes.passage.text);
      } catch {
        setOriginalPassageText(null);
      }

      // Hydrate the original anchored entry directly via anchor_entry_id (or fallback via reply_thread_id)
      if (data.anchor_entry_id) {
        try {
          const entryDetail = await apiFetch<EntryDetailApiResponse>(
            `/v1/entries/${data.anchor_entry_id}`,
          );
          setOriginalEntry(entryDetail);
        } catch {
          setOriginalEntry(null);
        }
      } else if (data.reply_flag?.reply_thread_id) {
        try {
          const origThread = await apiFetch<ThreadDetailResponse>(
            `/v1/threads/${data.reply_flag.reply_thread_id}`,
          );
          const matchingEntry = origThread.entries.find((e) =>
            e.passages.some((p) => p.id === data.response.anchor_passage_id),
          );
          if (matchingEntry) {
            const entryDetail = await apiFetch<EntryDetailApiResponse>(
              `/v1/entries/${matchingEntry.entry.id}`,
            );
            setOriginalEntry(entryDetail);
          }
        } catch {
          // Optional enrichment
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load this response.",
      );
    } finally {
      setLoading(false);
    }
  }, [responseId]);

  useEffect(() => {
    void loadResponse();
  }, [loadResponse]);

  const handleSaveReplyFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagBody.trim()) return;
    setFlagSaving(true);
    setFlagError(null);
    try {
      await apiFetch(`/v1/responses/${responseId}/reply-flag`, {
        method: "PUT",
        body: JSON.stringify({
          body: flagBody.trim(),
          canonical_group_id: canonicalGroupId.trim() || null,
        }),
      });
      setEditingFlag(false);
      await loadResponse();
    } catch (err) {
      setFlagError(
        err instanceof ApiError ? err.message : "Could not save Author's reply.",
      );
    } finally {
      setFlagSaving(false);
    }
  };

  const handleResponderFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!responderReply.trim()) return;
    setReplySaving(true);
    setReplyError(null);
    try {
      await apiFetch(`/v1/responses/${responseId}/reply-flag/reply`, {
        method: "POST",
        body: JSON.stringify({ body: responderReply.trim() }),
      });
      setResponderReply("");
      await loadResponse();
    } catch (err) {
      setReplyError(
        err instanceof ApiError ? err.message : "Could not submit follow-up.",
      );
    } finally {
      setReplySaving(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "32px 24px" }}>
        <LoadingState label="Loading response and reply flag" lines={5} />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "48px 24px" }}>
        <ErrorState
          title="Response unavailable"
          description={error ?? "Could not find this response."}
          onRetry={() => void loadResponse()}
        />
      </div>
    );
  }

  const { response, author, space, reply_flag: replyFlag, reply_flag_author: replyFlagAuthor, thread } =
    item;
  const sourceWithdrawn = Boolean(item.source_withdrawn);
  const originalChanged = Boolean(
    item.original_changed ||
      (item.anchor_current_version_id &&
        item.anchor_current_version_id !== response.anchor_version_id) ||
      (originalEntry?.current_version &&
        originalEntry.current_version.id !== response.anchor_version_id),
  );

  const anchorSpaceId =
    item.anchor_space_id ?? originalEntry?.entry.space_id ?? null;
  const isQuotedAuthor =
    Boolean(user) &&
    (replyFlag?.by_author_id === user!.id ||
      (anchorSpaceId
        ? spaces.some((s) => s.space.id === anchorSpaceId)
        : false));
  const isResponder = Boolean(user) && user!.id === response.author_id;

  const anchorThreadId =
    item.anchor_thread_id ??
    originalEntry?.entry.thread_id ??
    replyFlag?.reply_thread_id ??
    null;
  const anchorEntryId =
    item.anchor_entry_id ?? originalEntry?.entry.id ?? null;

  const originalThreadHref = anchorThreadId
    ? `/threads/${anchorThreadId}`
    : `/spaces/civic-record`;

  const fullContextHref =
    anchorThreadId && anchorEntryId
      ? `/threads/${anchorThreadId}?entry=${anchorEntryId}&passage=${response.anchor_passage_id}`
      : originalThreadHref;

  const currentVersionText =
    item.anchor_current_body ??
    originalEntry?.current_version?.body ??
    originalPassageText ??
    response.anchor_snapshot_text;

  const displayedAnchorText =
    viewMode === "current" ? currentVersionText : response.anchor_snapshot_text;

  const anchorSourceName =
    item.anchor_source_name ??
    originalEntry?.entry.source_name ??
    "Original record";
  const anchorSourceDate =
    item.anchor_source_date ??
    originalEntry?.entry.source_date ??
    response.created_at.slice(0, 10);

  return (
    <div
      style={{
        maxWidth: 1160,
        margin: "0 auto",
        padding: "28px 24px 72px",
        display: "grid",
        gap: 28,
      }}
    >
      {/* Breadcrumb & Header */}
      <header style={{ display: "grid", gap: 10 }}>
        <Breadcrumb
          items={[
            {
              id: space.id,
              label: space.handle,
              href: `/spaces/${space.handle}`,
              kind: "space",
            },
            {
              id: response.id,
              label: thread?.title ?? "Response",
              kind: "thread",
            },
          ]}
        />

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Badge variant="voice">Anchored Response</Badge>
          {response.has_sources && <Badge variant="added">Source-backed</Badge>}
          <span className="ct-meta-line">
            By {author.display_name} (@{author.handle}) · {space.name}
          </span>
        </div>

        <h1 className="ct-thread-title" style={{ margin: 0, fontSize: "36px" }}>
          {thread?.title ?? "Response"}
        </h1>
      </header>

      {/* Pinned Immutable Anchor Block (Left) + Guaranteed Non-Hideable Reply Flag (Right / Below on Phone) */}
      <section
        aria-label="Quoted anchor and guaranteed right of reply"
        className="ct-response-anchor-grid"
      >
        {/* Pinned Immutable Anchor Block */}
        <VoiceBlock
          voice="source"
          quoteScale="preview"
          label="Anchored primary-source snapshot"
          attribution={anchorSourceName}
          meta={anchorSourceDate}
          withdrawn={sourceWithdrawn}
          data-testid="response-anchor-block"
          footer={
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                width: "100%",
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <Link
                  href={fullContextHref}
                  className="ct-btn ct-btn--secondary ct-btn--sm ct-focusable"
                >
                  See full context
                </Link>
                <Link
                  href={originalThreadHref}
                  className="ct-btn ct-btn--ghost ct-btn--sm ct-focusable"
                >
                  Original thread →
                </Link>
              </div>
              {originalChanged && (
                <div style={{ display: "flex", gap: 6 }}>
                  <Button
                    variant={viewMode === "quoted" ? "primary" : "subtle"}
                    size="sm"
                    onClick={() => setViewMode("quoted")}
                  >
                    View as quoted
                  </Button>
                  <Button
                    variant={viewMode === "current" ? "primary" : "subtle"}
                    size="sm"
                    onClick={() => setViewMode("current")}
                  >
                    View current
                  </Button>
                </div>
              )}
            </div>
          }
        >
          {originalChanged && (
            <div
              style={{
                marginBottom: 10,
                padding: "8px 10px",
                borderRadius: "var(--radius-sm)",
                background: "var(--match-glow)",
                fontFamily: "var(--font-sans)",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              The original changed after this was quoted.
            </div>
          )}
          <p style={{ margin: 0 }}>“{displayedAnchorText}”</p>
        </VoiceBlock>

        {/* Guaranteed Non-Hideable Author's Reply Flag — NEVER behind a click! */}
        <Card
          as="aside"
          padding="md"
          data-testid="guaranteed-reply-flag"
          aria-label={MESSAGES.responses.replyFlagTitle}
          style={{
            borderLeft: "4px solid var(--ink)",
            display: "grid",
            gap: 12,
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
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge variant="ink">{MESSAGES.responses.replyFlagTitle}</Badge>
              {replyFlag?.canonical_group_id && (
                <Badge variant="neutral">
                  {MESSAGES.responses.replyFlagCanonicalBadge}
                </Badge>
              )}
            </div>
            {replyFlagAuthor && (
              <span className="ct-meta-line">{replyFlagAuthor.display_name}</span>
            )}
          </div>

          {replyFlag?.state === "answered" && replyFlag.body ? (
            <>
              <div className="ct-voice-author" style={{ fontSize: "16px" }}>
                {replyFlag.body}
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: "12px",
                  color: "var(--ink-muted)",
                }}
              >
                <span>
                  Answered {replyFlag.answered_at?.slice(0, 10) ?? ""}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  {replyFlag.edit_history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowFlagHistory((v) => !v)}
                      className="ct-focusable"
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "var(--ink)",
                        textDecoration: "underline",
                        cursor: "pointer",
                        font: "inherit",
                      }}
                    >
                      Edit history ({replyFlag.edit_history.length})
                    </button>
                  )}
                  {isQuotedAuthor && (
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() => setEditingFlag((v) => !v)}
                    >
                      {editingFlag ? "Cancel" : "Edit reply"}
                    </Button>
                  )}
                </div>
              </div>

              {showFlagHistory && replyFlag.edit_history.length > 0 && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--btn-subtle-bg)",
                    display: "grid",
                    gap: 6,
                    fontSize: "12.5px",
                  }}
                >
                  {replyFlag.edit_history.map((h, i) => (
                    <div key={i}>
                      <strong>{h.edited_at.slice(0, 10)}:</strong>{" "}
                      {h.previous_body}
                    </div>
                  ))}
                </div>
              )}

              {/* One-level-down Responder Reply */}
              {replyFlag.responder_reply_body ? (
                <div
                  style={{
                    paddingTop: 10,
                    borderTop: "1px solid var(--line)",
                    display: "grid",
                    gap: 4,
                  }}
                >
                  <div className="ct-section-label">
                    {MESSAGES.responses.responderFollowUp} ({author.display_name})
                  </div>
                  <div style={{ fontSize: "14px", lineHeight: 1.45 }}>
                    {replyFlag.responder_reply_body}
                  </div>
                </div>
              ) : (
                isResponder && (
                  <form
                    onSubmit={handleResponderFollowUp}
                    style={{
                      paddingTop: 10,
                      borderTop: "1px solid var(--line)",
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <label className="ct-section-label">
                      Add one follow-up reply (one level down)
                    </label>
                    <textarea
                      rows={2}
                      value={responderReply}
                      onChange={(e) => setResponderReply(e.target.value)}
                      placeholder="Write one concise follow-up to the author's reply…"
                      className="ct-focusable"
                      style={{
                        padding: "8px 10px",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--surface-1-border)",
                        background: "var(--surface-1)",
                        color: "var(--ink)",
                        fontFamily: "var(--font-sans)",
                        fontSize: "13.5px",
                      }}
                    />
                    {replyError && (
                      <div role="alert" style={{ fontSize: "12.5px", color: "var(--diff-removed-fg)" }}>
                        {replyError}
                      </div>
                    )}
                    <div>
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        loading={replySaving}
                      >
                        Post follow-up
                      </Button>
                    </div>
                  </form>
                )
              )}
            </>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              <div
                data-testid="author-notified-label"
                style={{ fontSize: "13.5px", color: "var(--ink-muted)" }}
              >
                {replyFlag?.notified_at
                  ? formatMessage(MESSAGES.responses.authorNotifiedOn, {
                      date: replyFlag.notified_at.slice(0, 10),
                    })
                  : "Author has been notified of this response."}
              </div>
              <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-muted)" }}>
                {MESSAGES.responses.nonHideableNotice}
              </p>
              {isQuotedAuthor ? (
                <div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setEditingFlag(true)}
                  >
                    {MESSAGES.responses.addReplyFlag}
                  </Button>
                </div>
              ) : (
                !user && (
                  <div>
                    <Button variant="subtle" size="sm" onClick={openAuthModal}>
                      Sign in as quoted author to reply
                    </Button>
                  </div>
                )
              )}
            </div>
          )}

          {/* Quoted Author Reply Flag Editor (with reusable canonical_group_id — FIX #3) */}
          {editingFlag && isQuotedAuthor && (
            <form
              onSubmit={handleSaveReplyFlag}
              style={{
                paddingTop: 12,
                borderTop: "1px solid var(--line)",
                display: "grid",
                gap: 8,
              }}
            >
              <label className="ct-section-label">
                Author&apos;s reply (non-hideable)
              </label>
              <textarea
                rows={4}
                value={flagBody}
                onChange={(e) => setFlagBody(e.target.value)}
                required
                placeholder="State your clarification or cite counter-record…"
                className="ct-focusable"
                style={{
                  padding: "8px 10px",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--surface-1-border)",
                  background: "var(--surface-1)",
                  color: "var(--ink)",
                  fontFamily: "var(--font-sans)",
                  fontSize: "14px",
                }}
              />
              <input
                type="text"
                value={canonicalGroupId}
                onChange={(e) => setCanonicalGroupId(e.target.value)}
                placeholder="Canonical group ID (optional — reuse across responses)"
                aria-label="Canonical group ID"
                className="ct-focusable"
                style={{
                  padding: "6px 10px",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--surface-1-border)",
                  background: "var(--surface-1)",
                  color: "var(--ink)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "12px",
                }}
              />
              {flagError && (
                <div role="alert" style={{ fontSize: "12.5px", color: "var(--diff-removed-fg)" }}>
                  {flagError}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={flagSaving}
                >
                  Publish Author&apos;s reply
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingFlag(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Card>
      </section>

      {/* Response Thread Entries & Author Notes */}
      <section style={{ display: "grid", gap: 16 }}>
        <div className="ct-section-label">Response record</div>
        {responseThread ? (
          <div style={{ display: "grid", gap: 16 }}>
            {responseThread.notes.map((n) => (
              <VoiceBlock
                key={n.id}
                voice="reader"
                label="Response commentary"
                attribution={author.display_name}
                meta={n.created_at.slice(0, 10)}
              >
                {n.body}
              </VoiceBlock>
            ))}

            {responseThread.entries.map((entryItem) => (
              <VoiceBlock
                key={entryItem.entry.id}
                voice="source"
                quoteScale="preview"
                attribution={entryItem.entry.source_name}
                meta={entryItem.entry.source_date ?? undefined}
                footer={
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      width: "100%",
                      fontSize: "13px",
                    }}
                  >
                    <strong>{entryItem.entry.title}</strong>
                    {entryItem.entry.source_url && (
                      <a
                        href={entryItem.entry.source_url}
                        target="_blank"
                        rel="noreferrer"
                        style={{ textDecoration: "underline" }}
                      >
                        Original link ↗
                      </a>
                    )}
                  </div>
                }
              >
                {entryItem.current_version?.body ?? ""}
              </VoiceBlock>
            ))}
          </div>
        ) : (
          <Card padding="md">
            <p style={{ margin: 0, color: "var(--ink-muted)" }}>
              This response is anchored to the primary-source passage above.
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
