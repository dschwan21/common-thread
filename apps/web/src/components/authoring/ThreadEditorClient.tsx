"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Modal,
  OfflineBanner,
  SegmentedControl,
} from "@common-thread/ui";
import type {
  EntryOrder,
  HubGraphResponse,
  Subject,
  ThreadDetailResponse,
  ThreadLayout,
  ThreadSectionKind,
  Visibility,
} from "@common-thread/schema";
import { apiFetch, type LinkSuggestionItem } from "@/lib/api";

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

export interface ThreadEditorClientProps {
  threadId: string;
}

export function ThreadEditorClient({ threadId }: ThreadEditorClientProps) {
  const [detail, setDetail] = useState<ThreadDetailResponse | null>(null);
  const [hubSubjects, setHubSubjects] = useState<Subject[]>([]);
  const [suggestions, setSuggestions] = useState<LinkSuggestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  // Thread metadata state
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [primarySubjectId, setPrimarySubjectId] = useState<string>("");
  const [layoutDefault, setLayoutDefault] = useState<ThreadLayout>("line");
  const [entryOrder, setEntryOrder] = useState<EntryOrder>("source_date");
  const [visibility, setVisibility] = useState<Visibility>("draft");

  // Section creation (FIX #4)
  const [sectionTitle, setSectionTitle] = useState("");
  const [sectionKind, setSectionKind] = useState<ThreadSectionKind>("phase");
  const [sectionDate, setSectionDate] = useState("");

  // Author note creation
  const [noteTargetId, setNoteTargetId] = useState<string>("thread");
  const [noteBody, setNoteBody] = useState("");
  const [noteTag, setNoteTag] = useState("");

  // Manual compare link creation
  const [linkFromEntryId, setLinkFromEntryId] = useState("");
  const [linkToEntryId, setLinkToEntryId] = useState("");
  const [linkLabel, setLinkLabel] = useState("Position shift");

  // CSV / Markdown Importer
  const [importFormat, setImportFormat] = useState<"csv" | "markdown">("csv");
  const [importContent, setImportContent] = useState("");
  const [importing, setImporting] = useState(false);

  // Publish Checklist Modal
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [skipReason, setSkipReason] = useState("");
  const [publishing, setPublishing] = useState(false);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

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

  const loadThread = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const td = await apiFetch<ThreadDetailResponse>(
        `/v1/threads/${encodeURIComponent(threadId)}`
      );
      setDetail(td);
      setTitle(td.thread.title);
      setSummary(td.thread.summary);
      setLayoutDefault(td.thread.layout_default);
      setEntryOrder(td.thread.entry_order);
      setVisibility(td.thread.visibility);
      const sids = td.subjects.map((s) => s.subject.id);
      setSelectedSubjectIds(sids);
      setPrimarySubjectId(
        td.subjects.find((s) => s.is_primary)?.subject.id ?? sids[0] ?? ""
      );

      if (td.entries.length >= 2) {
        setLinkFromEntryId((prev) => prev || td.entries[0]!.entry.id);
        setLinkToEntryId(
          (prev) => prev || td.entries[td.entries.length - 1]!.entry.id
        );
      }

      const [hubGraph, suggRes] = await Promise.all([
        apiFetch<HubGraphResponse>(
          `/v1/hubs/${encodeURIComponent(td.hub.id)}/graph`
        ).catch(() => null),
        apiFetch<{ suggestions: LinkSuggestionItem[] }>(
          `/v1/links/suggestions?thread=${encodeURIComponent(threadId)}`
        ).catch(() => ({ suggestions: [] })),
      ]);

      if (hubGraph) setHubSubjects(hubGraph.subjects);
      setSuggestions(suggRes.suggestions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load thread.");
    } finally {
      setLoading(false);
    }
  }, [threadId]);

  useEffect(() => {
    void loadThread();
  }, [loadThread]);

  // Publish Checklist evaluation
  const checklistItems = useMemo(() => {
    if (!detail) return [];
    const entries = detail.entries;
    const missingDates = entries.filter((e) => !e.entry.source_date && !e.entry.event_date);
    const missingSources = entries.filter((e) => !e.entry.source_name.trim());
    const missingQuotes = entries.filter(
      (e) =>
        e.passages.length === 0 &&
        !(e.current_version?.body && e.current_version.body.trim().length >= 20)
    );
    return [
      {
        id: "summary",
        label: "Thread has a clear one-line summary",
        ok: summary.trim().length > 0,
      },
      {
        id: "entries",
        label: "Thread contains at least one primary-source entry",
        ok: entries.length > 0,
      },
      {
        id: "dates",
        label: "Every entry has a source date or event date",
        ok: missingDates.length === 0,
      },
      {
        id: "sources",
        label: "Every entry has a source name",
        ok: missingSources.length === 0,
      },
      {
        id: "quotes",
        label: "Every entry has a real quote span or body",
        ok: missingQuotes.length === 0,
      },
    ];
  }, [detail, summary]);

  const unmetChecklist = checklistItems.filter((item) => !item.ok);

  // Live CSV / Markdown import preview count
  const importPreviewCount = useMemo(() => {
    const trimmed = importContent.trim();
    if (!trimmed) return 0;
    if (importFormat === "csv") {
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
      return Math.max(0, lines.length - 1);
    }
    return trimmed.split(/^##\s+/m).filter((s) => s.trim().length > 0).length;
  }, [importContent, importFormat]);

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setActionErr(null);
    setStatusMsg(null);
    try {
      await apiFetch(`/v1/threads/${encodeURIComponent(threadId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: title.trim(),
          summary: summary.trim(),
          layout_default: layoutDefault,
          entry_order: entryOrder,
          visibility,
          subject_ids: selectedSubjectIds,
          primary_subject_id: primarySubjectId || selectedSubjectIds[0] || null,
        }),
      });
      setStatusMsg("Thread settings saved.");
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to save thread.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddSection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sectionTitle.trim()) return;
    setActionErr(null);
    try {
      await apiFetch(`/v1/threads/${encodeURIComponent(threadId)}/sections`, {
        method: "POST",
        body: JSON.stringify({
          title: sectionTitle.trim(),
          kind: sectionKind,
          event_date: sectionKind === "event_group" && sectionDate ? sectionDate : null,
        }),
      });
      setSectionTitle("");
      setSectionDate("");
      setStatusMsg("Section added.");
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to add section.");
    }
  };

  const handleAddNote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!noteBody.trim()) return;
    setActionErr(null);
    try {
      const isThreadTarget = noteTargetId === "thread";
      await apiFetch("/v1/notes", {
        method: "POST",
        body: JSON.stringify({
          target_type: isThreadTarget ? "thread" : "entry",
          target_id: isThreadTarget ? threadId : noteTargetId,
          body: noteBody.trim(),
          framing_tag: noteTag.trim() || null,
        }),
      });
      setNoteBody("");
      setNoteTag("");
      setStatusMsg("Author note added.");
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to add note.");
    }
  };

  const handleCreateLink = async (payload: {
    from_ref_type: "entry" | "passage";
    from_ref_id: string;
    to_ref_type: "entry" | "passage";
    to_ref_id: string;
    label: string;
  }) => {
    setActionErr(null);
    try {
      await apiFetch("/v1/links", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setStatusMsg("Compare link created.");
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to create compare link.");
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    setActionErr(null);
    try {
      await apiFetch(`/v1/threads/${encodeURIComponent(threadId)}/publish`, {
        method: "POST",
        body: JSON.stringify(
          unmetChecklist.length > 0 && skipReason.trim()
            ? { skip_checklist_reason: skipReason.trim() }
            : {}
        ),
      });
      setPublishModalOpen(false);
      setSkipReason("");
      setStatusMsg("Thread published.");
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Publish failed.");
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    setActionErr(null);
    try {
      await apiFetch(`/v1/threads/${encodeURIComponent(threadId)}/unpublish`, {
        method: "POST",
      });
      setStatusMsg("Thread returned to draft status.");
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Unpublish failed.");
    }
  };

  const handleImport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!importContent.trim()) return;
    setImporting(true);
    setActionErr(null);
    try {
      const res = await apiFetch<{ imported_count: number }>(
        `/v1/threads/${encodeURIComponent(threadId)}/import`,
        {
          method: "POST",
          body: JSON.stringify({
            format: importFormat,
            content: importContent,
          }),
        }
      );
      setImportContent("");
      setStatusMsg(`Imported ${res.imported_count} entries into thread.`);
      await loadThread();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: "48px 24px" }}>
        <LoadingState label="Loading thread editor…" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div style={{ padding: "48px 24px", maxWidth: "680px", margin: "0 auto" }}>
        <ErrorState
          title="Could not load thread"
          description={error ?? "Thread not found."}
          onRetry={() => void loadThread()}
        />
      </div>
    );
  }

  return (
    <main
      data-testid="thread-editor-page"
      style={{
        maxWidth: "1080px",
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
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Badge
              variant={detail.thread.status === "published" ? "added" : "draft"}
            >
              {detail.thread.status}
            </Badge>
            <Badge variant="neutral">{detail.thread.visibility}</Badge>
          </div>
          <h1 style={{ margin: "4px 0 0 0", fontSize: "28px", fontWeight: 800 }}>
            Thread Editor: {detail.thread.title}
          </h1>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Link href={`/hubs/${detail.hub.id}`}>
            <Button variant="ghost" size="sm">
              Back to Hub
            </Button>
          </Link>
          <Link href={`/threads/${detail.thread.id}`}>
            <Button variant="secondary" size="sm">
              View Thread →
            </Button>
          </Link>
          {detail.thread.status === "published" ? (
            <Button variant="secondary" size="sm" onClick={() => void handleUnpublish()}>
              Unpublish
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setPublishModalOpen(true)}
            >
              Publish thread
            </Button>
          )}
        </div>
      </header>

      {statusMsg && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: "8px",
            background: "var(--diff-added-bg)",
            color: "var(--diff-added-fg)",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {statusMsg}
        </div>
      )}
      {actionErr && (
        <div
          role="alert"
          style={{
            padding: "10px 14px",
            borderRadius: "8px",
            background: "var(--diff-removed-bg)",
            color: "var(--diff-removed-fg)",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {actionErr}
        </div>
      )}

      {/* 1. Metadata, Multi-Subject Tags, Layout & Order */}
      <Card padding="md">
        <form
          onSubmit={handleSaveSettings}
          style={{ display: "flex", flexDirection: "column", gap: "12px" }}
        >
          <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 700 }}>
            Thread Settings &amp; Subjects
          </h2>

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

          <label style={LABEL_STYLE}>
            One-line Summary
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              style={INPUT_STYLE}
            />
          </label>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
            }}
          >
            <label style={LABEL_STYLE}>
              Default Layout
              <select
                value={layoutDefault}
                onChange={(e) => setLayoutDefault(e.target.value as ThreadLayout)}
                style={INPUT_STYLE}
              >
                <option value="line">Line (chronological rail)</option>
                <option value="reader">Reader (editorial column)</option>
                <option value="sources">Sources (two-pane table)</option>
              </select>
            </label>
            <label style={LABEL_STYLE}>
              Entry Ordering
              <select
                value={entryOrder}
                onChange={(e) => setEntryOrder(e.target.value as EntryOrder)}
                style={INPUT_STYLE}
              >
                <option value="source_date">Source date</option>
                <option value="event_date">Event date</option>
                <option value="manual">Manual order</option>
              </select>
            </label>
            <label style={LABEL_STYLE}>
              Visibility
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as Visibility)}
                style={INPUT_STYLE}
              >
                <option value="draft">Draft (members only)</option>
                <option value="unlisted">Unlisted (direct link)</option>
                <option value="public">Public</option>
              </select>
            </label>
          </div>

          {hubSubjects.length > 0 && (
            <div>
              <div
                style={{
                  fontSize: "12.5px",
                  fontWeight: 600,
                  color: "var(--ink-muted)",
                  marginBottom: "8px",
                }}
              >
                Linked Subjects (multi-subject threads sit between subjects on the Hub Graph)
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                {hubSubjects.map((sub) => {
                  const checked = selectedSubjectIds.includes(sub.id);
                  return (
                    <label
                      key={sub.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "5px 10px",
                        borderRadius: "8px",
                        border: "1px solid var(--line)",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedSubjectIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== sub.id)
                              : [...prev, sub.id]
                          );
                        }}
                      />
                      <Badge variant="subject" subjectToken={sub.color_token}>
                        {sub.title}
                      </Badge>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? "Saving…" : "Save settings"}
            </Button>
          </div>
        </form>
      </Card>

      {/* 2. Sections (Phases & Event Groups — FIX #4) + Author Notes */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "16px",
        }}
      >
        <Card padding="md" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Sections: Phases &amp; Event Groups ({detail.sections.length})
          </h2>
          {detail.sections.map((sec) => (
            <div
              key={sec.id}
              style={{
                padding: "8px 10px",
                borderRadius: "8px",
                border: "1px solid var(--line)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "13px",
              }}
            >
              <strong>{sec.title}</strong>
              <Badge variant="neutral">
                {sec.kind}
                {sec.event_date ? ` · ${sec.event_date}` : ""}
              </Badge>
            </div>
          ))}
          <form
            onSubmit={handleAddSection}
            style={{ display: "flex", flexDirection: "column", gap: "8px" }}
          >
            <input
              type="text"
              placeholder="e.g. Phase 1: Foundations or May 2023 Hearing"
              value={sectionTitle}
              onChange={(e) => setSectionTitle(e.target.value)}
              style={INPUT_STYLE}
            />
            <div style={{ display: "flex", gap: "8px" }}>
              <select
                value={sectionKind}
                onChange={(e) => setSectionKind(e.target.value as ThreadSectionKind)}
                style={INPUT_STYLE}
              >
                <option value="phase">Phase (Roadmap)</option>
                <option value="event_group">Event Group</option>
              </select>
              {sectionKind === "event_group" && (
                <input
                  type="date"
                  value={sectionDate}
                  onChange={(e) => setSectionDate(e.target.value)}
                  style={INPUT_STYLE}
                />
              )}
            </div>
            <Button type="submit" variant="secondary" size="sm">
              Add section
            </Button>
          </form>
        </Card>

        <Card padding="md" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Author Notes ({detail.notes.length})
          </h2>
          <form
            onSubmit={handleAddNote}
            style={{ display: "flex", flexDirection: "column", gap: "8px" }}
          >
            <select
              value={noteTargetId}
              onChange={(e) => setNoteTargetId(e.target.value)}
              style={INPUT_STYLE}
            >
              <option value="thread">Attach to Thread overview</option>
              {detail.entries.map((item) => (
                <option key={item.entry.id} value={item.entry.id}>
                  Entry: {item.entry.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Optional framing tag (e.g. Context, Timeline note)"
              value={noteTag}
              onChange={(e) => setNoteTag(e.target.value)}
              style={INPUT_STYLE}
            />
            <textarea
              rows={3}
              placeholder="Write researcher framing note (distinct Author voice)…"
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              style={INPUT_STYLE}
            />
            <Button type="submit" variant="secondary" size="sm">
              Add author note
            </Button>
          </form>
        </Card>
      </div>

      {/* 3. Compare Links & Suggestions */}
      <Card padding="md" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
          Compare Links &amp; Suggested Disagreements
        </h2>

        {suggestions.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
              Automatic Suggestions (one-click accept)
            </div>
            {suggestions.map((s, idx) => (
              <div
                key={`sugg-${idx}`}
                style={{
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px dashed var(--match-glow, #FFD36B)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <div>
                  <Badge variant="match" style={{ marginRight: "6px" }}>
                    {s.marker}
                  </Badge>
                  <strong style={{ fontSize: "13.5px" }}>{s.label}</strong>
                  <div style={{ fontSize: "12px", color: "var(--ink-muted)", marginTop: "2px" }}>
                    {s.reason}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    void handleCreateLink({
                      from_ref_type: s.from_ref_type,
                      from_ref_id: s.from_ref_id,
                      to_ref_type: s.to_ref_type,
                      to_ref_id: s.to_ref_id,
                      label: s.label,
                    })
                  }
                >
                  Accept compare link
                </Button>
              </div>
            ))}
          </div>
        )}

        {detail.entries.length >= 2 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr auto",
              gap: "8px",
              alignItems: "end",
            }}
          >
            <label style={LABEL_STYLE}>
              From Entry
              <select
                value={linkFromEntryId}
                onChange={(e) => setLinkFromEntryId(e.target.value)}
                style={INPUT_STYLE}
              >
                {detail.entries.map((item) => (
                  <option key={item.entry.id} value={item.entry.id}>
                    {item.entry.title}
                  </option>
                ))}
              </select>
            </label>
            <label style={LABEL_STYLE}>
              To Entry
              <select
                value={linkToEntryId}
                onChange={(e) => setLinkToEntryId(e.target.value)}
                style={INPUT_STYLE}
              >
                {detail.entries.map((item) => (
                  <option key={item.entry.id} value={item.entry.id}>
                    {item.entry.title}
                  </option>
                ))}
              </select>
            </label>
            <label style={LABEL_STYLE}>
              Link Label
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
            <Button
              variant="secondary"
              size="sm"
              disabled={!linkFromEntryId || !linkToEntryId || linkFromEntryId === linkToEntryId}
              onClick={() =>
                void handleCreateLink({
                  from_ref_type: "entry",
                  from_ref_id: linkFromEntryId,
                  to_ref_type: "entry",
                  to_ref_id: linkToEntryId,
                  label: linkLabel.trim() || "Compare",
                })
              }
            >
              Link
            </Button>
          </div>
        )}
      </Card>

      {/* 4. Entries List + CSV / Markdown Importer */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "16px",
        }}
      >
        <Card padding="md" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Entries in Thread ({detail.entries.length})
          </h2>
          {detail.entries.map(({ entry }) => (
            <div
              key={entry.id}
              style={{
                padding: "8px 10px",
                borderRadius: "8px",
                border: "1px solid var(--line)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
              }}
            >
              <div>
                <strong style={{ fontSize: "13.5px" }}>{entry.title}</strong>
                <div style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                  {entry.source_name}
                  {entry.source_date ? ` · ${entry.source_date}` : ""}
                </div>
              </div>
              <Link href={`/author/entries/${entry.id}`}>
                <Button variant="ghost" size="sm">
                  Edit
                </Button>
              </Link>
            </div>
          ))}
        </Card>

        <Card padding="md" data-testid="thread-importer">
          <form
            onSubmit={handleImport}
            style={{ display: "flex", flexDirection: "column", gap: "10px" }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
              }}
            >
              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
                CSV &amp; Markdown Importer
              </h2>
              <SegmentedControl<"csv" | "markdown">
                ariaLabel="Import format"
                value={importFormat}
                onChange={setImportFormat}
                size="sm"
                options={[
                  { value: "csv", label: "CSV" },
                  { value: "markdown", label: "Markdown" },
                ]}
              />
            </div>

            <input
              type="file"
              accept=".csv,.md,.txt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.name.endsWith(".md")) setImportFormat("markdown");
                else if (file.name.endsWith(".csv")) setImportFormat("csv");
                file.text().then(setImportContent).catch(() => {});
              }}
              style={INPUT_STYLE}
            />

            <textarea
              rows={5}
              placeholder={
                importFormat === "csv"
                  ? "title,source_name,source_date,kind,body\nHearing Statement,City Clerk,2024-05-12,record,Verbatim testimony..."
                  : "## Hearing Statement\n- source: City Clerk\n- date: 2024-05-12\n\nVerbatim testimony..."
              }
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
              style={{ ...INPUT_STYLE, fontFamily: "var(--font-mono)", fontSize: "12.5px" }}
            />

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                Preview: {importPreviewCount}{" "}
                {importPreviewCount === 1 ? "entry" : "entries"} detected
              </span>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={importing || importPreviewCount === 0}
              >
                {importing ? "Importing…" : `Import ${importFormat.toUpperCase()}`}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {/* Publish Checklist Modal */}
      <Modal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        title="Publish Checklist"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPublishModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={
                publishing ||
                (unmetChecklist.length > 0 && skipReason.trim().length < 3)
              }
              onClick={() => void handlePublish()}
            >
              {publishing ? "Publishing…" : "Publish thread"}
            </Button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <ul
            style={{
              listStyle: "none",
              margin: 0,
              padding: 0,
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            {checklistItems.map((item) => (
              <li
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "14px",
                }}
              >
                <Badge variant={item.ok ? "added" : "match"}>
                  {item.ok ? "Pass" : "Needs attention"}
                </Badge>
                <span>{item.label}</span>
              </li>
            ))}
          </ul>

          {unmetChecklist.length > 0 && (
            <label style={LABEL_STYLE}>
              Skip unmet checklist items (reason logged in audit history)
              <input
                type="text"
                placeholder="Explain why you are publishing with unmet checks…"
                value={skipReason}
                onChange={(e) => setSkipReason(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
          )}
        </div>
      </Modal>
    </main>
  );
}
