"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SEED_IDS } from "@common-thread/fixtures";
import {
  Badge,
  Button,
  Card,
  EntryKindIcon,
  ErrorState,
  LoadingState,
  MESSAGES,
  RailStop,
  VoiceBlock,
} from "@common-thread/ui";
import { apiFetch, type CompareResponse } from "@/lib/api";
import { useAudioPlayer } from "@/lib/audio";

export function CompareViewClient() {
  const searchParams = useSearchParams();
  const refA =
    searchParams.get("a") ?? `passage:${SEED_IDS.passages.calloway2021Quote}`;
  const refB =
    searchParams.get("b") ?? `passage:${SEED_IDS.passages.calloway2024Quote}`;

  const { playTarget } = useAudioPlayer();

  const [data, setData] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(true);
  const [copied, setCopied] = useState(false);

  const loadCompare = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ a: refA, b: refB });
      const res = await apiFetch<CompareResponse>(
        `/v1/compare?${params.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load comparison. Both records must be visible to you.",
      );
    } finally {
      setLoading(false);
    }
  }, [refA, refB]);

  useEffect(() => {
    void loadCompare();
  }, [loadCompare]);

  const handleCopyLink = () => {
    if (typeof window === "undefined") return;
    void navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 24px" }}>
        <LoadingState label="Computing word-level comparison" lines={5} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "48px 24px" }}>
        <ErrorState
          title="Comparison unavailable"
          description={error ?? "Could not compare these records."}
          onRetry={() => void loadCompare()}
        />
      </div>
    );
  }

  const olderContextUrl = data.older.thread_id
    ? `/threads/${data.older.thread_id}?entry=${data.older.entry.id}${
        data.older.passage ? `&passage=${data.older.passage.id}` : ""
      }`
    : null;
  const newerContextUrl = data.newer.thread_id
    ? `/threads/${data.newer.thread_id}?entry=${data.newer.entry.id}${
        data.newer.passage ? `&passage=${data.newer.passage.id}` : ""
      }`
    : null;

  return (
    <div
      style={{
        maxWidth: 1220,
        margin: "0 auto",
        padding: "28px 24px 72px",
        display: "grid",
        gap: 24,
      }}
    >
      {/* Header + Controls */}
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ display: "grid", gap: 6 }}>
          <div className="ct-section-label">{MESSAGES.compare.title}</div>
          <h1 className="ct-thread-title" style={{ margin: 0, fontSize: "34px" }}>
            {data.older.entry.title} ↔ {data.newer.entry.title}
          </h1>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Button
            variant={showDiff ? "primary" : "secondary"}
            size="sm"
            aria-pressed={showDiff}
            onClick={() => setShowDiff((v) => !v)}
          >
            {showDiff ? "Word diff: On" : "Word diff: Off"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void playTarget({
                target_type: data.older.thread_id ? "thread" : "entry",
                target_id: data.older.thread_id ?? data.older.entry.id,
                title: `Comparison (${data.elapsed_label})`,
              })
            }
          >
            Listen to comparison
          </Button>
          <Button variant="subtle" size="sm" onClick={handleCopyLink}>
            {copied ? "Link copied" : "Copy shareable link"}
          </Button>
        </div>
      </header>

      {/* Elapsed Mini-Line Rail across top */}
      <Card padding="md" data-testid="compare-elapsed-rail">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "auto 1fr auto",
            alignItems: "center",
            gap: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <RailStop kind="source" label={MESSAGES.compare.olderLabel} />
            <div>
              <div className="ct-meta-line">{MESSAGES.compare.olderLabel}</div>
              <div style={{ fontWeight: 700, fontSize: "15px" }}>
                {data.older.date ?? "Undated"}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Badge variant="ink" data-testid="compare-elapsed-label">
              {data.elapsed_label}
            </Badge>
            <div
              aria-hidden="true"
              style={{
                width: "100%",
                borderTop: "2px dashed var(--ink-muted)",
              }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ textAlign: "right" }}>
              <div className="ct-meta-line">{MESSAGES.compare.newerLabel}</div>
              <div style={{ fontWeight: 700, fontSize: "15px" }}>
                {data.newer.date ?? "Undated"}
              </div>
            </div>
            <RailStop kind="source" active label={MESSAGES.compare.newerLabel} />
          </div>
        </div>
      </Card>

      {/* Diff Legend & Stats */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          fontSize: "13px",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <span>
            <span className="ct-diff-removed">Removed / changed</span>{" "}
            <span style={{ color: "var(--ink-muted)" }}>
              ({data.diff.stats.removedWords} words)
            </span>
          </span>
          <span>
            <span className="ct-diff-added">Added later</span>{" "}
            <span style={{ color: "var(--ink-muted)" }}>
              ({data.diff.stats.addedWords} words)
            </span>
          </span>
          <span style={{ color: "var(--ink-muted)" }}>
            Unchanged: {data.diff.stats.unchangedWords} words
          </span>
        </div>
        <span className="ct-meta-line">
          {Math.round(data.diff.stats.changeRatio * 100)}% wording shift
        </span>
      </div>

      {/* Side-by-Side Equal Panels (Older Left, Newer Right; Stacks Older-First < 768px) */}
      <div className="ct-compare-grid">
        {/* OLDER PANEL */}
        <VoiceBlock
          voice="source"
          quoteScale="compare"
          label={`${MESSAGES.compare.olderLabel} · ${data.older.date ?? "Undated"}`}
          attribution={data.older.entry.source_name}
          versionLabel={`v${data.older.version.version_no}`}
          headerExtra={<EntryKindIcon kind={data.older.entry.kind} showLabel />}
          footer={
            <>
              <div style={{ fontSize: "13px", fontWeight: 700 }}>
                {data.older.entry.title}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {olderContextUrl && (
                  <Link
                    href={olderContextUrl}
                    className="ct-btn ct-btn--secondary ct-btn--sm ct-focusable"
                  >
                    Open in context
                  </Link>
                )}
                {data.older.entry.source_url && (
                  <a
                    href={data.older.entry.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="ct-btn ct-btn--ghost ct-btn--sm ct-focusable"
                  >
                    Original ↗
                  </a>
                )}
              </div>
            </>
          }
        >
          {showDiff
            ? data.diff.olderTokens.map((tok, idx) =>
                tok.type === "removed" ? (
                  <del key={idx} className="ct-diff-removed">
                    {tok.value}
                  </del>
                ) : (
                  <React.Fragment key={idx}>{tok.value}</React.Fragment>
                ),
              )
            : data.older.text}
        </VoiceBlock>

        {/* NEWER PANEL */}
        <VoiceBlock
          voice="source"
          quoteScale="compare"
          label={`${MESSAGES.compare.newerLabel} · ${data.newer.date ?? "Undated"}`}
          attribution={data.newer.entry.source_name}
          versionLabel={`v${data.newer.version.version_no}`}
          headerExtra={<EntryKindIcon kind={data.newer.entry.kind} showLabel />}
          footer={
            <>
              <div style={{ fontSize: "13px", fontWeight: 700 }}>
                {data.newer.entry.title}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {newerContextUrl && (
                  <Link
                    href={newerContextUrl}
                    className="ct-btn ct-btn--secondary ct-btn--sm ct-focusable"
                  >
                    Open in context
                  </Link>
                )}
                {data.newer.entry.source_url && (
                  <a
                    href={data.newer.entry.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="ct-btn ct-btn--ghost ct-btn--sm ct-focusable"
                  >
                    Original ↗
                  </a>
                )}
              </div>
            </>
          }
        >
          {showDiff
            ? data.diff.newerTokens.map((tok, idx) =>
                tok.type === "added" ? (
                  <ins
                    key={idx}
                    className="ct-diff-added"
                    style={{ textDecoration: "none" }}
                  >
                    {tok.value}
                  </ins>
                ) : (
                  <React.Fragment key={idx}>{tok.value}</React.Fragment>
                ),
              )
            : data.newer.text}
        </VoiceBlock>
      </div>
    </div>
  );
}
