"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AudioTargetType } from "@common-thread/schema";
import { ApiError, apiFetch, apiUrl, type AudioApiResponse } from "./api";

export interface PlayTargetRequest {
  target_type: AudioTargetType;
  target_id: string;
  startChunkIdx?: number;
  title?: string;
}

export interface AudioPlayerState {
  status: "idle" | "loading" | "playing" | "paused" | "error";
  audio: AudioApiResponse | null;
  title: string;
  targetType: AudioTargetType | null;
  targetId: string | null;
  currentChunkIndex: number;
  chunkCurrentTime: number;
  chunkDuration: number;
  speed: number;
  error: string | null;
  cached: boolean;
}

export interface AudioPlayerContextValue {
  state: AudioPlayerState;
  playTarget: (req: PlayTargetRequest) => Promise<void>;
  togglePlay: () => void;
  pause: () => void;
  stop: () => void;
  seekRelative: (seconds: number) => void;
  seekToChunk: (chunkIndex: number) => void;
  setSpeed: (rate: number) => void;
  jumpToPassage: (passageId: string) => void;
  activePassageId: string | null;
  activeEntryId: string | null;
}

const INITIAL_STATE: AudioPlayerState = {
  status: "idle",
  audio: null,
  title: "",
  targetType: null,
  targetId: null,
  currentChunkIndex: 0,
  chunkCurrentTime: 0,
  chunkDuration: 0,
  speed: 1,
  error: null,
  cached: false,
};

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function AudioPlayerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<AudioPlayerState>(INITIAL_STATE);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stateRef = useRef<AudioPlayerState>(state);
  stateRef.current = state;

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (typeof window === "undefined") return null;
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = "auto";
    }
    return audioRef.current;
  }, []);

  const loadAndPlayChunk = useCallback(
    (audioRecord: AudioApiResponse, chunkIdx: number, speed: number) => {
      const el = ensureAudioElement();
      if (!el) return;
      const clampedIdx = Math.max(
        0,
        Math.min(chunkIdx, Math.max(0, audioRecord.chunks.length - 1)),
      );
      const chunkPath =
        audioRecord.chunk_urls[clampedIdx] ??
        `/v1/audio/${audioRecord.id}/chunk/${clampedIdx}`;
      el.src = apiUrl(chunkPath);
      el.playbackRate = speed;

      setState((prev) => ({
        ...prev,
        currentChunkIndex: clampedIdx,
        chunkCurrentTime: 0,
        error: null,
        status: "playing",
      }));

      void el.play().catch(() => {
        // Autoplay restriction or test headless pause
        setState((prev) => ({
          ...prev,
          status: "paused",
        }));
      });
    },
    [ensureAudioElement],
  );

  // Attach audio element event listeners
  useEffect(() => {
    const el = ensureAudioElement();
    if (!el) return;

    const handleTimeUpdate = () => {
      setState((prev) => ({
        ...prev,
        chunkCurrentTime: el.currentTime || 0,
        chunkDuration: Number.isFinite(el.duration) ? el.duration : prev.chunkDuration,
      }));
    };

    const handleLoadedMetadata = () => {
      setState((prev) => ({
        ...prev,
        chunkDuration: Number.isFinite(el.duration) ? el.duration : 0,
      }));
    };

    const handleEnded = () => {
      const current = stateRef.current;
      if (!current.audio) return;
      const nextIdx = current.currentChunkIndex + 1;
      if (nextIdx < current.audio.chunks.length) {
        loadAndPlayChunk(current.audio, nextIdx, current.speed);
      } else {
        setState((prev) => ({
          ...prev,
          status: "paused",
          chunkCurrentTime: prev.chunkDuration,
        }));
      }
    };

    const handlePlay = () => {
      setState((prev) => ({ ...prev, status: "playing" }));
    };

    const handlePause = () => {
      setState((prev) =>
        prev.status === "playing" ? { ...prev, status: "paused" } : prev,
      );
    };

    const handleError = () => {
      setState((prev) => ({
        ...prev,
        status: "error",
        error: "Audio segment could not be played.",
      }));
    };

    el.addEventListener("timeupdate", handleTimeUpdate);
    el.addEventListener("loadedmetadata", handleLoadedMetadata);
    el.addEventListener("ended", handleEnded);
    el.addEventListener("play", handlePlay);
    el.addEventListener("pause", handlePause);
    el.addEventListener("error", handleError);

    return () => {
      el.removeEventListener("timeupdate", handleTimeUpdate);
      el.removeEventListener("loadedmetadata", handleLoadedMetadata);
      el.removeEventListener("ended", handleEnded);
      el.removeEventListener("play", handlePlay);
      el.removeEventListener("pause", handlePause);
      el.removeEventListener("error", handleError);
    };
  }, [ensureAudioElement, loadAndPlayChunk]);

  const playTarget = useCallback(
    async (req: PlayTargetRequest) => {
      setState((prev) => ({
        ...prev,
        status: "loading",
        title: req.title ?? prev.title ?? "Listening",
        targetType: req.target_type,
        targetId: req.target_id,
        error: null,
      }));

      try {
        const audio = await apiFetch<AudioApiResponse>("/v1/audio", {
          method: "POST",
          body: JSON.stringify({
            target_type: req.target_type,
            target_id: req.target_id,
            voice_set: "default-3voice",
          }),
        });

        const startIdx = req.startChunkIdx ?? 0;
        const speed = stateRef.current.speed;

        setState((prev) => ({
          ...prev,
          audio,
          cached: Boolean(audio.cached),
          title: req.title ?? prev.title ?? "Audio briefing",
          targetType: req.target_type,
          targetId: req.target_id,
          currentChunkIndex: startIdx,
          error: null,
        }));

        if (audio.chunks.length > 0) {
          loadAndPlayChunk(audio, startIdx, speed);
        } else {
          setState((prev) => ({
            ...prev,
            status: "paused",
          }));
        }
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : "Could not start audio playback.";
        setState((prev) => ({
          ...prev,
          status: "error",
          error: msg,
        }));
      }
    },
    [loadAndPlayChunk],
  );

  const togglePlay = useCallback(() => {
    const el = ensureAudioElement();
    const current = stateRef.current;
    if (!el || !current.audio) return;

    if (current.status === "playing") {
      el.pause();
      setState((prev) => ({ ...prev, status: "paused" }));
    } else {
      if (!el.src) {
        loadAndPlayChunk(current.audio, current.currentChunkIndex, current.speed);
      } else {
        el.playbackRate = current.speed;
        void el.play().catch(() => {
          setState((prev) => ({ ...prev, status: "paused" }));
        });
      }
    }
  }, [ensureAudioElement, loadAndPlayChunk]);

  const pause = useCallback(() => {
    const el = audioRef.current;
    if (el) el.pause();
    setState((prev) =>
      prev.status === "playing" ? { ...prev, status: "paused" } : prev,
    );
  }, []);

  const stop = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
    }
    setState(INITIAL_STATE);
  }, []);

  const seekToChunk = useCallback(
    (chunkIndex: number) => {
      const current = stateRef.current;
      if (!current.audio) return;
      loadAndPlayChunk(current.audio, chunkIndex, current.speed);
    },
    [loadAndPlayChunk],
  );

  const seekRelative = useCallback(
    (seconds: number) => {
      const el = audioRef.current;
      const current = stateRef.current;
      if (!el || !current.audio) return;

      const targetTime = el.currentTime + seconds;
      if (targetTime < 0) {
        if (current.currentChunkIndex > 0) {
          loadAndPlayChunk(
            current.audio,
            current.currentChunkIndex - 1,
            current.speed,
          );
        } else {
          el.currentTime = 0;
        }
      } else if (
        Number.isFinite(el.duration) &&
        el.duration > 0 &&
        targetTime >= el.duration
      ) {
        if (current.currentChunkIndex + 1 < current.audio.chunks.length) {
          loadAndPlayChunk(
            current.audio,
            current.currentChunkIndex + 1,
            current.speed,
          );
        } else {
          el.currentTime = Math.max(0, el.duration - 0.1);
        }
      } else {
        el.currentTime = Math.max(0, targetTime);
      }
    },
    [loadAndPlayChunk],
  );

  const setSpeed = useCallback((rate: number) => {
    const clamped = Math.max(0.75, Math.min(2, rate));
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
    }
    setState((prev) => ({ ...prev, speed: clamped }));
  }, []);

  const jumpToPassage = useCallback(
    (passageId: string) => {
      const current = stateRef.current;
      if (current.audio) {
        const idx = current.audio.chunks.findIndex(
          (c) => c.ref_id === passageId,
        );
        if (idx >= 0) {
          loadAndPlayChunk(current.audio, idx, current.speed);
        }
      }
      if (typeof document !== "undefined") {
        const el = document.querySelector(
          `[data-passage-id="${passageId}"], [data-entry-id="${passageId}"]`,
        );
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    },
    [loadAndPlayChunk],
  );

  const activeChunk = state.audio?.chunks[state.currentChunkIndex] ?? null;
  const activePassageId =
    activeChunk?.ref_type === "passage" ? (activeChunk.ref_id ?? null) : null;
  const activeEntryId =
    activeChunk?.ref_type === "entry" ? (activeChunk.ref_id ?? null) : null;

  // Scroll active passage/entry gently into view when chunk changes while playing
  useEffect(() => {
    if (state.status !== "playing" || typeof document === "undefined") return;
    const refId = activeChunk?.ref_id;
    if (!refId) return;
    const target = document.querySelector(
      `[data-passage-id="${refId}"], [data-entry-id="${refId}"]`,
    );
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeChunk?.ref_id, state.currentChunkIndex, state.status]);

  // Wire navigator.mediaSession lock-screen / hardware media controls
  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      !state.audio
    ) {
      return;
    }

    try {
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: state.title || "Common Thread",
          artist: activeChunk?.speaker || "Common Thread (Synthetic voice)",
          album: "Common Thread",
        });
      }
      navigator.mediaSession.playbackState =
        state.status === "playing" ? "playing" : "paused";
      navigator.mediaSession.setActionHandler("play", () => togglePlay());
      navigator.mediaSession.setActionHandler("pause", () => pause());
      navigator.mediaSession.setActionHandler("seekbackward", () =>
        seekRelative(-15),
      );
      navigator.mediaSession.setActionHandler("seekforward", () =>
        seekRelative(30),
      );
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        if (stateRef.current.currentChunkIndex > 0) {
          seekToChunk(stateRef.current.currentChunkIndex - 1);
        }
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        const audio = stateRef.current.audio;
        if (audio && stateRef.current.currentChunkIndex + 1 < audio.chunks.length) {
          seekToChunk(stateRef.current.currentChunkIndex + 1);
        }
      });
    } catch {
      // Ignore partial browser MediaSession support
    }
  }, [
    state.audio,
    state.title,
    state.status,
    activeChunk?.speaker,
    togglePlay,
    pause,
    seekRelative,
    seekToChunk,
  ]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      state,
      playTarget,
      togglePlay,
      pause,
      stop,
      seekRelative,
      seekToChunk,
      setSpeed,
      jumpToPassage,
      activePassageId,
      activeEntryId,
    }),
    [
      state,
      playTarget,
      togglePlay,
      pause,
      stop,
      seekRelative,
      seekToChunk,
      setSpeed,
      jumpToPassage,
      activePassageId,
      activeEntryId,
    ],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
    </AudioPlayerContext.Provider>
  );
}

const FALLBACK_AUDIO: AudioPlayerContextValue = {
  state: INITIAL_STATE,
  playTarget: async () => {},
  togglePlay: () => {},
  pause: () => {},
  stop: () => {},
  seekRelative: () => {},
  seekToChunk: () => {},
  setSpeed: () => {},
  jumpToPassage: () => {},
  activePassageId: null,
  activeEntryId: null,
};

export function useAudioPlayer(): AudioPlayerContextValue {
  return useContext(AudioPlayerContext) ?? FALLBACK_AUDIO;
}
