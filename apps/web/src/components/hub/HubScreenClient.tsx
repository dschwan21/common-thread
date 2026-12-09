"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  HubGraphCanvas,
  HubGraphSidePanel,
  HubIndexView,
  type ThreadPreviewMeta,
} from "@common-thread/graph";
import {
  Badge,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  GlassPanel,
  LoadingState,
  OfflineBanner,
  SearchBar,
  SegmentedControl,
  useTheme,
  type SearchBarMode,
} from "@common-thread/ui";
import type {
  HubGraphCrossLink,
  HubGraphNodeThread,
  HubGraphPortalNode,
  SubjectColorToken,
} from "@common-thread/schema";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useStudio } from "@/lib/studio";
import { HubSearchPanel } from "./HubSearchPanel";
import type {
  EnrichedHubGraphResponse,
  HubSearchApiResponse,
  LabeledSuggestedQuestion,
  SuggestedQuestionsApiResponse,
} from "./types";

type HubViewMode = "graph" | "index";

const HUB_TEMPLATES: Array<{
  id: string;
  title: string;
  description: string;
  subjects: Array<{ title: string; color_token: SubjectColorToken }>;
  starterThread: string;
}> = [
  {
    id: "accountability",
    title: "Accountability Beat",
    description:
      "Track public figures, policy shifts, votes, and lobbying disclosures over time.",
    subjects: [
      { title: "Key Figure", color_token: "subject-red" },
      { title: "Legislation", color_token: "subject-gold" },
      { title: "Public Filings", color_token: "subject-blue" },
    ],
    starterThread: "Core Policy Position Timeline",
  },
  {
    id: "worldview",
    title: "Externalized Worldview",
    description:
      "Map enduring ideas, primary texts, and recurring debates across disciplines.",
    subjects: [
      { title: "Foundations", color_token: "subject-violet" },
      { title: "Counterarguments", color_token: "subject-teal" },
      { title: "Case Studies", color_token: "subject-green" },
    ],
    starterThread: "Core Thesis & Primary Sources",
  },
  {
    id: "roadmap",
    title: "Expert Roadmap",
    description:
      "Sequence primary sources into phased reading paths for newcomers and researchers.",
    subjects: [
      { title: "Phase 1: Foundations", color_token: "subject-blue" },
      { title: "Phase 2: Evidence", color_token: "subject-green" },
      { title: "Phase 3: Tradeoffs", color_token: "subject-gold" },
    ],
    starterThread: "Primary-Source Reading Roadmap",
  },
];

function formatDateSpan(
  span: { earliest: string | null; latest: string | null } | undefined
): string | undefined {
  if (!span || (!span.earliest && !span.latest)) return undefined;
  if (span.earliest && span.latest && span.earliest !== span.latest) {
    return `${span.earliest.slice(0, 7)} – ${span.latest.slice(0, 7)}`;
  }
  return (span.earliest ?? span.latest)?.slice(0, 7);
}

export interface HubScreenClientProps {
  hubId: string;
  stressParam?: string;
}

