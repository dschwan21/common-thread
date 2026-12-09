"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
  SegmentedControl,
  useTheme,
  type ThemeMode,
} from "@common-thread/ui";
import type {
  ExportJob,
  PronunciationOverride,
  SpaceKind,
  SpaceMember,
  SpacePlan,
  SpaceRole,
  User,
} from "@common-thread/schema";
import { apiFetch, apiUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type SettingsTab =
  | "profile"
  | "space"
  | "billing"
  | "audio"
  | "theme"
  | "export";

interface BillingUsageResponse {
  space_id: string;
  plan: SpacePlan;
  limits: {
    maxPublicHubs: number | null;
    maxPrivateDraftHubs: number | null;
    maxEntries: number | null;
    cachedAudioPlayback: "unlimited";
    dailyNewAudioGenerations: number | null;
  };
  usage: {
    public_hubs: number;
    private_draft_hubs: number;
    entries: number;
    daily_new_audio_generations: number;
  };
  guarantees: {
    responses_gated: false;
    reply_flags_gated: false;
    cached_audio_playback: "unlimited";
  };
}

interface MemberRow {
  member: SpaceMember;
  user: User;
}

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

function UsageMeter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const nearLimit = limit !== null && used >= limit;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: "13px",
          fontWeight: 600,
        }}
      >
        <span>{label}</span>
        <span style={{ color: nearLimit ? "var(--diff-removed-fg)" : "var(--ink-muted)" }}>
          {used} / {limit === null ? "Unlimited" : limit}
        </span>
      </div>
      {limit !== null && (
        <div
          style={{
            height: "7px",
            borderRadius: "999px",
            background: "var(--line)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: "100%",
              background: nearLimit
                ? "var(--subject-red)"
                : "var(--subject-blue)",
            }}
          />
        </div>
      )}
    </div>
  );
}

