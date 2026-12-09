import React from "react";
import { MESSAGES } from "../messages.js";
import { cx } from "../utils.js";
import { Badge } from "./Badge.js";

export type VoiceKind = "source" | "author" | "reader" | "machine";
export type SourceQuoteScale = "card" | "compare" | "preview" | "record";

export interface VoiceBlockProps extends React.HTMLAttributes<HTMLElement> {
  /** Which of the Three Voices (+ Machine/Reader) owns this block */
  voice: VoiceKind;
  /** Typography scale for Source quotes: card (24px), compare (30px), preview (19px), record (mono) */
  quoteScale?: SourceQuoteScale;
  /** Override default voice badge label */
  label?: string;
  /** Attribution line (e.g., speaker name, publication, or author display name) */
  attribution?: React.ReactNode;
  /** Date or timecode string */
  meta?: React.ReactNode;
  /** Optional version indicator (e.g., "v2") */
  versionLabel?: string;
  /** Optional withdrawn state (shows "Source withdrawn" notice while preserving snapshot) */
  withdrawn?: boolean;
  /** Optional right-side header slot (e.g., EntryKindIcon, Compare button, Reply Flag badge) */
  headerExtra?: React.ReactNode;
  /** Optional footer slot (e.g., provenance link, reactions, reply flag) */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function VoiceBlock({
  voice,
  quoteScale = "card",
  label,
  attribution,
  meta,
  versionLabel,
  withdrawn = false,
  headerExtra,
  footer,
  className,
  children,
  ...rest
}: VoiceBlockProps) {
  const voiceCopy = MESSAGES.voices[voice];
  const resolvedLabel = label ?? voiceCopy.label;

  const bodyClass =
    voice === "source"
      ? cx(
          "ct-voice-source",
          quoteScale === "compare" && "ct-voice-source--compare",
          quoteScale === "preview" && "ct-voice-source--preview",
          quoteScale === "record" && "ct-voice-source--record",
        )
      : voice === "author"
        ? "ct-voice-author"
        : voice === "machine"
          ? "ct-voice-machine"
          : "ct-voice-reader";

  const Wrapper = voice === "source" ? "figure" : "section";

  return (
    <Wrapper
      data-voice={voice}
      aria-label={resolvedLabel}
      className={cx("ct-voice-block", `ct-voice-block--${voice}`, className)}
      style={{ margin: 0, ...rest.style }}
      {...rest}
    >
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Badge variant="voice">{resolvedLabel}</Badge>
          {attribution && (
            <span
              className="ct-meta-line"
              style={{ color: "var(--ink)", textTransform: "none", letterSpacing: "0.01em" }}
            >
              {attribution}
            </span>
          )}
          {meta && <span className="ct-meta-line">{meta}</span>}
          {versionLabel && (
            <Badge variant="neutral" style={{ fontFamily: "var(--font-mono)" }}>
              {versionLabel}
            </Badge>
          )}
          {withdrawn && (
            <Badge variant="removed">{MESSAGES.history.sourceWithdrawn}</Badge>
          )}
        </div>
        {headerExtra}
      </header>

      {voice === "source" ? (
        <blockquote className={bodyClass} style={{ margin: 0 }}>
          {children}
        </blockquote>
      ) : (
        <div className={bodyClass}>{children}</div>
      )}

      {footer && (
        <footer
          style={{
            marginTop: 12,
            paddingTop: 10,
            borderTop: "1px solid var(--line)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {footer}
        </footer>
      )}
    </Wrapper>
  );
}
