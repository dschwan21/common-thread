"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  EntryKindIcon,
  ErrorState,
  LoadingState,
  Modal,
  OfflineBanner,
  SegmentedControl,
  VoiceBlock,
} from "@common-thread/ui";
import {
  ENTRY_KINDS,
  FAIR_USE_LIMITS,
  type ContentRights,
  type EntryKind,
  type ThreadDetailResponse,
  type TranscriptSegment,
} from "@common-thread/schema";
import { apiFetch, type EntryDetailApiResponse } from "@/lib/api";

const INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  padding: "9px 12px",
  borderRadius: "8px",
  border: "1px solid var(--line)",
  background: "var(--surface-0)",
  color: "var(--ink)",
  fontSize: "14px",
  fontFamily: "var(--font-sans)",
};

const LABEL_STYLE: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "5px",
  fontSize: "12.5px",
  fontWeight: 600,
  color: "var(--ink-muted)",
};

export interface EntryEditorClientProps {
  entryId: string;
}

export function EntryEditorClient({ entryId }: EntryEditorClientProps) {
  const [data, setData] = useState<EntryDetailApiResponse | null>(null);
  const [isPublishedThread, setIsPublishedThread] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  // Editable fields
  const [kind, setKind] = useState<EntryKind>("document");
  const [title, setTitle] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceDate, setSourceDate] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [contentRights, setContentRights] = useState<ContentRights>("public_record");
  const [isKeyMoment, setIsKeyMoment] = useState(false);
  const [body, setBody] = useState("");
  const [contextBefore, setContextBefore] = useState("");
  const [contextAfter, setContextAfter] = useState("");
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [editNote, setEditNote] = useState("");

  // Save / autosave state
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [autosaveState, setAutosaveState] = useState<"idle" | "saving" | "saved">("idle");
  const hydratedRef = useRef(false);

  // Passage selection creation state
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const [passageSpeaker, setPassageSpeaker] = useState("");
  const [creatingPassage, setCreatingPassage] = useState(false);

  // Live preview mode
  const [previewMode, setPreviewMode] = useState<"collapsed" | "expanded">("collapsed");

  // Withdraw modal
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setOffline(!window.navigator.onLine);
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const loadEntry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<EntryDetailApiResponse>(
        `/v1/entries/${encodeURIComponent(entryId)}`
      );
      setData(res);
      setKind(res.entry.kind);
      setTitle(res.entry.title);
      setSourceName(res.entry.source_name);
      setSourceUrl(res.entry.source_url ?? "");
      setSourceDate(res.entry.source_date ?? "");
      setEventDate(res.entry.event_date ?? "");
      setContentRights(res.entry.content_rights);
      setIsKeyMoment(res.entry.is_key_moment);
      setBody(res.current_version?.body ?? "");
      setContextBefore(res.current_version?.context_before ?? "");
      setContextAfter(res.current_version?.context_after ?? "");
      setTranscript(res.current_version?.transcript ?? []);

      if (res.entry.thread_id) {
        try {
          const td = await apiFetch<ThreadDetailResponse>(
            `/v1/threads/${encodeURIComponent(res.entry.thread_id)}`
          );
          setIsPublishedThread(td.thread.status === "published");
        } catch {
          setIsPublishedThread(false);
        }
      } else {
        setIsPublishedThread(false);
      }

      hydratedRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load entry.");
    } finally {
      setLoading(false);
    }
  }, [entryId]);

  useEffect(() => {
    void loadEntry();
  }, [loadEntry]);

  // Draft-only debounced autosave (published entries ALWAYS require explicit save + edit_note)
  useEffect(() => {
    if (!hydratedRef.current || !data || isPublishedThread) return;
    const timer = window.setTimeout(async () => {
      setAutosaveState("saving");
      try {
        await apiFetch(`/v1/entries/${encodeURIComponent(entryId)}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim() || data.entry.title,
            source_name: sourceName.trim() || data.entry.source_name,
            source_url: sourceUrl.trim() || null,
            source_date: sourceDate || null,
            event_date: eventDate || null,
            content_rights: contentRights,
            is_key_moment: isKeyMoment,
            body,
            context_before: contextBefore.trim() || null,
            context_after: contextAfter.trim() || null,
            transcript: transcript.length > 0 ? transcript : null,
            edit_note: "Draft autosave",
          }),
        });
        setAutosaveState("saved");
      } catch {
        setAutosaveState("idle");
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [
    body,
    contentRights,
    contextAfter,
    contextBefore,
    data,
    entryId,
    eventDate,
    isKeyMoment,
    isPublishedThread,
    sourceDate,
    sourceName,
    sourceUrl,
    title,
    transcript,
  ]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaveError(null);
    setSaveMessage(null);

    if (isPublishedThread && !editNote.trim()) {
      setSaveError(
        "Honest history: edits to entries in a published thread require an edit note explaining what changed."
      );
      return;
    }

    setSaving(true);
    try {
      await apiFetch(`/v1/entries/${encodeURIComponent(entryId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: title.trim(),
          source_name: sourceName.trim(),
          source_url: sourceUrl.trim() || null,
          source_date: sourceDate || null,
          event_date: eventDate || null,
          content_rights: contentRights,
          is_key_moment: isKeyMoment,
          body,
          context_before: contextBefore.trim() || null,
          context_after: contextAfter.trim() || null,
          transcript: transcript.length > 0 ? transcript : null,
          edit_note: editNote.trim() || undefined,
        }),
      });
      setEditNote("");
      setSaveMessage(
        isPublishedThread
          ? "Saved as a new immutable version with edit note."
          : "Draft entry saved."
      );
      await loadEntry();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save entry.");
    } finally {
      setSaving(false);
    }
  };

  const handleBodySelect = () => {
    const el = bodyTextareaRef.current;
    if (!el) return;
    setSelectionRange({ start: el.selectionStart, end: el.selectionEnd });
  };

  const selectedText =
    selectionRange.end > selectionRange.start
      ? body.slice(selectionRange.start, selectionRange.end)
      : "";

  const handleCreatePassage = async () => {
    if (!selectedText.trim()) return;
    setCreatingPassage(true);
    setSaveError(null);
    try {
      await apiFetch(`/v1/entries/${encodeURIComponent(entryId)}/passages`, {
        method: "POST",
        body: JSON.stringify({
          entry_version_id: data?.current_version?.id,
          start_offset: selectionRange.start,
          end_offset: selectionRange.end,
          text: selectedText,
          speaker: passageSpeaker.trim() || null,
        }),
      });
      setPassageSpeaker("");
      setSelectionRange({ start: 0, end: 0 });
      setSaveMessage("Passage anchor created.");
      await loadEntry();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to create passage.");
    } finally {
      setCreatingPassage(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawReason.trim()) return;
    setWithdrawing(true);
    try {
      await apiFetch(`/v1/entries/${encodeURIComponent(entryId)}/withdraw`, {
        method: "POST",
        body: JSON.stringify({ reason: withdrawReason.trim() }),
      });
      setWithdrawOpen(false);
      setWithdrawReason("");
      setSaveMessage(
        "Entry withdrawn from public view. Existing response snapshots remain preserved."
      );
      await loadEntry();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Withdraw failed.");
    } finally {
      setWithdrawing(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: "48px 24px" }}>
        <LoadingState label="Loading entry editor…" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ padding: "48px 24px", maxWidth: "680px", margin: "0 auto" }}>
        <ErrorState
          title="Could not load entry"
          description={error ?? "Entry not found."}
          onRetry={() => void loadEntry()}
        />
      </div>
    );
  }

  return (
    <main
      data-testid="entry-editor-page"
      style={{
        maxWidth: "1180px",
        margin: "0 auto",
        padding: "24px 24px 72px 24px",
        display: "flex",
        flexDirection: "column",
        gap: "20px",
      }}
    >
      {offline && <OfflineBanner />}

      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Badge variant={isPublishedThread ? "added" : "draft"}>
              {isPublishedThread ? "Published thread entry" : "Draft entry"}
            </Badge>
            {data.withdrawn && <Badge variant="removed">Source withdrawn</Badge>}
            {!isPublishedThread && autosaveState !== "idle" && (
              <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                {autosaveState === "saving" ? "Autosaving draft…" : "Draft autosaved"}
              </span>
            )}
          </div>
          <h1 style={{ margin: "4px 0 0 0", fontSize: "28px", fontWeight: 800 }}>
            Entry Editor
          </h1>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {data.entry.thread_id ? (
            <>
              <Link href={`/author/threads/${data.entry.thread_id}`}>
                <Button variant="secondary" size="sm">
                  Thread Editor
                </Button>
              </Link>
              <Link href={`/threads/${data.entry.thread_id}?entry=${data.entry.id}`}>
                <Button variant="ghost" size="sm">
                  View in Thread →
                </Button>
              </Link>
            </>
          ) : (
            <Link href="/inbox">
              <Button variant="secondary" size="sm">
                Back to Inbox
              </Button>
            </Link>
          )}
          {!data.withdrawn && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => setWithdrawOpen(true)}
            >
              Withdraw entry
            </Button>
          )}
        </div>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.35fr) minmax(300px, 0.95fr)",
          gap: "20px",
          alignItems: "start",
        }}
      >
        {/* Left: Editor Form */}
        <form
          onSubmit={handleSave}
          style={{ display: "flex", flexDirection: "column", gap: "16px" }}
        >
          <Card
            padding="md"
            style={{ display: "flex", flexDirection: "column", gap: "12px" }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Entry Kind
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as EntryKind)}
                  style={INPUT_STYLE}
                >
                  {ENTRY_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>

              <label style={LABEL_STYLE}>
                Content Rights
                <select
                  value={contentRights}
                  onChange={(e) => setContentRights(e.target.value as ContentRights)}
                  style={INPUT_STYLE}
                >
                  <option value="public_record">Public record</option>
                  <option value="owned">Owned</option>
                  <option value="transcript">Transcript</option>
                  <option value="third_party_excerpt">
                    Third-party excerpt (≤ {FAIR_USE_LIMITS.maxExcerptChars} chars)
                  </option>
                </select>
              </label>
            </div>

            <label style={LABEL_STYLE}>
              Title
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Source Name
                <input
                  type="text"
                  required
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Source URL
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Source Date
                <input
                  type="date"
                  value={sourceDate}
                  onChange={(e) => setSourceDate(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Event Date
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "13px",
                  fontWeight: 600,
                  marginTop: "18px",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={isKeyMoment}
                  onChange={(e) => setIsKeyMoment(e.target.checked)}
                />
                Mark as Key Moment
              </label>
            </div>

            <label style={LABEL_STYLE}>
              Primary-Source Body{" "}
              {contentRights === "third_party_excerpt" && (
                <span>
                  ({body.length}/{FAIR_USE_LIMITS.maxExcerptChars} chars)
                </span>
              )}
              <textarea
                ref={bodyTextareaRef}
                rows={7}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onSelect={handleBodySelect}
                onMouseUp={handleBodySelect}
                onKeyUp={handleBodySelect}
                style={{
                  ...INPUT_STYLE,
                  fontFamily: "var(--font-serif)",
                  fontSize: "16px",
                  lineHeight: 1.5,
                }}
              />
            </label>

            {/* Passage Creation Bar from highlighted span */}
            <div
              data-testid="passage-creator"
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                border: "1px dashed var(--line)",
                background: "var(--surface-0)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
                Highlight text above to create a quotable Passage anchor
              </div>
              {selectedText.trim() ? (
                <>
                  <div
                    style={{
                      fontFamily: "var(--font-serif)",
                      fontSize: "14px",
                      padding: "6px 8px",
                      borderRadius: "6px",
                      background: "var(--surface-1)",
                    }}
                  >
                    “{selectedText}” (offsets {selectionRange.start}–{selectionRange.end})
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <input
                      type="text"
                      placeholder="Optional speaker name"
                      value={passageSpeaker}
                      onChange={(e) => setPassageSpeaker(e.target.value)}
                      style={{ ...INPUT_STYLE, flex: "1 1 180px" }}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={creatingPassage}
                      onClick={() => void handleCreatePassage()}
                    >
                      {creatingPassage ? "Creating…" : "Create passage"}
                    </Button>
                  </div>
                </>
              ) : (
                <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                  Select any phrase in the primary-source body to turn it into an immutable
                  passage for responses and comparisons.
                </div>
              )}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Context Before (optional, ≤ {FAIR_USE_LIMITS.maxContextChars} chars)
                <textarea
                  rows={2}
                  value={contextBefore}
                  onChange={(e) => setContextBefore(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Context After (optional, ≤ {FAIR_USE_LIMITS.maxContextChars} chars)
                <textarea
                  rows={2}
                  value={contextAfter}
                  onChange={(e) => setContextAfter(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
            </div>

            {/* Transcript Segments Editor */}
            {transcript.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--ink-muted)" }}>
                  Transcript Segments ({transcript.length})
                </div>
                {transcript.map((seg, idx) => (
                  <div
                    key={`tr-${idx}`}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "120px minmax(0, 1fr)",
                      gap: "8px",
                    }}
                  >
                    <input
                      type="text"
                      aria-label={`Speaker for segment ${idx + 1}`}
                      value={seg.speaker}
                      onChange={(e) =>
                        setTranscript((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, speaker: e.target.value } : item
                          )
                        )
                      }
                      style={INPUT_STYLE}
                    />
                    <input
                      type="text"
                      aria-label={`Transcript text for segment ${idx + 1}`}
                      value={seg.text}
                      onChange={(e) =>
                        setTranscript((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, text: e.target.value } : item
                          )
                        )
                      }
                      style={INPUT_STYLE}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Honest History Edit Note (required for published entries — G3) */}
            <label style={LABEL_STYLE}>
              Edit Note {isPublishedThread ? "(required for published entry)" : "(optional)"}
              <input
                type="text"
                required={isPublishedThread}
                data-testid="entry-edit-note-input"
                placeholder={
                  isPublishedThread
                    ? "Describe what changed and why (stored permanently in version history)…"
                    : "Optional note for this version…"
                }
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>

            {saveError && (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  background: "var(--diff-removed-bg)",
                  color: "var(--diff-removed-fg)",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                {saveError}
              </div>
            )}
            {saveMessage && (
              <div
                role="status"
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  background: "var(--diff-added-bg)",
                  color: "var(--diff-added-fg)",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                {saveMessage}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving
                  ? "Saving…"
                  : isPublishedThread
                    ? "Save new immutable version"
                    : "Save entry"}
              </Button>
            </div>
          </Card>
        </form>

        {/* Right: Live Collapsed/Expanded Preview + Passages + Immutable Version History */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <Card padding="md" data-testid="entry-live-preview">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                marginBottom: "12px",
              }}
            >
              <strong style={{ fontSize: "14px" }}>Live Card Preview</strong>
              <SegmentedControl<"collapsed" | "expanded">
                ariaLabel="Entry preview mode"
                value={previewMode}
                onChange={setPreviewMode}
                size="sm"
                options={[
                  { value: "collapsed", label: "Collapsed" },
                  { value: "expanded", label: "Expanded" },
                ]}
              />
            </div>

            <div
              style={{
                padding: "14px",
                borderRadius: "10px",
                border: "1px solid var(--line)",
                background: "var(--surface-0)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <EntryKindIcon kind={kind} showLabel />
                {sourceDate && (
                  <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                    {sourceDate}
                  </span>
                )}
                {isKeyMoment && <Badge variant="match">Key moment</Badge>}
              </div>
              <strong style={{ fontSize: "16px" }}>{title || "Untitled entry"}</strong>
              {previewMode === "expanded" && contextBefore && (
                <p style={{ margin: 0, fontSize: "13px", color: "var(--ink-muted)" }}>
                  {contextBefore}
                </p>
              )}
              <VoiceBlock
                voice="source"
                quoteScale={previewMode === "expanded" ? "card" : "preview"}
              >
                {previewMode === "collapsed"
                  ? body.slice(0, 180) + (body.length > 180 ? "…" : "")
                  : body}
              </VoiceBlock>
              {previewMode === "expanded" && contextAfter && (
                <p style={{ margin: 0, fontSize: "13px", color: "var(--ink-muted)" }}>
                  {contextAfter}
                </p>
              )}
              <div style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                {sourceName || "Source name"}
                {sourceUrl ? ` · ${sourceUrl}` : ""}
              </div>
            </div>
          </Card>

          {/* Passages */}
          <Card padding="md">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "14px", fontWeight: 700 }}>
              Passages ({data.passages.length})
            </h3>
            {data.passages.length === 0 ? (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--ink-muted)" }}>
                No passages yet. Highlight text in the body to add one.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {data.passages.map((p) => (
                  <VoiceBlock
                    key={p.id}
                    voice="source"
                    quoteScale="preview"
                    meta={
                      p.speaker
                        ? `${p.speaker} · offsets ${p.start_offset}–${p.end_offset}`
                        : `offsets ${p.start_offset}–${p.end_offset}`
                    }
                  >
                    “{p.text}”
                  </VoiceBlock>
                ))}
              </div>
            )}
          </Card>

          {/* Immutable Version History (G3) */}
          <Card padding="md" data-testid="entry-version-history">
            <h3 style={{ margin: "0 0 10px 0", fontSize: "14px", fontWeight: 700 }}>
              Immutable Version History ({data.versions.length})
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {data.versions.map((ver, idx) => {
                const prevVer = idx > 0 ? data.versions[idx - 1] : null;
                return (
                  <div
                    key={ver.id}
                    style={{
                      padding: "8px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                      fontSize: "12.5px",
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
                      }}
                    >
                      <strong>v{ver.version_no}</strong>
                      <span style={{ color: "var(--ink-muted)" }}>
                        {ver.created_at.slice(0, 10)}
                      </span>
                    </div>
                    {ver.edit_note && (
                      <div style={{ color: "var(--ink)" }}>Note: {ver.edit_note}</div>
                    )}
                    {prevVer && (
                      <Link
                        href={`/compare?a=${encodeURIComponent(`version:${prevVer.id}`)}&b=${encodeURIComponent(`version:${ver.id}`)}`}
                        style={{
                          fontSize: "12px",
                          fontWeight: 600,
                          color: "var(--ink-muted)",
                        }}
                      >
                        Compare v{prevVer.version_no} → v{ver.version_no}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      {/* Withdraw Confirmation Modal */}
      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title="Withdraw entry from public view"
        footer={
          <>
            <Button variant="ghost" onClick={() => setWithdrawOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!withdrawReason.trim() || withdrawing}
              onClick={() => void handleWithdraw()}
            >
              {withdrawing ? "Withdrawing…" : "Confirm withdrawal"}
            </Button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.5 }}>
            Withdrawing hides this primary source from public readers (displaying{" "}
            <strong>“Source withdrawn”</strong>). Any published reader responses anchored to
            this entry keep their immutable quoted snapshot intact for honest history.
          </p>
          <label style={LABEL_STYLE}>
            Withdrawal Reason (recorded in audit log)
            <input
              type="text"
              required
              placeholder="e.g. Retracted by original publisher or copyright notice"
              value={withdrawReason}
              onChange={(e) => setWithdrawReason(e.target.value)}
              style={INPUT_STYLE}
            />
          </label>
        </div>
      </Modal>
    </main>
  );
}
