"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  HubGraphCanvas,
  type Point2D,
  type SavedNodePositions,
} from "@common-thread/graph";
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  OfflineBanner,
  useTheme,
} from "@common-thread/ui";
import {
  SUBJECT_COLOR_TOKENS,
  type HubGraphResponse,
  type SubjectColorToken,
  type Visibility,
} from "@common-thread/schema";
import { apiFetch } from "@/lib/api";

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

export interface HubEditorClientProps {
  hubId: string;
}

export function HubEditorClient({ hubId }: HubEditorClientProps) {
  const router = useRouter();
  const { effectiveTheme } = useTheme();

  const [graph, setGraph] = useState<HubGraphResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  // Draggable node positions
  const [positions, setPositions] = useState<SavedNodePositions>({});
  const [dirtyLayout, setDirtyLayout] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);

  // Hub settings & 3 suggested questions
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [questions, setQuestions] = useState<[string, string, string]>(["", "", ""]);
  const [savingHub, setSavingHub] = useState(false);

  // Create Subject
  const [newSubjectTitle, setNewSubjectTitle] = useState("");
  const [newSubjectColor, setNewSubjectColor] =
    useState<SubjectColorToken>("subject-blue");

  // Create Thread
  const [newThreadTitle, setNewThreadTitle] = useState("");
  const [newThreadSubjectId, setNewThreadSubjectId] = useState("");

  // Create Child Hub (FIX #1)
  const [newChildHubTitle, setNewChildHubTitle] = useState("");
  const [newChildHubSummary, setNewChildHubSummary] = useState("");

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

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<HubGraphResponse>(
        `/v1/hubs/${encodeURIComponent(hubId)}/graph`
      );
      setGraph(data);
      setTitle(data.hub.title);
      setSummary(data.hub.summary);
      setVisibility(data.hub.visibility);
      setPositions(data.hub.position?.node_positions ?? {});
      setDirtyLayout(false);
      const sq = data.hub.suggested_questions ?? [];
      setQuestions([
        sq[0]?.question ?? "",
        sq[1]?.question ?? "",
        sq[2]?.question ?? "",
      ]);
      if (data.subjects.length > 0) {
        setNewThreadSubjectId((prev) => prev || data.subjects[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load hub editor.");
    } finally {
      setLoading(false);
    }
  }, [hubId]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const handleNodePositionChange = useCallback((nodeId: string, pos: Point2D) => {
    setPositions((prev) => ({ ...prev, [nodeId]: pos }));
    setDirtyLayout(true);
  }, []);

  const handleSaveLayout = async () => {
    if (!graph) return;
    setSavingLayout(true);
    setActionErr(null);
    setStatusMsg(null);
    try {
      await apiFetch(`/v1/hubs/${encodeURIComponent(graph.hub.id)}/layout`, {
        method: "PUT",
        body: JSON.stringify({
          position: {
            x: graph.hub.position?.x ?? 0,
            y: graph.hub.position?.y ?? 0,
            zoom: graph.hub.position?.zoom ?? 1,
            node_positions: positions,
          },
        }),
      });
      setDirtyLayout(false);
      setStatusMsg("Saved node positions to hub layout.");
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to save layout.");
    } finally {
      setSavingLayout(false);
    }
  };

  const handleResetLayout = async () => {
    if (!graph) return;
    setPositions({});
    setDirtyLayout(true);
  };

  const handleSaveHubSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!graph) return;
    setSavingHub(true);
    setActionErr(null);
    setStatusMsg(null);
    try {
      const cleanedQuestions = questions
        .map((q, idx) => ({ id: `sq-${idx + 1}`, question: q.trim() }))
        .filter((q) => q.question.length > 0);

      await apiFetch(`/v1/hubs/${encodeURIComponent(graph.hub.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: title.trim(),
          summary: summary.trim(),
          visibility,
          suggested_questions: cleanedQuestions,
        }),
      });
      setStatusMsg("Hub settings and suggested questions saved.");
      await loadHub();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to update hub.");
    } finally {
      setSavingHub(false);
    }
  };

  const handleCreateSubject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!graph || !newSubjectTitle.trim()) return;
    setActionErr(null);
    try {
      await apiFetch(`/v1/hubs/${encodeURIComponent(graph.hub.id)}/subjects`, {
        method: "POST",
        body: JSON.stringify({
          title: newSubjectTitle.trim(),
          color_token: newSubjectColor,
          order: graph.subjects.length,
        }),
      });
      setNewSubjectTitle("");
      setStatusMsg("Subject added.");
      await loadHub();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not add subject.");
    }
  };

  const handleUpdateSubjectColor = async (
    subjectId: string,
    color_token: SubjectColorToken
  ) => {
    setActionErr(null);
    try {
      await apiFetch(`/v1/subjects/${encodeURIComponent(subjectId)}`, {
        method: "PATCH",
        body: JSON.stringify({ color_token }),
      });
      setStatusMsg("Subject color updated.");
      await loadHub();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not update subject.");
    }
  };

  const handleCreateThread = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!graph || !newThreadTitle.trim()) return;
    setActionErr(null);
    try {
      const created = await apiFetch<{ id: string }>(
        `/v1/hubs/${encodeURIComponent(graph.hub.id)}/threads`,
        {
          method: "POST",
          body: JSON.stringify({
            title: newThreadTitle.trim(),
            subject_ids: newThreadSubjectId ? [newThreadSubjectId] : [],
            primary_subject_id: newThreadSubjectId || undefined,
            visibility: "draft",
          }),
        }
      );
      setNewThreadTitle("");
      setStatusMsg("Draft thread created.");
      router.push(`/author/threads/${created.id}`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not create thread.");
    }
  };

  const handleCreateChildHub = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!graph || !newChildHubTitle.trim()) return;
    setActionErr(null);
    try {
      await apiFetch(
        `/v1/spaces/${encodeURIComponent(graph.space.id)}/hubs`,
        {
          method: "POST",
          body: JSON.stringify({
            parent_hub_id: graph.hub.id,
            title: newChildHubTitle.trim(),
            summary: newChildHubSummary.trim(),
            visibility: "public",
          }),
        }
      );
      setNewChildHubTitle("");
      setNewChildHubSummary("");
      setStatusMsg("Child hub portal created.");
      await loadHub();
    } catch (err) {
      setActionErr(
        err instanceof Error ? err.message : "Could not create child hub."
      );
    }
  };

  if (loading) {
    return (
      <div style={{ padding: "48px 24px" }}>
        <LoadingState label="Loading hub editor…" />
      </div>
    );
  }

  if (error || !graph) {
    return (
      <div style={{ padding: "48px 24px", maxWidth: "680px", margin: "0 auto" }}>
        <ErrorState
          title="Could not load hub editor"
          description={error ?? "Hub not found."}
          onRetry={() => void loadHub()}
        />
      </div>
    );
  }

  return (
    <main
      data-testid="hub-editor-page"
      style={{
        maxWidth: "1200px",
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
          <Badge variant="neutral">{graph.hub.visibility}</Badge>
          <h1 style={{ margin: "4px 0 0 0", fontSize: "28px", fontWeight: 800 }}>
            Hub Editor: {graph.hub.title}
          </h1>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Link href={`/hubs/${graph.hub.id}`}>
            <Button variant="secondary" size="sm">
              View Hub Graph →
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleResetLayout()}
          >
            Reset auto-layout
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!dirtyLayout || savingLayout}
            onClick={() => void handleSaveLayout()}
          >
            {savingLayout
              ? "Saving layout…"
              : dirtyLayout
                ? "Save layout positions"
                : "Layout saved"}
          </Button>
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

      {/* Interactive Draggable Hub Graph Canvas */}
      <Card padding="none" style={{ overflow: "hidden" }}>
        <div
          style={{
            padding: "10px 16px",
            borderBottom: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "12.5px",
            color: "var(--ink-muted)",
          }}
        >
          <span>
            Drag any hub, subject, child hub portal, or thread node to pin its exact coordinates.
          </span>
          <span>{Object.keys(positions).length} pinned node(s)</span>
        </div>
        <div style={{ height: "480px" }}>
          <HubGraphCanvas
            graph={graph}
            editable
            savedPositions={positions}
            theme={effectiveTheme === "dark" ? "dark" : "dark"}
            onNodePositionChange={handleNodePositionChange}
            onOpenThread={(t) => router.push(`/author/threads/${t.thread.id}`)}
            onOpenChildHub={(c) => router.push(`/author/hubs/${c.hub.id}`)}
          />
        </div>
      </Card>

      {/* Hub Settings + Suggested Questions & Subjects */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "16px",
        }}
      >
        <Card padding="md">
          <form
            onSubmit={handleSaveHubSettings}
            style={{ display: "flex", flexDirection: "column", gap: "12px" }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
              Hub Metadata &amp; Suggested Questions
            </h2>
            <label style={LABEL_STYLE}>
              Hub Title
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
            <label style={LABEL_STYLE}>
              Summary
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
            <label style={LABEL_STYLE}>
              Visibility
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as Visibility)}
                style={INPUT_STYLE}
              >
                <option value="draft">Draft (members only)</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </label>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--ink-muted)" }}>
                3 Suggested Questions (displayed on Hub open)
              </span>
              {[0, 1, 2].map((idx) => (
                <input
                  key={`sq-input-${idx}`}
                  type="text"
                  placeholder={`Suggested question #${idx + 1}`}
                  value={questions[idx]}
                  onChange={(e) => {
                    const next: [string, string, string] = [...questions] as [
                      string,
                      string,
                      string,
                    ];
                    next[idx] = e.target.value;
                    setQuestions(next);
                  }}
                  style={INPUT_STYLE}
                />
              ))}
            </div>

            <Button type="submit" variant="primary" size="sm" disabled={savingHub}>
              {savingHub ? "Saving…" : "Save hub settings"}
            </Button>
          </form>
        </Card>

        <Card padding="md" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Subjects ({graph.subjects.length}) — Color = Subject only
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {graph.subjects.map((sub) => (
              <div
                key={sub.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  padding: "8px 10px",
                  borderRadius: "8px",
                  border: "1px solid var(--line)",
                }}
              >
                <Badge variant="subject" subjectToken={sub.color_token}>
                  {sub.title}
                </Badge>
                <select
                  aria-label={`Color for ${sub.title}`}
                  value={sub.color_token}
                  onChange={(e) =>
                    void handleUpdateSubjectColor(
                      sub.id,
                      e.target.value as SubjectColorToken
                    )
                  }
                  style={{
                    padding: "5px 8px",
                    borderRadius: "6px",
                    border: "1px solid var(--line)",
                    background: "var(--surface-0)",
                    color: "var(--ink)",
                    fontSize: "12px",
                  }}
                >
                  {SUBJECT_COLOR_TOKENS.map((tok) => (
                    <option key={tok} value={tok}>
                      {tok}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleCreateSubject}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              paddingTop: "10px",
              borderTop: "1px solid var(--line)",
            }}
          >
            <strong style={{ fontSize: "13px" }}>Add Subject</strong>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                type="text"
                placeholder="Subject title"
                value={newSubjectTitle}
                onChange={(e) => setNewSubjectTitle(e.target.value)}
                style={INPUT_STYLE}
              />
              <select
                value={newSubjectColor}
                onChange={(e) =>
                  setNewSubjectColor(e.target.value as SubjectColorToken)
                }
                style={{ ...INPUT_STYLE, width: "160px" }}
              >
                {SUBJECT_COLOR_TOKENS.map((tok) => (
                  <option key={tok} value={tok}>
                    {tok}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="secondary" size="sm">
              Add subject
            </Button>
          </form>
        </Card>
      </div>

      {/* Create Thread & Create Child Hub Portal */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "16px",
        }}
      >
        <Card padding="md">
          <form
            onSubmit={handleCreateThread}
            style={{ display: "flex", flexDirection: "column", gap: "10px" }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
              Create Thread
            </h2>
            <input
              type="text"
              placeholder="New thread title"
              value={newThreadTitle}
              onChange={(e) => setNewThreadTitle(e.target.value)}
              style={INPUT_STYLE}
            />
            {graph.subjects.length > 0 && (
              <select
                value={newThreadSubjectId}
                onChange={(e) => setNewThreadSubjectId(e.target.value)}
                style={INPUT_STYLE}
              >
                <option value="">No primary subject</option>
                {graph.subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.title}
                  </option>
                ))}
              </select>
            )}
            <Button type="submit" variant="secondary" size="sm">
              Create &amp; edit thread
            </Button>
          </form>
        </Card>

        <Card padding="md">
          <form
            onSubmit={handleCreateChildHub}
            style={{ display: "flex", flexDirection: "column", gap: "10px" }}
          >
            <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
              Create Child Hub Portal (double-ring node)
            </h2>
            <input
              type="text"
              placeholder="Child hub title"
              value={newChildHubTitle}
              onChange={(e) => setNewChildHubTitle(e.target.value)}
              style={INPUT_STYLE}
            />
            <input
              type="text"
              placeholder="One-line summary"
              value={newChildHubSummary}
              onChange={(e) => setNewChildHubSummary(e.target.value)}
              style={INPUT_STYLE}
            />
            <Button type="submit" variant="secondary" size="sm">
              Create child hub portal
            </Button>
          </form>
        </Card>
      </div>
    </main>
  );
}
