"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactionKind } from "@common-thread/schema";
import {
  Badge,
  Button,
  Card,
  EntryKindIcon,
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
  type PassageDetailApiResponse,
} from "@/lib/api";
import { useAudioPlayer } from "@/lib/audio";
import { useAuth } from "@/lib/auth";

export interface EntryDetailInspectorProps {
  entryId: string;
  highlightedPassageId?: string | null;
  onClose?: () => void;
  /** If true, renders embedded inside a 2-pane split (e.g. Sources view) */
  inline?: boolean;
  /** Immediately open the Respond composer for this entry's primary passage */
  autoOpenRespond?: boolean;
}

const REACTION_META: readonly { kind: ReactionKind; label: string }[] = [
  { kind: "strongest_point", label: "Strongest point" },
  { kind: "needs_source", label: "Needs source" },
  { kind: "useful", label: "Useful" },
];

function formatDate(d: string | null | undefined): string {
  if (!d) return "—";
  return d.slice(0, 10);
}

export function EntryDetailInspector({
  entryId,
  highlightedPassageId,
  onClose,
  inline = false,
  autoOpenRespond = false,
}: EntryDetailInspectorProps) {
  const router = useRouter();
  const { user, spaces, openAuthModal } = useAuth();
  const { playTarget, activePassageId } = useAudioPlayer();

  const [detail, setDetail] = useState<EntryDetailApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showVersions, setShowVersions] = useState(false);
  const [showResponses, setShowResponses] = useState(true);
  const [activeTranscriptIdx, setActiveTranscriptIdx] = useState<number | null>(
    null,
  );

  // Passage reactions state keyed by passageId
  const [reactionCounts, setReactionCounts] = useState<
    Record<string, Record<ReactionKind, number>>
  >({});
  const [userReactions, setUserReactions] = useState<
    Record<string, Partial<Record<ReactionKind, boolean>>>
  >({});

  // Respond composer state
  const [respondOpen, setRespondOpen] = useState(autoOpenRespond);
  const [respondPassageId, setRespondPassageId] = useState<string>("");
  const [respondTitle, setRespondTitle] = useState("");
  const [respondBody, setRespondBody] = useState("");
  const [respondHasSources, setRespondHasSources] = useState(false);
  const [respondSourceUrl, setRespondSourceUrl] = useState("");
  const [respondSubmitting, setRespondSubmitting] = useState(false);
  const [respondError, setRespondError] = useState<string | null>(null);

  const loadEntry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<EntryDetailApiResponse>(
        `/v1/entries/${entryId}`,
      );
      setDetail(data);
      const defaultPassage =
        data.passages.find((p) => p.id === highlightedPassageId) ??
        data.passages[0];
      if (defaultPassage) {
        setRespondPassageId(defaultPassage.id);
      }

      // Hydrate reactions for each passage
      const reactionEntries = await Promise.all(
        data.passages.map(async (p) => {
          try {
            const pDetail = await apiFetch<PassageDetailApiResponse>(
              `/v1/passages/${p.id}`,
            );
            return [p.id, pDetail.reactions] as const;
          } catch {
            return [p.id, []] as const;
          }
        }),
      );

      const countsMap: Record<string, Record<ReactionKind, number>> = {};
      const mineMap: Record<string, Partial<Record<ReactionKind, boolean>>> = {};
      for (const [pid, list] of reactionEntries) {
        countsMap[pid] = {
          strongest_point: 0,
          needs_source: 0,
          useful: 0,
        };
        mineMap[pid] = {};
        for (const r of list) {
          countsMap[pid]![r.kind] = (countsMap[pid]![r.kind] ?? 0) + 1;
          if (user && r.user_id === user.id) {
            mineMap[pid]![r.kind] = true;
          }
        }
      }
      setReactionCounts(countsMap);
      setUserReactions(mineMap);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load entry details.",
      );
    } finally {
      setLoading(false);
    }
  }, [entryId, highlightedPassageId, user]);

  useEffect(() => {
    void loadEntry();
  }, [loadEntry]);

  useEffect(() => {
    if (autoOpenRespond) setRespondOpen(true);
  }, [autoOpenRespond, entryId]);

  useEffect(() => {
    if (!highlightedPassageId || !detail || typeof document === "undefined") {
      return;
    }
    const el = document.querySelector(
      `[data-passage-id="${highlightedPassageId}"]`,
    );
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightedPassageId, detail]);

  const toggleReaction = async (passageId: string, kind: ReactionKind) => {
    if (!user) {
      openAuthModal();
      return;
    }
    const currentlySet = Boolean(userReactions[passageId]?.[kind]);
    try {
      await apiFetch(`/v1/passages/${passageId}/reactions/${kind}`, {
        method: currentlySet ? "DELETE" : "PUT",
      });
      setUserReactions((prev) => ({
        ...prev,
        [passageId]: { ...prev[passageId], [kind]: !currentlySet },
      }));
      setReactionCounts((prev) => {
        const cur = prev[passageId] ?? {
          strongest_point: 0,
          needs_source: 0,
          useful: 0,
        };
        return {
          ...prev,
          [passageId]: {
            ...cur,
            [kind]: Math.max(0, (cur[kind] ?? 0) + (currentlySet ? -1 : 1)),
          },
        };
      });
    } catch {
      // Ignore transient reaction errors
    }
  };

  const handleSubmitResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    setRespondError(null);
    if (!user) {
      openAuthModal();
      return;
    }
    const targetSpaceId = spaces[0]?.space.id;
    if (!targetSpaceId) {
      setRespondError("You need a space to publish a response.");
      return;
    }
    if (!respondBody.trim()) {
      setRespondError("Please enter your response commentary or findings.");
      return;
    }

    let passageIdToUse = respondPassageId;
    setRespondSubmitting(true);
    try {
      // Ensure a passage exists if entry didn't have one yet
      if (!passageIdToUse && detail?.current_version) {
        const text = detail.current_version.body.slice(0, 280);
        const createdPassage = await apiFetch<{ id: string }>(
          `/v1/entries/${detail.entry.id}/passages`,
          {
            method: "POST",
            body: JSON.stringify({
              entry_version_id: detail.current_version.id,
              start_offset: 0,
              end_offset: text.length,
              text,
            }),
          },
        );
        passageIdToUse = createdPassage.id;
      }

      const created = await apiFetch<AnnotatedResponseWithFlag>(
        `/v1/passages/${passageIdToUse}/respond`,
        {
          method: "POST",
          body: JSON.stringify({
            space_id: targetSpaceId,
            title: respondTitle.trim() || undefined,
            body: respondBody.trim(),
            has_sources: respondHasSources,
            source_url:
              respondHasSources && respondSourceUrl.trim()
                ? respondSourceUrl.trim()
                : null,
          }),
        },
      );
      setRespondOpen(false);
      setRespondBody("");
      setRespondTitle("");
      setRespondSourceUrl("");
      router.push(`/responses/${created.response.id}`);
    } catch (err) {
      setRespondError(
        err instanceof ApiError
          ? err.message
          : "Could not publish response.",
      );
    } finally {
      setRespondSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingState label="Loading entry context" lines={5} />;
  }

  if (error || !detail) {
    return (
      <ErrorState
        title="Entry unavailable"
        description={error ?? "Could not load this entry."}
        onRetry={() => void loadEntry()}
      />
    );
  }

  const { entry, current_version: version, passages, notes, versions, links, responses, withdrawn } =
    detail;
  const isMemberOfEntrySpace = spaces.some((s) => s.space.id === entry.space_id);
  const rightsLabel = MESSAGES.contentRights[entry.content_rights];
  const isEdited = versions.length > 1;
  const latestVersion = versions[versions.length - 1];
  const sortedResponses = [...responses].sort((a, b) => {
    if (a.response.has_sources !== b.response.has_sources) {
      return a.response.has_sources ? -1 : 1;
    }
    return b.response.created_at.localeCompare(a.response.created_at);
  });

  return (
    <Card
      as="section"
      padding="lg"
      data-testid="entry-detail-inspector"
      data-entry-id={entry.id}
      style={{
        display: "grid",
        gap: 18,
        position: inline ? "static" : "sticky",
        top: inline ? undefined : 78,
        maxHeight: inline ? undefined : "calc(100vh - 100px)",
        overflowY: inline ? undefined : "auto",
      }}
    >
      {/* Top Bar */}
      <header
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <EntryKindIcon kind={entry.kind} showLabel />
            <Badge variant="neutral">{rightsLabel}</Badge>
            {entry.is_key_moment && <Badge variant="match">Key moment</Badge>}
            {withdrawn && (
              <Badge variant="removed">{MESSAGES.history.sourceWithdrawn}</Badge>
            )}
          </div>
          <h2 className="ct-card-title" style={{ margin: 0, fontSize: "21px" }}>
            {entry.title}
          </h2>
          <div style={{ fontSize: "13px", color: "var(--ink-muted)" }}>
            <strong>{entry.source_name}</strong>
            {entry.source_url && (
              <>
                {" · "}
                <a
                  href={entry.source_url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: "underline" }}
                >
                  Original link ↗
                </a>
              </>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Button
            variant="subtle"
            size="sm"
            onClick={() =>
              void playTarget({
                target_type: "entry",
                target_id: entry.id,
                title: entry.title,
              })
            }
          >
            Listen
          </Button>
          {isMemberOfEntrySpace && (
            <Link
              href={`/author/entries/${entry.id}`}
              className="ct-btn ct-btn--secondary ct-btn--sm ct-focusable"
            >
              Edit
            </Link>
          )}
          {onClose && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Close entry panel"
            >
              ×
            </Button>
          )}
        </div>
      </header>

      {/* All 3 Dates + Honest History badge */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "8px 16px",
          padding: "10px 12px",
          borderRadius: "var(--radius-sm)",
          background: "var(--btn-subtle-bg)",
          fontSize: "12px",
        }}
      >
        <span>
          <strong className="ct-meta-line">Source date:</strong>{" "}
          {formatDate(entry.source_date)}
        </span>
        <span>
          <strong className="ct-meta-line">Event date:</strong>{" "}
          {formatDate(entry.event_date)}
        </span>
        <span>
          <strong className="ct-meta-line">Added:</strong>{" "}
          {formatDate(entry.added_at)}
        </span>
        {isEdited && latestVersion && (
          <button
            type="button"
            onClick={() => setShowVersions((v) => !v)}
            className="ct-focusable"
            style={{
              marginLeft: "auto",
              border: "none",
              background: "transparent",
              color: "var(--ink)",
              fontWeight: 700,
              fontSize: "12px",
              textDecoration: "underline",
              cursor: "pointer",
            }}
          >
            Edited on {formatDate(latestVersion.created_at)} ({versions.length}{" "}
            versions)
          </button>
        )}
      </div>

      {/* Expandable Version History */}
      {showVersions && versions.length > 0 && (
        <Card padding="sm" style={{ display: "grid", gap: 8 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span className="ct-section-label">
              {MESSAGES.history.editHistoryLabel}
            </span>
            {versions.length >= 2 && (
              <Link
                href={`/compare?a=version:${versions[0]!.id}&b=version:${versions[versions.length - 1]!.id}`}
                style={{ fontSize: "12.5px", fontWeight: 700, textDecoration: "underline" }}
              >
                Compare v{versions[0]!.version_no} → v
                {versions[versions.length - 1]!.version_no}
              </Link>
            )}
          </div>
          {versions.map((ver) => (
            <div
              key={ver.id}
              style={{
                padding: "8px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--line)",
                fontSize: "13px",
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
                <Badge variant="neutral">v{ver.version_no}</Badge>
                <span className="ct-meta-line">{formatDate(ver.created_at)}</span>
              </div>
              {ver.edit_note && (
                <div style={{ marginTop: 4, color: "var(--ink-muted)" }}>
                  Edit note: {ver.edit_note}
                </div>
              )}
            </div>
          ))}
        </Card>
      )}

      {/* Primary Source Body / Fair-Use Context */}
      {version && (
        <VoiceBlock
          voice="source"
          quoteScale={entry.kind === "record" ? "record" : "preview"}
          attribution={entry.source_name}
          meta={formatDate(entry.source_date)}
          versionLabel={`v${version.version_no}`}
          withdrawn={withdrawn}
        >
          {version.context_before && (
            <p
              style={{
                margin: "0 0 10px",
                fontSize: "15px",
                color: "var(--ink-muted)",
              }}
            >
              …{version.context_before}
            </p>
          )}
          <p style={{ margin: 0 }}>{version.body}</p>
          {version.context_after && (
            <p
              style={{
                margin: "10px 0 0",
                fontSize: "15px",
                color: "var(--ink-muted)",
              }}
            >
              {version.context_after}…
            </p>
          )}
        </VoiceBlock>
      )}

      {/* Synced Clickable Transcript (for audio/video/interview entries — G2) */}
      {version?.transcript && version.transcript.length > 0 && (
        <section style={{ display: "grid", gap: 8 }}>
          <div className="ct-section-label">
            Synced transcript ({version.transcript.length} segments)
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {version.transcript.map((seg, idx) => {
              const active = activeTranscriptIdx === idx;
              return (
                <button
                  key={`${seg.start}-${idx}`}
                  type="button"
                  onClick={() => setActiveTranscriptIdx(idx)}
                  className="ct-card ct-focusable"
                  style={{
                    padding: "8px 12px",
                    textAlign: "left",
                    cursor: "pointer",
                    borderColor: active ? "var(--ink)" : undefined,
                    background: active ? "var(--match-glow)" : undefined,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "11.5px",
                      fontFamily: "var(--font-mono)",
                      color: "var(--ink-muted)",
                      marginBottom: 4,
                    }}
                  >
                    <span>{seg.speaker ?? "Speaker"}</span>
                    <span>
                      {Math.floor(seg.start)}s – {Math.floor(seg.end)}s
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-serif)",
                      fontSize: "16px",
                      lineHeight: 1.42,
                    }}
                  >
                    {seg.text}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Highlighted Passages + Reactions + Respond action */}
      {passages.length > 0 && (
        <section style={{ display: "grid", gap: 10 }}>
          <div className="ct-section-label">
            Quoted passages ({passages.length})
          </div>
          {passages.map((p) => {
            const isHighlighted =
              highlightedPassageId === p.id || activePassageId === p.id;
            const counts = reactionCounts[p.id] ?? {
              strongest_point: 0,
              needs_source: 0,
              useful: 0,
            };
            return (
              <div
                key={p.id}
                data-passage-id={p.id}
                data-audio-active={activePassageId === p.id ? "true" : undefined}
                className="ct-card"
                style={{
                  padding: "12px 14px",
                  borderLeft: isHighlighted
                    ? "4px solid var(--ink)"
                    : "3px solid var(--line)",
                  background: isHighlighted ? "var(--match-glow)" : undefined,
                  display: "grid",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-serif)",
                    fontSize: "18px",
                    lineHeight: 1.42,
                  }}
                >
                  “{p.text}”
                </div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {REACTION_META.map((rm) => {
                      const pressed = Boolean(userReactions[p.id]?.[rm.kind]);
                      const count = counts[rm.kind] ?? 0;
                      return (
                        <Button
                          key={rm.kind}
                          variant={pressed ? "primary" : "subtle"}
                          size="sm"
                          aria-pressed={pressed}
                          onClick={() => void toggleReaction(p.id, rm.kind)}
                        >
                          {rm.label}
                          {count > 0 ? ` (${count})` : ""}
                        </Button>
                      );
                    })}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setRespondPassageId(p.id);
                      setRespondOpen(true);
                    }}
                  >
                    {MESSAGES.responses.addResponse}
                  </Button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* If entry has no passages yet, still allow responding */}
      {passages.length === 0 && (
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRespondOpen(true)}
          >
            Respond to entry
          </Button>
        </div>
      )}

      {/* Inline Create Response Composer (works notes-only OR with sources — F1 & F2) */}
      {respondOpen && (
        <Card
          padding="md"
          data-testid="respond-composer"
          style={{
            borderLeft: "3px solid var(--ink)",
            display: "grid",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div className="ct-section-label">Publish Response</div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setRespondOpen(false)}
            >
              Cancel
            </Button>
          </div>
          <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-muted)" }}>
            Your response anchors to this exact version snapshot. The quoted
            author will be notified and holds one non-hideable Author&apos;s
            reply flag.
          </p>
          <form onSubmit={handleSubmitResponse} style={{ display: "grid", gap: 10 }}>
            <input
              type="text"
              value={respondTitle}
              onChange={(e) => setRespondTitle(e.target.value)}
              placeholder="Response title (optional)"
              aria-label="Response title"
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
            <textarea
              rows={4}
              value={respondBody}
              onChange={(e) => setRespondBody(e.target.value)}
              placeholder="Write your notes or counter-analysis…"
              aria-label="Response body"
              required
              className="ct-focusable"
              style={{
                padding: "8px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--surface-1-border)",
                background: "var(--surface-1)",
                color: "var(--ink)",
                fontFamily: "var(--font-sans)",
                fontSize: "14px",
                resize: "vertical",
              }}
            />
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              <input
                type="checkbox"
                checked={respondHasSources}
                onChange={(e) => setRespondHasSources(e.target.checked)}
              />
              <span>Include primary source backing (sorts source-backed responses first)</span>
            </label>
            {respondHasSources && (
              <input
                type="url"
                value={respondSourceUrl}
                onChange={(e) => setRespondSourceUrl(e.target.value)}
                placeholder="https://example.org/primary-source"
                aria-label="Supporting source URL"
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
            )}
            {respondError && (
              <div role="alert" style={{ fontSize: "13px", color: "var(--diff-removed-fg)" }}>
                {respondError}
              </div>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={respondSubmitting}
              >
                {user ? "Publish response" : "Sign in to respond"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Author Notes on this entry */}
      {notes.length > 0 && (
        <section style={{ display: "grid", gap: 10 }}>
          <div className="ct-section-label">Author notes ({notes.length})</div>
          {notes.map((n) => (
            <VoiceBlock
              key={n.id}
              voice="author"
              label={n.framing_tag ?? MESSAGES.voices.author.label}
              meta={formatDate(n.updated_at)}
            >
              {n.body}
            </VoiceBlock>
          ))}
        </section>
      )}

      {/* Compare Links */}
      {links.length > 0 && (
        <section style={{ display: "grid", gap: 8 }}>
          <div className="ct-section-label">Compare links ({links.length})</div>
          {links.map((lnk) => (
            <Link
              key={lnk.id}
              href={`/compare?a=${lnk.from_ref_type}:${lnk.from_ref_id}&b=${lnk.to_ref_type}:${lnk.to_ref_id}`}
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
              <span style={{ fontWeight: 700, fontSize: "13.5px" }}>
                {lnk.label}
              </span>
              <Badge variant="match">Compare →</Badge>
            </Link>
          ))}
        </section>
      )}

      {/* Quiet "N responses" marker & source-backed-first list */}
      <section style={{ display: "grid", gap: 8 }}>
        <button
          type="button"
          onClick={() => setShowResponses((v) => !v)}
          className="ct-focusable"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            border: "none",
            background: "transparent",
            padding: 0,
            cursor: "pointer",
            color: "var(--ink)",
          }}
        >
          <span className="ct-section-label">
            {sortedResponses.length}{" "}
            {sortedResponses.length === 1 ? "response" : "responses"}
          </span>
          <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
            {MESSAGES.responses.sortOrderNotice}
          </span>
        </button>

        {showResponses && sortedResponses.length > 0 && (
          <div style={{ display: "grid", gap: 8 }}>
            {sortedResponses.map((item) => (
              <Link
                key={item.response.id}
                href={`/responses/${item.response.id}`}
                className="ct-card ct-focusable"
                style={{
                  padding: "10px 12px",
                  textDecoration: "none",
                  display: "grid",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: "13.5px" }}>
                    {item.author.display_name}{" "}
                    <span style={{ fontWeight: 500, color: "var(--ink-muted)" }}>
                      · {item.space.name}
                    </span>
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    {item.response.has_sources && (
                      <Badge variant="added">Source-backed</Badge>
                    )}
                    {item.reply_flag?.state === "answered" && (
                      <Badge variant="ink">
                        {MESSAGES.responses.replyFlagTitle}
                      </Badge>
                    )}
                    {item.reply_flag?.state === "notified" &&
                      item.reply_flag.notified_at && (
                        <Badge variant="neutral">
                          {formatMessage(MESSAGES.responses.authorNotifiedOn, {
                            date: item.reply_flag.notified_at.slice(0, 10),
                          })}
                        </Badge>
                      )}
                  </div>
                </div>
                <div style={{ fontSize: "13px", color: "var(--ink-muted)" }}>
                  {item.thread?.title ?? "Response"}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </Card>
  );
}
