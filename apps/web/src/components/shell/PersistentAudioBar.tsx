"use client";

import React from "react";
import { Badge, Button, GlassPanel, MESSAGES } from "@common-thread/ui";
import { useAudioPlayer } from "@/lib/audio";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function PersistentAudioBar() {
  const {
    state,
    togglePlay,
    stop,
    seekRelative,
    seekToChunk,
    setSpeed,
    jumpToPassage,
  } = useAudioPlayer();

  if (state.status === "idle") return null;

  const chunks = state.audio?.chunks ?? [];
  const activeChunk = chunks[state.currentChunkIndex] ?? null;
  const totalChunks = chunks.length;

  const voiceName = activeChunk?.voice as string | undefined;
  const voiceBadgeLabel =
    voiceName === "source"
      ? MESSAGES.audio.voiceSourceCue
      : voiceName === "reply_flag"
        ? MESSAGES.audio.voiceReplyCue
        : MESSAGES.audio.voiceAuthorCue;

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(
      state.speed as (typeof SPEED_OPTIONS)[number],
    );
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length] ?? 1;
    setSpeed(next);
  };

  return (
    <div
      role="region"
      aria-label="Audio player"
      data-testid="persistent-audio-bar"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 60,
        pointerEvents: "none",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <GlassPanel
        padding="sm"
        style={{
          pointerEvents: "auto",
          width: "100%",
          maxWidth: 980,
          display: "grid",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          {/* Left: Track title + Mandatory "Synthetic voice" label */}
          <div style={{ minWidth: 200, flex: "1 1 260px" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Badge variant="voice" data-testid="synthetic-voice-label">
                Synthetic voice
              </Badge>
              {activeChunk && (
                <Badge variant="neutral">{voiceBadgeLabel}</Badge>
              )}
              {state.cached && (
                <span
                  style={{
                    fontSize: "11.5px",
                    color: "var(--ink-muted)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  Cached
                </span>
              )}
            </div>
            <div
              style={{
                marginTop: 4,
                fontWeight: 700,
                fontSize: "14.5px",
                color: "var(--ink)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {state.title || "Audio briefing"}
            </div>
            {activeChunk && (
              <div
                style={{
                  fontSize: "12.5px",
                  color: "var(--ink-muted)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {activeChunk.speaker ? `${activeChunk.speaker}: ` : ""}
                {activeChunk.text}
              </div>
            )}
            {state.error && (
              <div
                role="alert"
                style={{
                  fontSize: "12.5px",
                  color: "var(--diff-removed-fg)",
                  marginTop: 2,
                }}
              >
                {state.error}
              </div>
            )}
          </div>

          {/* Center: Transport controls */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Button
              variant="subtle"
              size="sm"
              onClick={() => seekRelative(-15)}
              aria-label="Back 15 seconds"
              disabled={!state.audio}
            >
              -15s
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={togglePlay}
              loading={state.status === "loading"}
              aria-label={
                state.status === "playing"
                  ? MESSAGES.audio.pause
                  : MESSAGES.audio.play
              }
            >
              {state.status === "playing"
                ? MESSAGES.audio.pause
                : MESSAGES.audio.play}
            </Button>
            <Button
              variant="subtle"
              size="sm"
              onClick={() => seekRelative(30)}
              aria-label="Forward 30 seconds"
              disabled={!state.audio}
            >
              +30s
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={cycleSpeed}
              aria-label={`${MESSAGES.audio.playbackRate}: ${state.speed}x`}
              style={{ fontFamily: "var(--font-mono)", minWidth: 52 }}
            >
              {state.speed}x
            </Button>
          </div>

          {/* Right: Segment indicator, jump to passage, close */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "12px",
                color: "var(--ink-muted)",
              }}
            >
              {totalChunks > 0
                ? `${state.currentChunkIndex + 1}/${totalChunks} · ${formatSeconds(state.chunkCurrentTime)}`
                : state.status === "loading"
                  ? MESSAGES.audio.loading
                  : "0/0"}
            </span>
            {activeChunk?.ref_id && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => jumpToPassage(activeChunk.ref_id!)}
              >
                Jump
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={stop}
              aria-label="Close audio player"
            >
              ×
            </Button>
          </div>
        </div>

        {/* Segment progress strip */}
        {totalChunks > 0 && (
          <div
            style={{
              display: "flex",
              gap: 3,
              alignItems: "center",
            }}
            aria-label="Audio segments"
          >
            {chunks.map((chunk, idx) => {
              const isCurrent = idx === state.currentChunkIndex;
              const isPast = idx < state.currentChunkIndex;
              return (
                <button
                  key={`${chunk.index}-${idx}`}
                  type="button"
                  onClick={() => seekToChunk(idx)}
                  title={`Segment ${idx + 1}: ${chunk.speaker || chunk.voice}`}
                  aria-label={`Play segment ${idx + 1} of ${totalChunks}`}
                  className="ct-focusable"
                  style={{
                    flex: 1,
                    height: isCurrent ? 7 : 5,
                    border: "none",
                    borderRadius: 999,
                    cursor: "pointer",
                    padding: 0,
                    background: isCurrent
                      ? "var(--ink)"
                      : isPast
                        ? "var(--ink-muted)"
                        : "var(--line)",
                    transition: "height 120ms ease, background 120ms ease",
                  }}
                />
              );
            })}
          </div>
        )}
      </GlassPanel>
    </div>
  );
}
