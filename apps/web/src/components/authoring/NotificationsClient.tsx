"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
} from "@common-thread/ui";
import type { Notification } from "@common-thread/schema";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface NotificationsApiResponse {
  items: Notification[];
  unread_count: number;
}

function formatDayGroup(iso: string): string {
  const dayStr = iso.slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (dayStr === today) return "Today";
  if (dayStr === yesterday) return "Yesterday";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return dayStr;
  return new Date(parsed).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function describeNotification(n: Notification): {
  badge: string;
  title: string;
  detail: string;
  href: string;
} {
  const payload = n.payload ?? {};
  const responseId =
    typeof payload.response_id === "string" ? payload.response_id : undefined;
  const threadId =
    typeof payload.thread_id === "string" ? payload.thread_id : undefined;
  const entryId =
    typeof payload.entry_id === "string" ? payload.entry_id : undefined;
  const passageId =
    typeof payload.passage_id === "string" ? payload.passage_id : undefined;
  const hubId = typeof payload.hub_id === "string" ? payload.hub_id : undefined;
  const summary =
    typeof payload.message === "string"
      ? payload.message
      : typeof payload.title === "string"
        ? payload.title
        : "";

  if (n.kind === "new_response" || n.kind === "response_published") {
    return {
      badge: "Response",
      title: "New response anchored to a passage in your record",
      detail: summary || "You hold one non-hideable Author's Reply Flag beside this response.",
      href: responseId
        ? `/responses/${responseId}`
        : threadId
          ? `/threads/${threadId}${passageId ? `?passage=${passageId}` : ""}`
          : "/notifications",
    };
  }

  if (n.kind === "reply_flag_answered" || n.kind === "reply_flag_updated") {
    return {
      badge: "Author's reply",
      title: "The quoted author attached a Reply Flag",
      detail: summary || "View the author's response beside your quoted passage.",
      href: responseId ? `/responses/${responseId}` : "/notifications",
    };
  }

  if (n.kind === "new_follow") {
    return {
      badge: "Follow",
      title: "New reader followed your space or hub",
      detail: summary || "Your public record gained a new follower.",
      href: hubId ? `/hubs/${hubId}` : "/settings",
    };
  }

  // new_entry or fallback
  return {
    badge: n.kind === "new_entry" ? "New entry" : "Update",
    title: summary || "New primary-source entry added to a followed thread",
    detail: "Open the exact entry and passage in context.",
    href: threadId
      ? `/threads/${threadId}${entryId ? `?entry=${entryId}` : ""}${passageId ? `&passage=${passageId}` : ""}`
      : hubId
        ? `/hubs/${hubId}`
        : "/notifications",
  };
}

export function NotificationsClient() {
  const { user, loading: authLoading, openAuthModal } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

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

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<NotificationsApiResponse>("/v1/notifications");
      setItems(res.items ?? []);
      setUnreadCount(res.unread_count ?? 0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load notifications."
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const markRead = async (ids?: string[]) => {
    try {
      await apiFetch("/v1/notifications/read", {
        method: "POST",
        body: JSON.stringify(ids ? { notification_ids: ids } : { all: true }),
      });
      await loadNotifications();
    } catch {
      // ignore transient error
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, Notification[]>();
    const sorted = [...items].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    for (const item of sorted) {
      const day = formatDayGroup(item.created_at);
      const list = map.get(day);
      if (list) list.push(item);
      else map.set(day, [item]);
    }
    return Array.from(map.entries());
  }, [items]);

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
          title="Sign in to see your notifications"
          description="Receive direct alerts when readers respond to a passage in your thread, when an author replies, or when followed threads add new sources."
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
      data-testid="notifications-page"
      style={{
        maxWidth: "820px",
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
            Activity &amp; Right of Reply
          </div>
          <h1 style={{ margin: "2px 0 0 0", fontSize: "32px", fontWeight: 800 }}>
            Notifications{" "}
            {unreadCount > 0 && <Badge variant="match">{unreadCount} unread</Badge>}
          </h1>
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          {unreadCount > 0 && (
            <Button variant="secondary" size="sm" onClick={() => void markRead()}>
              Mark all read
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => void loadNotifications()}>
            Refresh
          </Button>
        </div>
      </header>

      {loading ? (
        <LoadingState label="Loading notifications…" />
      ) : error ? (
        <ErrorState
          title="Could not load notifications"
          description={error}
          onRetry={() => void loadNotifications()}
        />
      ) : grouped.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="Responses anchored to your passages, Reply Flags, follows, and updates from followed threads will appear here."
        />
      ) : (
        grouped.map(([day, list]) => (
          <section
            key={day}
            aria-label={day}
            style={{ display: "flex", flexDirection: "column", gap: "10px" }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "var(--ink-muted)",
              }}
            >
              {day}
            </h2>
            {list.map((n) => {
              const info = describeNotification(n);
              const isUnread = n.read_at === null;
              return (
                <Card
                  key={n.id}
                  padding="md"
                  style={{
                    borderLeft: isUnread
                      ? "3px solid var(--subject-gold)"
                      : undefined,
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <Badge variant={isUnread ? "match" : "neutral"}>
                        {info.badge}
                      </Badge>
                      <strong style={{ fontSize: "14.5px" }}>{info.title}</strong>
                    </div>
                    <p style={{ margin: 0, fontSize: "13px", color: "var(--ink-muted)" }}>
                      {info.detail}
                    </p>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {isUnread && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void markRead([n.id])}
                      >
                        Mark read
                      </Button>
                    )}
                    <Link href={info.href}>
                      <Button variant="secondary" size="sm">
                        Open →
                      </Button>
                    </Link>
                  </div>
                </Card>
              );
            })}
          </section>
        ))
      )}
    </main>
  );
}
