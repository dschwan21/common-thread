"use client";

import React, { useEffect, useId, useState } from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";
import { Badge } from "./Badge.js";
import { Button } from "./Button.js";
import { GlassPanel } from "./GlassPanel.js";

export type StudioTab = "ask" | "listen" | "suggested" | "disagreements";

export interface StudioDrawerProps {
  /** Controlled open state; omit for internal toggle state */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Controlled active tab */
  activeTab?: StudioTab;
  defaultTab?: StudioTab;
  onTabChange?: (tab: StudioTab) => void;
  title?: string;
  subtitle?: string;
  /** Content slots per tab */
  askContent?: React.ReactNode;
  listenContent?: React.ReactNode;
  suggestedContent?: React.ReactNode;
  disagreementsContent?: React.ReactNode;
  /** Optional badge counts displayed on tabs */
  counts?: Partial<Record<StudioTab, number>>;
  /** Optional custom v2 extension slot content (defaults to labeled v2 Cited Briefings placeholder) */
  v2BriefingsSlot?: React.ReactNode;
  /** Hide the v2 placeholder if needed (default: true, shown per FIX #5) */
  showV2Placeholder?: boolean;
  className?: string;
}

const STUDIO_TABS: readonly { id: StudioTab; label: string }[] = [
  { id: "ask", label: MESSAGES.studio.tabs.ask },
  { id: "listen", label: MESSAGES.studio.tabs.listen },
  { id: "suggested", label: MESSAGES.studio.tabs.suggested },
  { id: "disagreements", label: MESSAGES.studio.tabs.disagreements },
];

/**
 * FIX #5 — Unified Collapsible Studio / Explore Drawer Shell.
 * Houses Ask Question Mode, Multi-Voice Audio Player (Listen), Suggested Questions,
 * and Disagreement Markers, plus a clearly labeled v2 Cited Briefings extension slot.
 */
export function StudioDrawer({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  activeTab: controlledTab,
  defaultTab = "ask",
  onTabChange,
  title = MESSAGES.studio.title,
  subtitle = MESSAGES.studio.subtitle,
  askContent,
  listenContent,
  suggestedContent,
  disagreementsContent,
  counts,
  v2BriefingsSlot,
  showV2Placeholder = true,
  className,
}: StudioDrawerProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [internalTab, setInternalTab] = useState<StudioTab>(defaultTab);
  const baseId = useId();

  const isOpen = controlledOpen ?? internalOpen;
  const currentTab = controlledTab ?? internalTab;

  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const setTab = (next: StudioTab) => {
    if (controlledTab === undefined) {
      setInternalTab(next);
    }
    onTabChange?.(next);
  };

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  if (!isOpen) {
    return (
      <div className={cx(className)}>
        <Button
          variant="secondary"
          size="md"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          aria-controls={`${baseId}-panel`}
        >
          <span>{MESSAGES.studio.openDrawer}</span>
        </Button>
      </div>
    );
  }

  const renderActivePanel = (): React.ReactNode => {
    switch (currentTab) {
      case "ask":
        return (
          askContent ?? (
            <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "14px" }}>
              {MESSAGES.studio.emptyAsk}
            </p>
          )
        );
      case "listen":
        return (
          listenContent ?? (
            <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "14px" }}>
              {MESSAGES.studio.emptyListen}
            </p>
          )
        );
      case "suggested":
        return (
          suggestedContent ?? (
            <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "14px" }}>
              {MESSAGES.studio.emptySuggested}
            </p>
          )
        );
      case "disagreements":
        return (
          disagreementsContent ?? (
            <p style={{ margin: 0, color: "var(--ink-muted)", fontSize: "14px" }}>
              {MESSAGES.studio.emptyDisagreements}
            </p>
          )
        );
    }
  };

  return (
    <GlassPanel
      as="aside"
      id={`${baseId}-panel`}
      padding="none"
      aria-label={title}
      data-studio-drawer="open"
      className={cx("ct-studio-drawer", className)}
    >
      <header
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          padding: "14px 16px 12px",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <h2 className="ct-card-title" style={{ margin: 0 }}>
              {title}
            </h2>
            <Badge variant="voice">{MESSAGES.voices.machine.shortLabel}</Badge>
          </div>
          <p
            style={{
              margin: "4px 0 0",
              fontSize: "12.5px",
              color: "var(--ink-muted)",
            }}
          >
            {subtitle}
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpen(false)}
          aria-label={MESSAGES.studio.closeDrawer}
          aria-expanded={true}
        >
          ×
        </Button>
      </header>

      <div
        role="tablist"
        aria-label={MESSAGES.studio.tabsLabel}
        className="ct-studio-drawer__tabs"
      >
        {STUDIO_TABS.map((tab) => {
          const selected = tab.id === currentTab;
          const count = counts?.[tab.id];
          return (
            <button
              key={tab.id}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${baseId}-tabpanel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(tab.id)}
              className="ct-studio-drawer__tab ct-focusable"
            >
              <span>{tab.label}</span>
              {typeof count === "number" && count > 0 && (
                <span
                  style={{
                    marginLeft: 6,
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                    color: "var(--ink-muted)",
                  }}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-tabpanel-${currentTab}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${currentTab}`}
        style={{
          flex: "1 1 auto",
          overflowY: "auto",
          padding: 16,
        }}
      >
        {renderActivePanel()}
      </div>

      {showV2Placeholder && (
        <footer
          data-studio-v2-slot="true"
          style={{
            padding: "12px 16px",
            borderTop: "1px dashed var(--line)",
            background: "var(--btn-subtle-bg)",
          }}
        >
          {v2BriefingsSlot ?? (
            <div style={{ display: "grid", gap: 4 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontSize: "12.5px",
                    fontWeight: 700,
                    color: "var(--ink)",
                  }}
                >
                  {MESSAGES.studio.v2SlotTitle}
                </span>
                <Badge variant="draft">{MESSAGES.studio.v2SlotBadge}</Badge>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: "12px",
                  lineHeight: 1.4,
                  color: "var(--ink-muted)",
                }}
              >
                {MESSAGES.studio.v2SlotDescription}
              </p>
            </div>
          )}
        </footer>
      )}
    </GlassPanel>
  );
}
