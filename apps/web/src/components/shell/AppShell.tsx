"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SEED_IDS } from "@common-thread/fixtures";
import {
  Badge,
  Button,
  OfflineBanner,
  SearchBar,
  SegmentedControl,
  useTheme,
  type SearchBarMode,
  type ThemeMode,
} from "@common-thread/ui";
import { apiFetch, type SearchApiResponse } from "@/lib/api";
import { useAudioPlayer } from "@/lib/audio";
import { useAuth } from "@/lib/auth";
import { useStudio } from "@/lib/studio";
import { AuthModal } from "./AuthModal";
import { GlobalSearchOverlay } from "./GlobalSearchOverlay";
import { PersistentAudioBar } from "./PersistentAudioBar";
import { StudioPanel } from "./StudioPanel";

const THEME_OPTIONS = [
  { value: "light" as ThemeMode, label: "Light" },
  { value: "dark" as ThemeMode, label: "Dark" },
  { value: "system" as ThemeMode, label: "System" },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isEmbed = pathname?.startsWith("/embed");
  const isHubSurface = pathname?.startsWith("/hubs/");

  const { mode, setMode, setSurface } = useTheme();
  const { user, openAuthModal } = useAuth();
  const { isOpen: studioOpen, openStudio, closeStudio } = useStudio();
  const { state: audioState } = useAudioPlayer();

  const [offline, setOffline] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchBarMode>("auto");
  const [includeNotes, setIncludeNotes] = useState(true);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<SearchApiResponse | null>(
    null,
  );

  // Sync graph vs reading surface on ThemeProvider
  useEffect(() => {
    setSurface(isHubSurface ? "graph" : "reading");
  }, [isHubSurface, setSurface]);

  // Track browser online/offline state
  useEffect(() => {
    if (typeof window === "undefined") return;
    setOffline(!navigator.onLine);
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const executeGlobalSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setSearchModalOpen(true);
    setSearchLoading(true);
    setSearchError(null);
    try {
      const apiMode =
        searchMode === "topic"
          ? "lexical"
          : searchMode === "question"
            ? "question"
            : "auto";
      const params = new URLSearchParams({
        q: trimmed,
        mode: apiMode,
        includeNotes: includeNotes ? "true" : "false",
      });
      const res = await apiFetch<SearchApiResponse>(
        `/v1/search?${params.toString()}`,
      );
      setSearchResult(res);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : "Could not complete search.",
      );
    } finally {
      setSearchLoading(false);
    }
  };

  if (isEmbed) {
    return <main>{children}</main>;
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        paddingBottom: audioState.status === "idle" ? 0 : 104,
      }}
    >
      <a
        href="#main-content"
        className="ct-focusable"
        style={{
          position: "absolute",
          left: -9999,
          top: 0,
        }}
      >
        Skip to main content
      </a>

      <OfflineBanner
        offline={offline}
        onReconnect={() => setOffline(!navigator.onLine)}
      />

      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          background: "var(--surface-1)",
          borderBottom: "1px solid var(--line)",
          backdropFilter: "blur(var(--surface-glass-blur))",
          WebkitBackdropFilter: "blur(var(--surface-glass-blur))",
        }}
      >
        <div
          style={{
            maxWidth: 1380,
            margin: "0 auto",
            padding: "10px 20px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          {/* Wordmark + Primary Nav */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 18,
            }}
          >
            <Link
              href="/"
              className="ct-focusable"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                textDecoration: "none",
                fontWeight: 800,
                fontSize: "17px",
                letterSpacing: "-0.02em",
                color: "var(--ink)",
              }}
            >
              <svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="3.5" fill="currentColor" />
              </svg>
              <span>Common Thread</span>
            </Link>

            <nav
              aria-label="Primary"
              style={{
                display: "inline-flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 14,
                fontSize: "13.5px",
                fontWeight: 600,
              }}
            >
              <Link
                href={`/hubs/${SEED_IDS.hubs.housingPolicy}`}
                className="ct-focusable"
                style={{
                  textDecoration: "none",
                  color: pathname?.startsWith("/hubs/")
                    ? "var(--ink)"
                    : "var(--ink-muted)",
                }}
              >
                Housing policy
              </Link>
              <Link
                href="/inbox"
                className="ct-focusable"
                style={{
                  textDecoration: "none",
                  color:
                    pathname === "/inbox" ? "var(--ink)" : "var(--ink-muted)",
                }}
              >
                Inbox &amp; Capture
              </Link>
              <Link
                href="/notifications"
                className="ct-focusable"
                style={{
                  textDecoration: "none",
                  color:
                    pathname === "/notifications"
                      ? "var(--ink)"
                      : "var(--ink-muted)",
                }}
              >
                Notifications
              </Link>
              <Link
                href="/settings"
                className="ct-focusable"
                style={{
                  textDecoration: "none",
                  color:
                    pathname === "/settings"
                      ? "var(--ink)"
                      : "var(--ink-muted)",
                }}
              >
                Settings
              </Link>
            </nav>
          </div>

          {/* Search + Studio + Theme + Auth */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
              flex: "1 1 360px",
              justifyContent: "flex-end",
            }}
          >
            <div style={{ flex: "1 1 260px", maxWidth: 460 }}>
              <SearchBar
                query={searchQuery}
                onQueryChange={setSearchQuery}
                mode={searchMode}
                onModeChange={setSearchMode}
                includeAuthorNotes={includeNotes}
                onIncludeAuthorNotesChange={setIncludeNotes}
                onSubmit={(q) => void executeGlobalSearch(q)}
                enableSlashShortcut={!isHubSurface}
              />
            </div>

            <Button
              variant={studioOpen ? "primary" : "secondary"}
              size="sm"
              onClick={() =>
                studioOpen ? closeStudio() : openStudio({ tab: "ask" })
              }
              aria-expanded={studioOpen}
            >
              Studio
            </Button>

            <SegmentedControl
              ariaLabel="Theme"
              size="sm"
              value={mode}
              onChange={setMode}
              options={THEME_OPTIONS}
            />

            <Button
              variant="secondary"
              size="sm"
              onClick={openAuthModal}
              data-testid="auth-menu-button"
            >
              {user ? (
                <>
                  <span>{user.display_name}</span>
                  <Badge variant="neutral">@{user.handle}</Badge>
                </>
              ) : (
                "Sign in"
              )}
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" style={{ flex: "1 1 auto" }}>
        {children}
      </main>

      <StudioPanel />
      <PersistentAudioBar />
      <AuthModal />
      <GlobalSearchOverlay
        open={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        loading={searchLoading}
        error={searchError}
        result={searchResult}
        onRetry={() => void executeGlobalSearch(searchQuery)}
      />
    </div>
  );
}
