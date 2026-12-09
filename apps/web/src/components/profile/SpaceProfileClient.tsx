"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  SegmentedControl,
} from "@common-thread/ui";
import { apiFetch, type SpaceDetailResponse } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type ProfileTab = "hubs" | "members" | "responses";

const TAB_OPTIONS = [
  { value: "hubs" as ProfileTab, label: "Research Hubs" },
  { value: "members" as ProfileTab, label: "Contributors" },
  { value: "responses" as ProfileTab, label: "Activity" },
] as const;

function MiniHubGraphPreview({ seed }: { seed: string }) {
  const hash = seed.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const colors = [
    "var(--subject-red)",
    "var(--subject-gold)",
    "var(--subject-blue)",
    "var(--subject-green)",
  ];
  return (
    <svg
      width="100%"
      height="112"
      viewBox="0 0 240 112"
      aria-hidden="true"
      style={{
        borderRadius: "var(--radius-sm)",
        background:
          "radial-gradient(circle at 50% 45%, #18253D 0%, #070A11 100%)",
      }}
    >
      <circle
        cx="120"
        cy="56"
        r="34"
        fill="none"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="1"
      />
      {colors.map((c, idx) => {
        const angle = ((idx * 90 + (hash % 45)) * Math.PI) / 180;
        const sx = 120 + Math.cos(angle) * 34;
        const sy = 56 + Math.sin(angle) * 34;
        const tx = 120 + Math.cos(angle + 0.25) * 62;
        const ty = 56 + Math.sin(angle + 0.25) * 44;
        return (
          <g key={idx}>
            <line
              x1="120"
              y1="56"
              x2={sx}
              y2={sy}
              stroke={c}
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            <line
              x1={sx}
              y1={sy}
              x2={tx}
              y2={ty}
              stroke={c}
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            <circle cx={sx} cy={sy} r="6" fill={c} fillOpacity="0.85" />
            <circle cx={tx} cy={ty} r="3.5" fill="#EAF0FA" fillOpacity="0.75" />
          </g>
        );
      })}
      <circle cx="120" cy="56" r="8" fill="#EAF0FA" />
    </svg>
  );
}

export function SpaceProfileClient({ handle }: { handle: string }) {
  const { user, openAuthModal } = useAuth();
  const [detail, setDetail] = useState<SpaceDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>("hubs");
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const loadSpace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<SpaceDetailResponse>(`/v1/spaces/${handle}`);
      setDetail(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load this space.",
      );
    } finally {
      setLoading(false);
    }
  }, [handle]);

  useEffect(() => {
    void loadSpace();
  }, [loadSpace]);

  const toggleFollow = async () => {
    if (!detail) return;
    if (!user) {
      openAuthModal();
      return;
    }
    setFollowBusy(true);
    try {
      await apiFetch("/v1/follows", {
        method: following ? "DELETE" : "PUT",
        body: JSON.stringify({
          target_type: "space",
          target_id: detail.space.id,
        }),
      });
      setFollowing((v) => !v);
    } catch {
      // Ignore transient errors
    } finally {
      setFollowBusy(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "32px 24px" }}>
        <LoadingState label="Loading space profile" lines={5} />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "48px 24px" }}>
        <ErrorState
          title="Space not found"
          description={error ?? "Could not find this research space."}
          onRetry={() => void loadSpace()}
        />
      </div>
    );
  }

  const owner = detail.members.find((m) => m.member.role === "owner")?.user;

  return (
    <div
      style={{
        maxWidth: 1100,
        margin: "0 auto",
        padding: "32px 24px 72px",
        display: "grid",
        gap: 28,
      }}
    >
      {/* Profile Header */}
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 16,
          paddingBottom: 20,
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Badge variant="neutral">@{detail.space.handle}</Badge>
            <Badge variant="neutral">{detail.space.kind}</Badge>
          </div>
          <h1 className="ct-hub-title" style={{ margin: 0 }}>
            {detail.space.name}
          </h1>
          {owner?.bio && (
            <p
              style={{
                margin: 0,
                maxWidth: 640,
                fontSize: "16px",
                color: "var(--ink-muted)",
              }}
            >
              {owner.bio}
            </p>
          )}
        </div>

        <Button
          variant={following ? "secondary" : "primary"}
          size="md"
          loading={followBusy}
          aria-pressed={following}
          onClick={() => void toggleFollow()}
        >
          {following ? "Following" : "Follow space"}
        </Button>
      </header>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <SegmentedControl
          ariaLabel="Space sections"
          value={tab}
          onChange={setTab}
          options={TAB_OPTIONS}
        />
        <span className="ct-meta-line">
          {detail.hubs.length} {detail.hubs.length === 1 ? "hub" : "hubs"} ·{" "}
          {detail.members.length}{" "}
          {detail.members.length === 1 ? "member" : "members"}
        </span>
      </div>

      {tab === "hubs" && (
        detail.hubs.length === 0 ? (
          <EmptyState
            title="No public hubs yet"
            description="Research hubs published by this space will appear here."
          />
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: 18,
            }}
          >
            {detail.hubs.map((hub) => (
              <Card
                key={hub.id}
                padding="md"
                style={{ display: "grid", gap: 12 }}
              >
                <MiniHubGraphPreview seed={hub.id} />
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {hub.parent_hub_id && (
                    <Badge variant="neutral">Sub-hub</Badge>
                  )}
                  {hub.visibility === "draft" && (
                    <Badge variant="draft">Draft</Badge>
                  )}
                </div>
                <h2 className="ct-card-title" style={{ margin: 0, fontSize: "18px" }}>
                  <Link
                    href={`/hubs/${hub.id}`}
                    className="ct-focusable"
                    style={{ textDecoration: "none" }}
                  >
                    {hub.title}
                  </Link>
                </h2>
                {hub.summary && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: "14px",
                      color: "var(--ink-muted)",
                    }}
                  >
                    {hub.summary}
                  </p>
                )}
                <div>
                  <Link
                    href={`/hubs/${hub.id}`}
                    className="ct-btn ct-btn--primary ct-btn--sm ct-focusable"
                  >
                    Open Hub Graph →
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === "members" && (
        <div style={{ display: "grid", gap: 12 }}>
          {detail.members.map(({ member, user: u }) => (
            <Card
              key={u.id}
              padding="md"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: "15.5px" }}>
                  {u.display_name}{" "}
                  <span style={{ color: "var(--ink-muted)", fontWeight: 500 }}>
                    @{u.handle}
                  </span>
                </div>
                {u.bio && (
                  <div style={{ fontSize: "13.5px", color: "var(--ink-muted)" }}>
                    {u.bio}
                  </div>
                )}
              </div>
              <Badge variant="neutral">{member.role}</Badge>
            </Card>
          ))}
        </div>
      )}

      {tab === "responses" && (
        <Card padding="md" style={{ display: "grid", gap: 10 }}>
          <div className="ct-section-label">Recent hubs &amp; public records</div>
          <p style={{ margin: 0, fontSize: "14px", color: "var(--ink-muted)" }}>
            Follow <strong>{detail.space.name}</strong> to receive notifications
            when new primary-source entries, threads, or guaranteed right-of-reply
            flags are published.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {detail.hubs.map((hub) => (
              <Link
                key={hub.id}
                href={`/hubs/${hub.id}`}
                className="ct-btn ct-btn--secondary ct-btn--sm ct-focusable"
              >
                {hub.title} →
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
