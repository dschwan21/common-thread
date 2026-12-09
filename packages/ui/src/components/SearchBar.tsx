"use client";

import React, { useEffect, useRef } from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";
import { Badge } from "./Badge.js";
import { Button } from "./Button.js";
import { SegmentedControl, type SegmentedOption } from "./SegmentedControl.js";

export type SearchBarMode = "auto" | "topic" | "question";

export interface SearchBarProps {
  query: string;
  onQueryChange: (query: string) => void;
  mode: SearchBarMode;
  onModeChange: (mode: SearchBarMode) => void;
  /** Optional scope chip label (e.g. "This hub", "Housing policy", "All public records") */
  scopeLabel?: string;
  /** Optional callback to clear or cycle scope */
  onClearScope?: () => void;
  includeAuthorNotes: boolean;
  onIncludeAuthorNotesChange: (include: boolean) => void;
  onSubmit?: (query: string) => void;
  placeholder?: string;
  /** Enable global '/' keyboard shortcut to focus search input (default: true) */
  enableSlashShortcut?: boolean;
  className?: string;
}

const MODE_OPTIONS: readonly SegmentedOption<SearchBarMode>[] = [
  { value: "auto", label: MESSAGES.search.modes.auto },
  { value: "topic", label: MESSAGES.search.modes.topic },
  { value: "question", label: MESSAGES.search.modes.question },
];

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function SearchBar({
  query,
  onQueryChange,
  mode,
  onModeChange,
  scopeLabel,
  onClearScope,
  includeAuthorNotes,
  onIncludeAuthorNotesChange,
  onSubmit,
  placeholder = MESSAGES.search.inputPlaceholder,
  enableSlashShortcut = true,
  className,
}: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!enableSlashShortcut || typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTypingElement(event.target)
      ) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableSlashShortcut]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSubmit?.(query);
  };

  return (
    <form
      role="search"
      aria-label={MESSAGES.search.formLabel}
      onSubmit={handleSubmit}
      className={cx("ct-searchbar", className)}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flex: "1 1 240px",
          minWidth: 180,
        }}
      >
        <svg
          width={16}
          height={16}
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--ink-muted)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ flexShrink: 0 }}
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="20" y1="20" x2="16.2" y2="16.2" />
        </svg>

        {scopeLabel && (
          <Badge variant="neutral" style={{ gap: 4 }}>
            <span>{scopeLabel}</span>
            {onClearScope && (
              <button
                type="button"
                onClick={onClearScope}
                aria-label={MESSAGES.search.scope.clearScope}
                className="ct-focusable"
                style={{
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  padding: "0 2px",
                  cursor: "pointer",
                  font: "inherit",
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            )}
          </Badge>
        )}

        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              if (query) {
                onQueryChange("");
              } else {
                e.currentTarget.blur();
              }
            }
          }}
          placeholder={placeholder}
          aria-label={MESSAGES.search.formLabel}
          className="ct-searchbar__input"
        />

        {enableSlashShortcut && !query && (
          <kbd
            aria-label={MESSAGES.search.shortcutHint}
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              color: "var(--ink-muted)",
              padding: "1px 6px",
              borderRadius: "4px",
              border: "1px solid var(--line)",
              background: "var(--btn-subtle-bg)",
            }}
          >
            /
          </kbd>
        )}

        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label={MESSAGES.search.clearLabel}
            className="ct-btn ct-btn--ghost ct-btn--sm ct-focusable"
            style={{ padding: "2px 6px", minHeight: 24 }}
          >
            ×
          </button>
        )}
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 10,
        }}
      >
        <SegmentedControl
          ariaLabel={MESSAGES.search.modes.groupLabel}
          options={MODE_OPTIONS}
          value={mode}
          onChange={onModeChange}
          size="sm"
        />

        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: "12.5px",
            fontWeight: 600,
            color: "var(--ink-muted)",
            cursor: "pointer",
            userSelect: "none",
          }}
        >
          <input
            type="checkbox"
            checked={includeAuthorNotes}
            onChange={(e) => onIncludeAuthorNotesChange(e.target.checked)}
            className="ct-focusable"
          />
          <span>{MESSAGES.search.includeAuthorNotes}</span>
        </label>

        {onSubmit && (
          <Button type="submit" variant="primary" size="sm">
            {MESSAGES.search.submitLabel}
          </Button>
        )}
      </div>
    </form>
  );
}
