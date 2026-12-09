"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  EntryKindIcon,
  ErrorState,
  LoadingState,
  OfflineBanner,
  VoiceBlock,
} from "@common-thread/ui";
import type {
  Entry,
  EntryVersion,
  Hub,
  HubGraphResponse,
  SpaceDetailResponse,
  ThreadDetailResponse,
} from "@common-thread/schema";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CaptureBar } from "./CaptureBar";

interface InboxItem {
  entry: Entry;
  current_version: EntryVersion | null;
}

interface InboxApiResponse {
  space_id?: string;
  items: InboxItem[];
}

interface HubThreadsOption {
  hub: Hub;
  threads: Array<{ id: string; title: string }>;
}

export function InboxClient() {
  const { user, spaces, loading: authLoading, openAuthModal } = useAuth();
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>("");
  const [items, setItems] = useState<InboxItem[]>([]);
  const [hubOptions, setHubOptions] = useState<HubThreadsOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  // Per-entry filing target state
  const [targetThreadByEntry, setTargetThreadByEntry] = useState<
    Record<string, string>
  >({});
  const [sectionsByThread, setSectionsByThread] = useState<
    Record<string, Array<{ id: string; title: string }>>
  >({});
  const [targetSectionByEntry, setTargetSectionByEntry] = useState<
    Record<string, string>
  >({});
  const [filingEntryId, setFilingEntryId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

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

  useEffect(() => {
    if (!selectedSpaceId && spaces.length > 0) {
      setSelectedSpaceId(spaces[0]!.space.id);
    }
  }, [spaces, selectedSpaceId]);

  const activeSpace = spaces.find((s) => s.space.id === selectedSpaceId)?.space;

  const loadInbox = useCallback(async () => {
    if (!user || !selectedSpaceId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const inboxRes = await apiFetch<InboxApiResponse>(
        `/v1/inbox?space_id=${encodeURIComponent(selectedSpaceId)}`
      );
      setItems(inboxRes.items ?? []);

      if (activeSpace) {
        const spaceDetail = await apiFetch<SpaceDetailResponse>(
          `/v1/spaces/${encodeURIComponent(activeSpace.handle)}`
        );
        const hubsWithThreads = await Promise.all(
          spaceDetail.hubs.map(async (hub) => {
            try {
              const g = await apiFetch<HubGraphResponse>(
                `/v1/hubs/${encodeURIComponent(hub.id)}/graph`
              );
              return {
                hub,
                threads: g.threads.map((t) => ({
                  id: t.thread.id,
                  title: t.thread.title,
                })),
              };
            } catch {
              return { hub, threads: [] };
            }
          })
        );
        setHubOptions(hubsWithThreads);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Inbox.");
    } finally {
      setLoading(false);
    }
  }, [user, selectedSpaceId, activeSpace]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const handleSelectTargetThread = async (entryId: string, threadId: string) => {
    setTargetThreadByEntry((prev) => ({ ...prev, [entryId]: threadId }));
    setTargetSectionByEntry((prev) => ({ ...prev, [entryId]: "" }));
    if (!threadId || sectionsByThread[threadId]) return;
    try {
      const detail = await apiFetch<ThreadDetailResponse>(
        `/v1/threads/${encodeURIComponent(threadId)}`
      );
      setSectionsByThread((prev) => ({
        ...prev,
        [threadId]: detail.sections.map((s) => ({ id: s.id, title: s.title })),
      }));
    } catch {
      // optional sections
    }
  };

  const handleFileEntry = async (entryId: string) => {
    const threadId = targetThreadByEntry[entryId];
    if (!threadId) return;
    setFilingEntryId(entryId);
    setStatusBanner(null);
    try {
      const sectionId = targetSectionByEntry[entryId] || null;
      await apiFetch(`/v1/inbox/${encodeURIComponent(entryId)}/file`, {
        method: "POST",
        body: JSON.stringify({
          thread_id: threadId,
          section_id: sectionId,
        }),
      });
      setItems((prev) => prev.filter((item) => item.entry.id !== entryId));
      setStatusBanner("Entry filed into thread.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to file entry.");
    } finally {
      setFilingEntryId(null);
    }
  };

  if (authLoading) {
    return (
      <div style={{ padding: "48px 24px" }}>
        <LoadingState label="Checking session…" />
      </div>
    );
  }

  if (!user) {
    return (
      <div style={{ padding: "48px 24px", maxWidth: "680px", margin: "0 auto" }}>
        <EmptyState
          title="Sign in to capture & manage your Inbox"
          description="Use the dev account switcher (e.g. Maya Chen) or request a magic link to capture primary sources and file them into threads."
          action={
            <Button variant="primary" onClick={openAuthModal}>
              Sign in
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <main
      data-testid="inbox-page"
      style={{
        maxWidth: "1020px",
        margin: "0 auto",
        padding: "28px 24px 72px 24px",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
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
          <div
            style={{
              fontSize: "11.5px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "var(--ink-muted)",
            }}
          >
            Authoring Workspace
          </div>
          <h1
            style={{
              margin: "2px 0 0 0",
              fontSize: "34px",
              fontWeight: 800,
              letterSpacing: "-0.02em",
            }}
          >
            Capture &amp; Inbox
          </h1>
        </div>

        {spaces.length > 1 && (
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "13px",
              fontWeight: 600,
              color: "var(--ink-muted)",
            }}
          >
            Space:
            <select
              value={selectedSpaceId}
              onChange={(e) => setSelectedSpaceId(e.target.value)}
              style={{
                padding: "7px 10px",
                borderRadius: "8px",
                border: "1px solid var(--line)",
                background: "var(--surface-1)",
                color: "var(--ink)",
              }}
            >
              {spaces.map((s) => (
                <option key={s.space.id} value={s.space.id}>
                  {s.space.name} ({s.role})
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {selectedSpaceId && (
        <CaptureBar
          spaceId={selectedSpaceId}
          onCaptured={() => void loadInbox()}
        />
      )}

      {statusBanner && (
        <div
          role="status"
          style={{
            padding: "10px 14px",
            borderRadius: "10px",
            background: "var(--diff-added-bg)",
            color: "var(--diff-added-fg)",
            fontSize: "13.5px",
            fontWeight: 600,
          }}
        >
          {statusBanner}
        </div>
      )}

      {/* Unfiled Inbox Draft Entries */}
      <section aria-label="Unfiled inbox entries">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "12px",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 700 }}>
            Unfiled Drafts ({items.length})
          </h2>
          <Button variant="ghost" size="sm" onClick={() => void loadInbox()}>
            Refresh
          </Button>
        </div>

        {loading ? (
          <LoadingState label="Loading inbox drafts…" />
        ) : error ? (
          <ErrorState
            title="Could not load Inbox"
            description={error}
            onRetry={() => void loadInbox()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="Inbox is clear"
            description="Every captured source has been filed into a thread. Use the capture bar above to save a URL, file, book photo, or primary quote."
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {items.map(({ entry, current_version }) => {
              const selectedThreadId = targetThreadByEntry[entry.id] ?? "";
              const threadSections = selectedThreadId
                ? sectionsByThread[selectedThreadId] ?? []
                : [];
              return (
                <Card
                  key={entry.id}
                  padding="md"
                  data-testid={`inbox-item-${entry.id}`}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        flexWrap: "wrap",
                      }}
                    >
                      <EntryKindIcon kind={entry.kind} showLabel />
                      <strong style={{ fontSize: "16px" }}>{entry.title}</strong>
                      <Badge variant="neutral">{entry.content_rights}</Badge>
                    </div>
                    <Link href={`/author/entries/${entry.id}`}>
                      <Button variant="secondary" size="sm">
                        Open in Entry Editor
                      </Button>
                    </Link>
                  </div>

                  <div style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                    {entry.source_name}
                    {entry.source_date ? ` · ${entry.source_date}` : ""}
                    {entry.source_url ? ` · ${entry.source_url}` : ""}
                  </div>

                  {current_version?.body && (
                    <VoiceBlock voice="source" quoteScale="preview">
                      {current_version.body.slice(0, 340)}
                      {current_version.body.length > 340 ? "…" : ""}
                    </VoiceBlock>
                  )}

                  {/* One-tap File into Thread picker */}
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "8px",
                      paddingTop: "10px",
                      borderTop: "1px solid var(--line)",
                    }}
                  >
                    <select
                      aria-label={`Select target thread for ${entry.title}`}
                      value={selectedThreadId}
                      onChange={(e) =>
                        void handleSelectTargetThread(entry.id, e.target.value)
                      }
                      style={{
                        flex: "1 1 240px",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        border: "1px solid var(--line)",
                        background: "var(--surface-0)",
                        color: "var(--ink)",
                        fontSize: "13px",
                      }}
                    >
                      <option value="">Choose hub / thread to file into…</option>
                      {hubOptions.map((ho) => (
                        <optgroup key={ho.hub.id} label={ho.hub.title}>
                          {ho.threads.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.title}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>

                    {threadSections.length > 0 && (
                      <select
                        aria-label="Optional thread section"
                        value={targetSectionByEntry[entry.id] ?? ""}
                        onChange={(e) =>
                          setTargetSectionByEntry((prev) => ({
                            ...prev,
                            [entry.id]: e.target.value,
                          }))
                        }
                        style={{
                          padding: "8px 10px",
                          borderRadius: "8px",
                          border: "1px solid var(--line)",
                          background: "var(--surface-0)",
                          color: "var(--ink)",
                          fontSize: "13px",
                        }}
                      >
                        <option value="">No section</option>
                        {threadSections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.title}
                          </option>
                        ))}
                      </select>
                    )}

                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!selectedThreadId || filingEntryId === entry.id}
                      onClick={() => void handleFileEntry(entry.id)}
                    >
                      {filingEntryId === entry.id ? "Filing…" : "File into thread"}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