export function SettingsClient() {
  const { user, spaces, loading: authLoading, refresh, openAuthModal } = useAuth();
  const { mode, setMode, immersiveGraph, setImmersiveGraph } = useTheme();

  const [tab, setTab] = useState<SettingsTab>("billing");
  const [selectedSpaceId, setSelectedSpaceId] = useState("");
  const [offline, setOffline] = useState(false);

  // Space & Members
  const [spaceName, setSpaceName] = useState("");
  const [spaceKind, setSpaceKind] = useState<SpaceKind>("org");
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<SpaceRole>("editor");

  // Plan & Billing (K1)
  const [billing, setBilling] = useState<BillingUsageResponse | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);

  // Pronunciations
  const [pronunciations, setPronunciations] = useState<
    Array<{ term: string; phonetic: string }>
  >([]);
  const [newTerm, setNewTerm] = useState("");
  const [newPhonetic, setNewPhonetic] = useState("");

  // Export
  const [exporting, setExporting] = useState<"json" | "markdown" | null>(null);

  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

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

  const activeSpaceEntry = spaces.find((s) => s.space.id === selectedSpaceId);

  const loadSpaceData = useCallback(async () => {
    if (!user || !selectedSpaceId || !activeSpaceEntry) return;
    setLoading(true);
    setErrMsg(null);
    setSpaceName(activeSpaceEntry.space.name);
    setSpaceKind(activeSpaceEntry.space.kind);
    try {
      const [memRes, billRes, pronRes] = await Promise.all([
        apiFetch<{ items: MemberRow[] }>(
          `/v1/spaces/${encodeURIComponent(selectedSpaceId)}/members`
        ).catch(() => ({ items: [] })),
        apiFetch<BillingUsageResponse>(
          `/v1/billing/usage?space_id=${encodeURIComponent(selectedSpaceId)}`
        ).catch(() => null),
        apiFetch<{ items: PronunciationOverride[] }>(
          `/v1/spaces/${encodeURIComponent(selectedSpaceId)}/pronunciations`
        ).catch(() => ({ items: [] })),
      ]);

      setMembers(memRes.items ?? []);
      setBilling(billRes);
      setPronunciations(
        (pronRes.items ?? []).map((p) => ({
          term: p.term,
          phonetic: p.phonetic,
        }))
      );
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, [user, selectedSpaceId, activeSpaceEntry]);

  useEffect(() => {
    void loadSpaceData();
  }, [loadSpaceData]);

  const handleUpdateSpace = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSpaceId) return;
    setStatusMsg(null);
    setErrMsg(null);
    try {
      await apiFetch(`/v1/spaces/${encodeURIComponent(selectedSpaceId)}`, {
        method: "PATCH",
        body: JSON.stringify({ name: spaceName.trim(), kind: spaceKind }),
      });
      setStatusMsg("Space settings updated.");
      await refresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not update space.");
    }
  };

  const handleInviteMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSpaceId || !inviteEmail.trim()) return;
    setStatusMsg(null);
    setErrMsg(null);
    try {
      await apiFetch(
        `/v1/spaces/${encodeURIComponent(selectedSpaceId)}/members`,
        {
          method: "POST",
          body: JSON.stringify({
            email: inviteEmail.trim(),
            role: inviteRole,
          }),
        }
      );
      setInviteEmail("");
      setStatusMsg("Space member added.");
      await loadSpaceData();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not add member.");
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!selectedSpaceId) return;
    setStatusMsg(null);
    setErrMsg(null);
    try {
      await apiFetch(
        `/v1/spaces/${encodeURIComponent(selectedSpaceId)}/members/${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      setStatusMsg("Member removed.");
      await loadSpaceData();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not remove member.");
    }
  };

  const handleUpgrade = async (plan: "pro" | "team" | "organization") => {
    if (!selectedSpaceId) return;
    setStatusMsg(null);
    setErrMsg(null);
    try {
      const res = await apiFetch<{ url?: string; checkoutUrl?: string }>(
        "/v1/billing/checkout",
        {
          method: "POST",
          body: JSON.stringify({
            space_id: selectedSpaceId,
            plan,
          }),
        }
      );
      setCheckoutUrl(res.url ?? res.checkoutUrl ?? null);
      setStatusMsg(`Checkout session ready for ${plan.toUpperCase()} plan.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not start checkout.");
    }
  };

  const handleSavePronunciations = async (
    nextList: Array<{ term: string; phonetic: string }>
  ) => {
    if (!selectedSpaceId) return;
    setStatusMsg(null);
    setErrMsg(null);
    try {
      await apiFetch(
        `/v1/spaces/${encodeURIComponent(selectedSpaceId)}/pronunciations`,
        {
          method: "PUT",
          body: JSON.stringify({ overrides: nextList }),
        }
      );
      setPronunciations(nextList);
      setStatusMsg("Pronunciation overrides saved.");
    } catch (err) {
      setErrMsg(
        err instanceof Error ? err.message : "Failed to save pronunciations."
      );
    }
  };

  const handleExport = async (format: "json" | "markdown") => {
    if (!selectedSpaceId) return;
    setExporting(format);
    setStatusMsg(null);
    setErrMsg(null);
    try {
      const job = await apiFetch<ExportJob>("/v1/export", {
        method: "POST",
        body: JSON.stringify({ space_id: selectedSpaceId, format }),
      });
      const response = await fetch(
        apiUrl(`/v1/export/${encodeURIComponent(job.id)}`),
        { credentials: "include" }
      );
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `common-thread-${activeSpaceEntry?.space.handle ?? "space"}.${format === "markdown" ? "md" : "json"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(`Downloaded ${format.toUpperCase()} export.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  };

  if (authLoading) {
    return (
      <div style={{ padding: "48px 24px" }}>
        <LoadingState label="Loading account settings…" />
      </div>
    );
  }

  return (
    <main
      data-testid="settings-page"
      style={{
        maxWidth: "960px",
        margin: "0 auto",
        padding: "28px 24px 72px 24px",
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
          <div
            style={{
              fontSize: "11.5px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "var(--ink-muted)",
            }}
          >
            Workspace &amp; Preferences
          </div>
          <h1 style={{ margin: "2px 0 0 0", fontSize: "32px", fontWeight: 800 }}>
            Settings
          </h1>
        </div>

        {spaces.length > 1 && (
          <select
            aria-label="Active space"
            value={selectedSpaceId}
            onChange={(e) => setSelectedSpaceId(e.target.value)}
            style={{ ...INPUT_STYLE, width: "auto" }}
          >
            {spaces.map((s) => (
              <option key={s.space.id} value={s.space.id}>
                {s.space.name} ({s.role})
              </option>
            ))}
          </select>
        )}
      </header>

      <SegmentedControl<SettingsTab>
        ariaLabel="Settings sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: "profile", label: "Profile" },
          { value: "space", label: "Space & Members" },
          { value: "billing", label: "Plan & Billing" },
          { value: "audio", label: "Audio & Pronunciations" },
          { value: "theme", label: "Theme" },
          { value: "export", label: "Data Export" },
        ]}
      />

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
      {errMsg && (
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
          {errMsg}
        </div>
      )}

      {/* Tab: Theme (works even when signed out) */}
      {tab === "theme" && (
        <Card padding="lg" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
            Appearance &amp; Graph Surface
          </h2>
          <div>
            <div style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>
              Reading Surface Theme
            </div>
            <SegmentedControl<ThemeMode>
              ariaLabel="Theme preference"
              value={mode}
              onChange={setMode}
              options={[
                { value: "system", label: "System" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "10px",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={immersiveGraph}
              onChange={(e) => setImmersiveGraph(e.target.checked)}
              style={{ marginTop: "3px" }}
            />
            <span>
              <strong>Immersive dark graph surface</strong>
              <span
                style={{
                  display: "block",
                  fontSize: "13px",
                  color: "var(--ink-muted)",
                }}
              >
                Keep the radial Hub Graph on its dark luminous starfield even when reading
                surfaces use light mode.
              </span>
            </span>
          </label>
        </Card>
      )}

      {/* Other tabs require authentication */}
      {tab !== "theme" && !user ? (
        <EmptyState
          title="Sign in to manage space, billing, audio, and export settings"
          description="Sign in with your account or switch to a seeded researcher account to manage your workspace."
          action={
            <Button variant="primary" onClick={openAuthModal}>
              Sign in
            </Button>
          }
        />
      ) : loading ? (
        <LoadingState label="Loading workspace settings…" />
      ) : (
        <>
          {tab === "profile" && user && (
            <Card padding="lg" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>Profile</h2>
              <div style={{ fontSize: "15px", fontWeight: 700 }}>{user.display_name}</div>
              <div style={{ fontSize: "13.5px", color: "var(--ink-muted)" }}>
                @{user.handle} · {user.email}
              </div>
              {user.bio && <p style={{ margin: 0, fontSize: "14px" }}>{user.bio}</p>}
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "6px" }}>
                {spaces.map((s) => (
                  <Badge key={s.space.id} variant="neutral">
                    {s.space.name} ({s.role})
                  </Badge>
                ))}
              </div>
            </Card>
          )}

          {tab === "space" && activeSpaceEntry && (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <Card padding="lg">
                <form
                  onSubmit={handleUpdateSpace}
                  style={{ display: "flex", flexDirection: "column", gap: "12px" }}
                >
                  <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
                    Space Settings (@{activeSpaceEntry.space.handle})
                  </h2>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 180px",
                      gap: "12px",
                    }}
                  >
                    <label style={LABEL_STYLE}>
                      Space Name
                      <input
                        type="text"
                        required
                        value={spaceName}
                        onChange={(e) => setSpaceName(e.target.value)}
                        style={INPUT_STYLE}
                      />
                    </label>
                    <label style={LABEL_STYLE}>
                      Kind
                      <select
                        value={spaceKind}
                        onChange={(e) => setSpaceKind(e.target.value as SpaceKind)}
                        style={INPUT_STYLE}
                      >
                        <option value="person">Person</option>
                        <option value="org">Organization</option>
                      </select>
                    </label>
                  </div>
                  <div>
                    <Button type="submit" variant="primary" size="sm">
                      Save space
                    </Button>
                  </div>
                </form>
              </Card>

              <Card padding="lg" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
                  Members ({members.length})
                </h2>
                {members.map(({ member, user: mUser }) => (
                  <div
                    key={member.user_id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 10px",
                      borderRadius: "8px",
                      border: "1px solid var(--line)",
                    }}
                  >
                    <div>
                      <strong>{mUser.display_name}</strong>{" "}
                      <span style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
                        @{mUser.handle} · {mUser.email}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <Badge variant="neutral">{member.role}</Badge>
                      {member.role !== "owner" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleRemoveMember(member.user_id)}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </div>
                ))}

                <form
                  onSubmit={handleInviteMember}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "8px",
                    paddingTop: "10px",
                    borderTop: "1px solid var(--line)",
                  }}
                >
                  <input
                    type="email"
                    required
                    placeholder="colleague@newsroom.org"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    style={{ ...INPUT_STYLE, flex: "1 1 220px" }}
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as SpaceRole)}
                    style={{ ...INPUT_STYLE, width: "160px" }}
                  >
                    <option value="editor">Editor</option>
                    <option value="contributor">Contributor</option>
                    <option value="owner">Owner</option>
                  </select>
                  <Button type="submit" variant="secondary" size="sm">
                    Invite member
                  </Button>
                </form>
              </Card>
            </div>
          )}

          {tab === "billing" && (
            <Card
              padding="lg"
              data-testid="settings-billing-panel"
              style={{ display: "flex", flexDirection: "column", gap: "16px" }}
            >
              {billing ? (
                <>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    <div>
                      <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
                        Plan &amp; Usage
                      </h2>
                      <p style={{ margin: "2px 0 0 0", fontSize: "13px", color: "var(--ink-muted)" }}>
                        Current plan: <strong>{billing.plan.toUpperCase()}</strong>
                      </p>
                    </div>
                    <Badge variant="added">
                      Cached audio playback: {billing.limits.cachedAudioPlayback}
                    </Badge>
                  </div>

                  <UsageMeter
                    label="Public Hubs"
                    used={billing.usage.public_hubs}
                    limit={billing.limits.maxPublicHubs}
                  />
                  <UsageMeter
                    label="Private / Draft Hubs"
                    used={billing.usage.private_draft_hubs}
                    limit={billing.limits.maxPrivateDraftHubs}
                  />
                  <UsageMeter
                    label="Primary-Source Entries"
                    used={billing.usage.entries}
                    limit={billing.limits.maxEntries}
                  />
                  <UsageMeter
                    label="Daily New Synthetic Audio Generations"
                    used={billing.usage.daily_new_audio_generations}
                    limit={billing.limits.dailyNewAudioGenerations}
                  />

                  {/* K1 Guarantee Callout */}
                  <div
                    data-testid="right-of-reply-ungated-callout"
                    style={{
                      padding: "12px 14px",
                      borderRadius: "10px",
                      border: "1px solid var(--line)",
                      background: "var(--surface-0)",
                      fontSize: "13.5px",
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>Guaranteed Right of Reply:</strong> Publishing responses and
                    attaching Author’s Reply Flags are <strong>never gated</strong> by plan
                    quotas. Free spaces also enjoy unlimited listening to cached multi-voice
                    audio.
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleUpgrade("pro")}
                    >
                      Upgrade to Pro
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleUpgrade("team")}
                    >
                      Upgrade to Team
                    </Button>
                    {checkoutUrl && (
                      <a
                        href={checkoutUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          fontSize: "13px",
                          fontWeight: 600,
                          alignSelf: "center",
                        }}
                      >
                        Open checkout session →
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <ErrorState
                  title="Billing data unavailable"
                  description="Could not retrieve plan usage for this space."
                  onRetry={() => void loadSpaceData()}
                />
              )}
            </Card>
          )}

          {tab === "audio" && (
            <Card padding="lg" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
                Multi-Voice Audio &amp; Pronunciation Overrides
              </h2>
              <p style={{ margin: 0, fontSize: "13.5px", color: "var(--ink-muted)" }}>
                Source quotes play in Voice A with tone cues; author notes play in Voice B;
                Author’s Reply Flags play in Voice C. Add phonetic overrides for names and
                acronyms below.
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {pronunciations.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "13px", color: "var(--ink-muted)" }}>
                    No pronunciation overrides configured yet.
                  </p>
                ) : (
                  pronunciations.map((item, idx) => (
                    <div
                      key={`${item.term}-${idx}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        border: "1px solid var(--line)",
                      }}
                    >
                      <div>
                        <strong>{item.term}</strong> →{" "}
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: "13px" }}>
                          {item.phonetic}
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          void handleSavePronunciations(
                            pronunciations.filter((_, i) => i !== idx)
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newTerm.trim() || !newPhonetic.trim()) return;
                  const next = [
                    ...pronunciations,
                    { term: newTerm.trim(), phonetic: newPhonetic.trim() },
                  ];
                  setNewTerm("");
                  setNewPhonetic("");
                  void handleSavePronunciations(next);
                }}
                style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}
              >
                <input
                  type="text"
                  placeholder="Term (e.g. Calloway)"
                  value={newTerm}
                  onChange={(e) => setNewTerm(e.target.value)}
                  style={{ ...INPUT_STYLE, flex: "1 1 180px" }}
                />
                <input
                  type="text"
                  placeholder="Phonetic (e.g. KAL-oh-way)"
                  value={newPhonetic}
                  onChange={(e) => setNewPhonetic(e.target.value)}
                  style={{ ...INPUT_STYLE, flex: "1 1 200px" }}
                />
                <Button type="submit" variant="primary" size="sm">
                  Add override
                </Button>
              </form>
            </Card>
          )}

          {tab === "export" && (
            <Card padding="lg" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>
                Data Export
              </h2>
              <p style={{ margin: 0, fontSize: "13.5px", color: "var(--ink-muted)" }}>
                Your primary-source record is always portable. Download all hubs, threads,
                entries, and immutable versions for{" "}
                <strong>{activeSpaceEntry?.space.name}</strong> at any time.
              </p>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <Button
                  variant="primary"
                  disabled={exporting !== null}
                  onClick={() => void handleExport("json")}
                >
                  {exporting === "json" ? "Exporting JSON…" : "Download JSON"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={exporting !== null}
                  onClick={() => void handleExport("markdown")}
                >
                  {exporting === "markdown"
                    ? "Exporting Markdown…"
                    : "Download Markdown"}
                </Button>
              </div>
            </Card>
          )}
        </>
      )}
    </main>
  );
}