export function HubScreenClient({ hubId, stressParam }: HubScreenClientProps) {
  const router = useRouter();
  const { spaces } = useAuth();
  const { openStudio } = useStudio();
  const { effectiveTheme, setSurface } = useTheme();

  const [graph, setGraph] = useState<EnrichedHubGraphResponse | null>(null);
  const [suggestedQuestions, setSuggestedQuestions] = useState<
    LabeledSuggestedQuestion[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  // Desktop (>= 600px) defaults to Graph; small screens (< 600px) default to Index
  const [viewMode, setViewMode] = useState<HubViewMode>("graph");
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [foldedMap, setFoldedMap] = useState<Record<string, boolean>>({});

  // Hub Search state (D1 Topic scan, D2 Question mode, D3 No match)
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchBarMode>("auto");
  const [includeNotes, setIncludeNotes] = useState(true);
  const [scopedToHub, setScopedToHub] = useState(true);
  const [searchResult, setSearchResult] = useState<HubSearchApiResponse | null>(
    null
  );
  const [searching, setSearching] = useState(false);

  // Empty hub template creation state
  const [applyingTemplate, setApplyingTemplate] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setOffline(!window.navigator.onLine);
    if (window.innerWidth < 600) {
      setViewMode("index");
    }
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Activate immersive graph surface when viewing Graph mode
  useEffect(() => {
    setSurface(viewMode === "graph" ? "graph" : "reading");
    return () => setSurface("reading");
  }, [viewMode, setSurface]);

  const loadHub = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = stressParam ? `?stress=${encodeURIComponent(stressParam)}` : "";
      const data = await apiFetch<EnrichedHubGraphResponse>(
        `/v1/hubs/${encodeURIComponent(hubId)}/graph${qs}`
      );
      setGraph(data);

      // Hydrate fold state: server fold_state merged with localStorage fallback (A3)
      let mergedFold: Record<string, boolean> = { ...(data.fold_state ?? {}) };
      if (typeof window !== "undefined") {
        try {
          const raw = window.localStorage.getItem(`common-thread.fold.${hubId}`);
          if (raw) {
            const parsed = JSON.parse(raw) as Record<string, boolean>;
            mergedFold = { ...parsed, ...mergedFold };
          }
        } catch {
          // ignore storage errors
        }
      }
      setFoldedMap(mergedFold);

      if (!stressParam) {
        apiFetch<SuggestedQuestionsApiResponse>(
          `/v1/hubs/${encodeURIComponent(hubId)}/suggested-questions`
        )
          .then((res) => setSuggestedQuestions(res.questions ?? []))
          .catch(() => {
            setSuggestedQuestions(
              (data.hub.suggested_questions ?? []).map((q) => ({
                ...q,
                label: "suggested",
              }))
            );
          });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load hub graph."
      );
    } finally {
      setLoading(false);
    }
  }, [hubId, stressParam]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const isMember = useMemo(() => {
    if (!graph) return false;
    return spaces.some((s) => s.space.id === graph.space.id);
  }, [graph, spaces]);

  const foldedSubjectIds = useMemo(
    () =>
      Object.entries(foldedMap)
        .filter(([, folded]) => folded)
        .map(([id]) => id),
    [foldedMap]
  );

  // Persist fold state per user per hub via API + localStorage fallback (A3)
  const handleToggleSubjectFold = useCallback(
    (subjectId: string) => {
      setFoldedMap((prev) => {
        const next = { ...prev, [subjectId]: !prev[subjectId] };
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              `common-thread.fold.${hubId}`,
              JSON.stringify(next)
            );
          } catch {
            // ignore storage errors
          }
        }
        if (!stressParam) {
          void apiFetch(`/v1/hubs/${encodeURIComponent(hubId)}/fold-state`, {
            method: "PUT",
            body: JSON.stringify({ folded: next }),
          }).catch(() => {
            // Keep local optimistic state if offline or stress mode
          });
        }
        return next;
      });
    },
    [hubId, stressParam]
  );

  const runSearch = useCallback(
    async (rawQuery: string, overrideMode?: SearchBarMode) => {
      const q = rawQuery.trim();
      if (!q) {
        setSearchResult(null);
        return;
      }
      setSearching(true);
      try {
        const effectiveMode = overrideMode ?? searchMode;
        const apiMode = effectiveMode === "topic" ? "lexical" : effectiveMode;
        const params = new URLSearchParams({
          q,
          mode: apiMode,
          includeNotes: includeNotes ? "true" : "false",
        });
        if (scopedToHub && graph) {
          params.set("scope", `hub:${graph.hub.id}`);
        }
        const res = await apiFetch<HubSearchApiResponse>(
          `/v1/search?${params.toString()}`
        );
        setSearchResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed.");
      } finally {
        setSearching(false);
      }
    },
    [graph, includeNotes, scopedToHub, searchMode]
  );

  const searchMatchesByThread = useMemo<Record<string, number> | undefined>(() => {
    if (!searchResult || !searchResult.matched) return undefined;
    if (searchResult.topicScan?.matchCountByThreadId) {
      return searchResult.topicScan.matchCountByThreadId;
    }
    if (searchResult.questionResults?.groupedByThread) {
      const map: Record<string, number> = {};
      for (const g of searchResult.questionResults.groupedByThread) {
        map[g.threadId] = g.hits.length;
      }
      return map;
    }
    return undefined;
  }, [searchResult]);

  const threadMeta = useMemo<Record<string, ThreadPreviewMeta>>(() => {
    if (!graph) return {};
    const out: Record<string, ThreadPreviewMeta> = {};
    for (const item of graph.threads) {
      out[item.thread.id] = {
        dateSpan: formatDateSpan(item.date_span),
        latestUpdate: item.thread.updated_at,
        newCount: item.new_count ?? 0,
        isNew: (item.new_count ?? 0) > 0,
        latestQuote: item.latest_quote ?? undefined,
      };
    }
    return out;
  }, [graph]);

  const handleOpenThread = useCallback(
    (node: HubGraphNodeThread) => {
      router.push(`/threads/${node.thread.id}`);
    },
    [router]
  );

  const handleOpenChildHub = useCallback(
    (portal: HubGraphPortalNode) => {
      router.push(`/hubs/${portal.hub.id}`);
    },
    [router]
  );

  const handleSelectCompareLink = useCallback(
    (crossLink: HubGraphCrossLink) => {
      const a = `${crossLink.link.from_ref_type}:${crossLink.link.from_ref_id}`;
      const b = `${crossLink.link.to_ref_type}:${crossLink.link.to_ref_id}`;
      router.push(
        `/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`
      );
    },
    [router]
  );

  const handleAskThread = useCallback(
    (node: HubGraphNodeThread) => {
      openStudio({
        tab: "ask",
        hubId: graph?.hub.id,
        threadId: node.thread.id,
      });
    },
    [graph?.hub.id, openStudio]
  );

  const handleApplyTemplate = useCallback(
    async (templateId: string) => {
      if (!graph) return;
      const tpl = HUB_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      setApplyingTemplate(templateId);
      try {
        const createdSubjectIds: string[] = [];
        for (let i = 0; i < tpl.subjects.length; i++) {
          const s = tpl.subjects[i]!;
          const created = await apiFetch<{ id: string }>(
            `/v1/hubs/${encodeURIComponent(graph.hub.id)}/subjects`,
            {
              method: "POST",
              body: JSON.stringify({
                title: s.title,
                color_token: s.color_token,
                order: i,
              }),
            }
          );
          createdSubjectIds.push(created.id);
        }
        await apiFetch(`/v1/hubs/${encodeURIComponent(graph.hub.id)}/threads`, {
          method: "POST",
          body: JSON.stringify({
            title: tpl.starterThread,
            summary: tpl.description,
            subject_ids: createdSubjectIds.slice(0, 1),
            primary_subject_id: createdSubjectIds[0],
            visibility: "draft",
          }),
        });
        await loadHub();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to apply hub template."
        );
      } finally {
        setApplyingTemplate(null);
      }
    },
    [graph, loadHub]
  );

  if (loading) {
    return (
      <div style={{ padding: "48px 24px" }}>
        <LoadingState label="Loading hub graph…" />
      </div>
    );
  }

  if (error || !graph) {
    return (
      <div style={{ padding: "48px 24px", maxWidth: "680px", margin: "0 auto" }}>
        <ErrorState
          title="Could not load hub"
          description={error ?? "This hub may be private or no longer exists."}
          onRetry={() => void loadHub()}
        />
      </div>
    );
  }

  const isEmptyHub =
    graph.subjects.length === 0 &&
    graph.threads.length === 0 &&
    graph.child_hubs.length === 0;

  const breadcrumbItems = [
    {
      id: `space-${graph.space.id}`,
      label: graph.space.name,
      href: `/spaces/${graph.space.handle}`,
    },
    ...graph.breadcrumbs.map((b, idx) => ({
      id: `hub-${b.id}`,
      label: b.title,
      href: idx < graph.breadcrumbs.length - 1 ? `/hubs/${b.id}` : undefined,
    })),
  ];

  const graphTheme = effectiveTheme === "dark" ? "dark" : "light";

  return (
    <div
      data-testid="hub-screen"
      data-surface={viewMode === "graph" ? "graph" : "reading"}
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: "calc(100vh - 60px)",
        background:
          viewMode === "graph"
            ? graphTheme === "dark"
              ? "radial-gradient(circle at 50% 45%, #18253D 0%, #070A11 100%)"
              : "#F4F5F7"
            : "var(--surface-0)",
        color: "var(--ink)",
      }}
    >
      {offline && <OfflineBanner />}

      {/* Top Hub Header + View Switcher + SearchBar */}
      <header
        style={{
          padding: "16px 24px 12px 24px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "16px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <Breadcrumb items={breadcrumbItems} />

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <SegmentedControl<HubViewMode>
                ariaLabel="Hub view mode"
                value={viewMode}
                onChange={setViewMode}
                size="sm"
                options={[
                  { value: "graph", label: "Graph" },
                  { value: "index", label: "Index" },
                ]}
              />
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--ink-muted)",
                }}
              >
                {graph.subjects.length} subjects · {graph.threads.length} threads
                {graph.child_hubs.length > 0
                  ? ` · ${graph.child_hubs.length} child ${graph.child_hubs.length === 1 ? "hub" : "hubs"}`
                  : ""}
              </span>
              {stressParam && (
                <Badge variant="match">Stress benchmark ({stressParam})</Badge>
              )}
            </div>

            <h1
              style={{
                margin: "2px 0 0 0",
                fontSize: "clamp(26px, 4vw, 42px)",
                fontWeight: 800,
                letterSpacing: "-0.025em",
                lineHeight: 1.08,
              }}
            >
              {graph.hub.title}
            </h1>
            {graph.hub.summary && (
              <p
                style={{
                  margin: 0,
                  maxWidth: "740px",
                  fontSize: "14.5px",
                  color: "var(--ink-muted)",
                }}
              >
                {graph.hub.summary}
              </p>
            )}
          </div>

          {/* Right Header Actions */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openStudio({ tab: "ask", hubId: graph.hub.id })}
            >
              Ask hub
            </Button>
            {isMember && !stressParam && (
              <Link href={`/author/hubs/${graph.hub.id}`}>
                <Button variant="primary" size="sm">
                  Edit hub
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Search Bar (Topic scan / Question mode / Auto) */}
        <SearchBar
          query={searchQuery}
          onQueryChange={(val) => {
            setSearchQuery(val);
            if (!val.trim()) setSearchResult(null);
          }}
          mode={searchMode}
          onModeChange={(nextMode) => {
            setSearchMode(nextMode);
            if (searchQuery.trim()) void runSearch(searchQuery, nextMode);
          }}
          scopeLabel={scopedToHub ? `in ${graph.hub.title}` : undefined}
          onClearScope={scopedToHub ? () => setScopedToHub(false) : undefined}
          includeAuthorNotes={includeNotes}
          onIncludeAuthorNotesChange={setIncludeNotes}
          onSubmit={(q) => void runSearch(q)}
          placeholder={`Search or ask ${graph.hub.title}…`}
        />

        {/* Suggested Questions (3 clickable chips on hub open) */}
        {suggestedQuestions.length > 0 && !searchResult && (
          <div
            data-testid="hub-suggested-questions"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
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
              Suggested
            </span>
            {suggestedQuestions.slice(0, 3).map((sq) => (
              <button
                key={sq.id}
                type="button"
                onClick={() => {
                  setSearchQuery(sq.question);
                  setSearchMode("question");
                  void runSearch(sq.question, "question");
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "5px 10px",
                  borderRadius: "999px",
                  border: "1px solid var(--line)",
                  background: "var(--surface-1)",
                  color: "var(--ink)",
                  fontSize: "12.5px",
                  cursor: "pointer",
                }}
              >
                <Badge variant="neutral">suggested</Badge>
                <span>{sq.question}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Hub Workspace */}
      {isEmptyHub ? (
        <div
          data-testid="hub-empty-state"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "40px 24px",
            gap: "24px",
          }}
        >
          {/* Single center node visual */}
          <div
            style={{
              width: "110px",
              height: "110px",
              borderRadius: "999px",
              border: "2px solid var(--ink)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: "12px",
              fontWeight: 700,
              fontSize: "13px",
              boxShadow: "0 0 40px rgba(106, 168, 255, 0.28)",
            }}
          >
            {graph.hub.title}
          </div>

          <EmptyState
            title="Add your first subject"
            description="Start from a blank subject or pick a research template below to populate your first subjects and thread."
            action={
              isMember ? (
                <Link href={`/author/hubs/${graph.hub.id}`}>
                  <Button variant="primary">Open hub editor</Button>
                </Link>
              ) : undefined
            }
          />

          {isMember && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "14px",
                width: "100%",
                maxWidth: "820px",
              }}
            >
              {HUB_TEMPLATES.map((tpl) => (
                <GlassPanel key={tpl.id} padding="md">
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <strong style={{ fontSize: "15px" }}>{tpl.title}</strong>
                    <p
                      style={{
                        margin: 0,
                        fontSize: "13px",
                        color: "var(--ink-muted)",
                      }}
                    >
                      {tpl.description}
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                      {tpl.subjects.map((s) => (
                        <Badge
                          key={s.title}
                          variant="subject"
                          subjectToken={s.color_token}
                        >
                          {s.title}
                        </Badge>
                      ))}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={applyingTemplate !== null}
                      onClick={() => void handleApplyTemplate(tpl.id)}
                    >
                      {applyingTemplate === tpl.id
                        ? "Creating…"
                        : `Use ${tpl.title}`}
                    </Button>
                  </div>
                </GlassPanel>
              ))}
            </div>
          )}
        </div>
      ) : viewMode === "graph" ? (
        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) minmax(300px, 370px)",
            minHeight: "560px",
            position: "relative",
          }}
        >
          {/* Radial Graph Canvas */}
          <div style={{ position: "relative", minHeight: "560px" }}>
            <HubGraphCanvas
              graph={graph}
              selectedThreadId={selectedThreadId}
              foldedSubjectIds={foldedSubjectIds}
              searchMatches={searchMatchesByThread}
              theme={graphTheme}
              onSelectThread={(t) => setSelectedThreadId(t?.thread.id ?? null)}
              onOpenThread={handleOpenThread}
              onToggleSubjectFold={handleToggleSubjectFold}
              onOpenChildHub={handleOpenChildHub}
              onSelectCompareLink={handleSelectCompareLink}
            />
            {searching && (
              <div
                style={{
                  position: "absolute",
                  top: "14px",
                  left: "14px",
                  padding: "6px 12px",
                  borderRadius: "8px",
                  background: "var(--surface-1)",
                  border: "1px solid var(--line)",
                  fontSize: "12.5px",
                }}
              >
                Searching record…
              </div>
            )}
          </div>

          {/* Right Side Column: Search Results (when active) + Thread Preview & Subject Key */}
          <div
            style={{
              padding: "16px",
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              overflowY: "auto",
              borderLeft: "1px solid var(--line)",
            }}
          >
            {searchResult && (
              <HubSearchPanel
                result={searchResult}
                suggestedQuestions={suggestedQuestions}
                onClearSearch={() => {
                  setSearchQuery("");
                  setSearchResult(null);
                }}
                onSelectThreadId={(tid) => setSelectedThreadId(tid)}
                onRunSuggestedQuestion={(q) => {
                  setSearchQuery(q);
                  setSearchMode("question");
                  void runSearch(q, "question");
                }}
              />
            )}

            <HubGraphSidePanel
              graph={graph}
              selectedThreadId={selectedThreadId}
              foldedSubjectIds={foldedSubjectIds}
              searchMatches={searchMatchesByThread}
              threadMeta={threadMeta}
              theme={graphTheme}
              onSelectThread={(t) => setSelectedThreadId(t?.thread.id ?? null)}
              onOpenThread={handleOpenThread}
              onAskThread={handleAskThread}
              onToggleSubjectFold={handleToggleSubjectFold}
              onOpenChildHub={handleOpenChildHub}
            />
          </div>
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            maxWidth: "1120px",
            width: "100%",
            margin: "0 auto",
            padding: "16px 0",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          {searchResult && (
            <div style={{ padding: "0 24px" }}>
              <HubSearchPanel
                result={searchResult}
                suggestedQuestions={suggestedQuestions}
                onClearSearch={() => {
                  setSearchQuery("");
                  setSearchResult(null);
                }}
                onSelectThreadId={(tid) => setSelectedThreadId(tid)}
                onRunSuggestedQuestion={(q) => {
                  setSearchQuery(q);
                  setSearchMode("question");
                  void runSearch(q, "question");
                }}
              />
            </div>
          )}

          <HubIndexView
            graph={graph}
            selectedThreadId={selectedThreadId}
            foldedSubjectIds={foldedSubjectIds}
            searchMatches={searchMatchesByThread}
            threadMeta={threadMeta}
            theme={effectiveTheme === "dark" ? "dark" : "light"}
            onSelectThread={(t) => setSelectedThreadId(t.thread.id)}
            onOpenThread={handleOpenThread}
            onToggleSubjectFold={handleToggleSubjectFold}
            onOpenChildHub={handleOpenChildHub}
            onAskThread={handleAskThread}
          />
        </div>
      )}
    </div>
  );
}
