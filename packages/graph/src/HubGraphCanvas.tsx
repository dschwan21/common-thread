"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  formatMatchCountLabel,
  renderHubGraphCanvas2D,
} from "./canvasRenderer.js";
import {
  clamp,
  computeFitViewport,
  hitTestCompareEdge,
  hitTestGraphNode,
  screenToWorld,
  shouldShowThreadLabel,
} from "./geometry.js";
import { computeRadialHubLayout } from "./layout.js";
import {
  generateStarfield,
  GRAPH_PALETTES,
  resolveSubjectColor,
  resolveSubjectDashPattern,
} from "./palette.js";
import type {
  GraphViewport,
  HubGraphCanvasProps,
  Point2D,
  RadialGraphNode,
  RadialThreadNode,
  SavedNodePositions,
} from "./types.js";

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}

/**
 * Compute an SVG arc path for a segment of a circle (used for multi-subject split rings).
 */
function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const x1 = cx + Math.cos(startAngle) * r;
  const y1 = cy + Math.sin(startAngle) * r;
  const x2 = cx + Math.cos(endAngle) * r;
  const y2 = cy + Math.sin(endAngle) * r;
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Dual-renderer radial Hub Graph Canvas (`< 150` nodes -> accessible SVG; `>= 150` nodes -> 60fps HTML5 Canvas 2D).
 * Supports pan, zoom, pinch, edit-mode node dragging, subject fold/unfold, child hub double-ring portals,
 * dotted compare links, search topic-scan amber glow, keyboard navigation, and optional minimap.
 */
export function HubGraphCanvas({
  graph,
  layout: externalLayout,
  selectedThreadId = null,
  currentThreadId = null,
  foldedSubjectIds,
  searchMatches,
  savedPositions,
  editable = false,
  theme = "dark",
  rendererMode,
  showMinimap,
  width: explicitWidth,
  height: explicitHeight,
  className,
  onSelectThread,
  onOpenThread,
  onToggleSubjectFold,
  onOpenChildHub,
  onSelectCompareLink,
  onNodePositionChange,
}: HubGraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number }>({
    width: explicitWidth ?? 960,
    height: explicitHeight ?? 640,
  });

  // Track local drag overrides while user drags a node in edit mode
  const [dragPositions, setDragPositions] = useState<SavedNodePositions>({});
  const mergedSavedPositions = useMemo<SavedNodePositions>(() => {
    return {
      ...(savedPositions ?? {}),
      ...dragPositions,
    };
  }, [savedPositions, dragPositions]);

  // Reset transient drag overrides when hub changes
  useEffect(() => {
    setDragPositions({});
  }, [graph.hub.id]);

  // Observe container size when explicit width/height are omitted
  useEffect(() => {
    if (explicitWidth !== undefined && explicitHeight !== undefined) {
      setMeasuredSize({ width: explicitWidth, height: explicitHeight });
      return;
    }
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setMeasuredSize({
          width: explicitWidth ?? Math.round(rect.width),
          height: explicitHeight ?? Math.round(rect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [explicitWidth, explicitHeight]);

  const width = explicitWidth ?? measuredSize.width;
  const height = explicitHeight ?? measuredSize.height;

  // Deterministic radial layout
  const layout = useMemo(() => {
    if (externalLayout && Object.keys(dragPositions).length === 0) {
      return externalLayout;
    }
    return computeRadialHubLayout(graph, {
      foldedSubjectIds,
      savedPositions: mergedSavedPositions,
    });
  }, [externalLayout, dragPositions, graph, foldedSubjectIds, mergedSavedPositions]);

  const activeRenderer = rendererMode ?? layout.recommendedRenderer;
  const displayMinimap =
    showMinimap ?? (activeRenderer === "canvas" || layout.visibleNodeCount >= 40);
  const palette = GRAPH_PALETTES[theme];

  const stars = useMemo(
    () => generateStarfield(graph.hub.id, activeRenderer === "canvas" ? 84 : 64),
    [graph.hub.id, activeRenderer]
  );

  // Camera / viewport state
  const [viewport, setViewport] = useState<GraphViewport>(() =>
    computeFitViewport(layout.bounds, width, height)
  );
  const viewportRef = useRef<GraphViewport>(viewport);
  viewportRef.current = viewport;

  // Re-fit automatically when switching hubs
  const lastHubIdRef = useRef<string>(graph.hub.id);
  useEffect(() => {
    if (lastHubIdRef.current !== graph.hub.id) {
      lastHubIdRef.current = graph.hub.id;
      setViewport(computeFitViewport(layout.bounds, width, height));
    }
  }, [graph.hub.id, layout.bounds, width, height]);

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);

  // Interaction refs (pan / node drag / pinch)
  const interactionRef = useRef<{
    mode: "none" | "pan" | "drag-node";
    pointerId: number | null;
    startScreenX: number;
    startScreenY: number;
    startViewportX: number;
    startViewportY: number;
    dragNodeId: string | null;
    moved: boolean;
    captured: boolean;
  }>({
    mode: "none",
    pointerId: null,
    startScreenX: 0,
    startScreenY: 0,
    startViewportX: 0,
    startViewportY: 0,
    dragNodeId: null,
    moved: false,
    captured: false,
  });

  // Track active touch points for pinch-to-zoom
  const touchPointsRef = useRef<Map<number, Point2D>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);

  // Search state helpers
  const hasSearch =
    searchMatches !== undefined && Object.keys(searchMatches).length > 0;

  const brightSubjectIds = useMemo(() => {
    const set = new Set<string>();
    if (!hasSearch || !searchMatches) return set;
    for (const t of layout.threads) {
      if ((searchMatches[t.id] ?? 0) > 0) {
        for (const sid of t.subject_ids) set.add(sid);
      }
    }
    return set;
  }, [hasSearch, searchMatches, layout.threads]);

  // Flat ordered list of interactive nodes for keyboard cycling (Acceptance Test J2)
  const focusableNodes = useMemo<RadialGraphNode[]>(() => {
    return [layout.hub, ...layout.subjects, ...layout.portals, ...layout.threads];
  }, [layout.hub, layout.subjects, layout.portals, layout.threads]);

  const activateNode = useCallback(
    (node: RadialGraphNode, isDoubleClick: boolean) => {
      if (node.kind === "thread") {
        if (isDoubleClick) {
          onOpenThread?.(node.node);
        } else {
          onSelectThread?.(node.node);
        }
      } else if (node.kind === "subject") {
        onToggleSubjectFold?.(node.id);
      } else if (node.kind === "portal") {
        onOpenChildHub?.(node.portal);
      } else if (node.kind === "hub") {
        onSelectThread?.(null);
      }
    },
    [onOpenChildHub, onOpenThread, onSelectThread, onToggleSubjectFold]
  );

  // Zoom controls
  const zoomBy = useCallback(
    (factor: number, anchorScreenX?: number, anchorScreenY?: number) => {
      setViewport((prev) => {
        const nextZoom = clamp(prev.zoom * factor, 0.18, 3.2);
        if (nextZoom === prev.zoom) return prev;
        const ax = anchorScreenX ?? width * 0.5;
        const ay = anchorScreenY ?? height * 0.5;
        const worldX = (ax - (width * 0.5 + prev.x)) / prev.zoom;
        const worldY = (ay - (height * 0.5 + prev.y)) / prev.zoom;
        return {
          zoom: nextZoom,
          x: ax - width * 0.5 - worldX * nextZoom,
          y: ay - height * 0.5 - worldY * nextZoom,
        };
      });
    },
    [width, height]
  );

  const resetViewport = useCallback(() => {
    setViewport(computeFitViewport(layout.bounds, width, height));
  }, [layout.bounds, width, height]);

  // Non-passive native wheel listener so preventDefault() never triggers Chromium passive warnings
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomBy(factor, sx, sy);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  // Pointer pan / drag / pinch
  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;

      if (event.pointerType === "touch") {
        touchPointsRef.current.set(event.pointerId, { x: sx, y: sy });
        if (touchPointsRef.current.size === 2) {
          const pts = Array.from(touchPointsRef.current.values());
          const dist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);
          pinchStartRef.current = { dist: Math.max(1, dist), zoom: viewportRef.current.zoom };
          interactionRef.current.mode = "none";
          return;
        }
      }

      const world = screenToWorld(sx, sy, viewportRef.current, width, height);
      const hitNode = hitTestGraphNode(world.x, world.y, layout);

      if (editable && hitNode) {
        interactionRef.current = {
          mode: "drag-node",
          pointerId: event.pointerId,
          startScreenX: sx,
          startScreenY: sy,
          startViewportX: viewportRef.current.x,
          startViewportY: viewportRef.current.y,
          dragNodeId: hitNode.id,
          moved: false,
          captured: false,
        };
      } else {
        interactionRef.current = {
          mode: "pan",
          pointerId: event.pointerId,
          startScreenX: sx,
          startScreenY: sy,
          startViewportX: viewportRef.current.x,
          startViewportY: viewportRef.current.y,
          dragNodeId: null,
          moved: false,
          captured: false,
        };
      }
    },
    [editable, layout, width, height]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;

      // Two-finger pinch zoom
      if (event.pointerType === "touch" && touchPointsRef.current.has(event.pointerId)) {
        touchPointsRef.current.set(event.pointerId, { x: sx, y: sy });
        if (touchPointsRef.current.size === 2 && pinchStartRef.current) {
          const pts = Array.from(touchPointsRef.current.values());
          const dist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);
          const nextZoom = clamp(
            pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist),
            0.18,
            3.2
          );
          setViewport((prev) => ({ ...prev, zoom: nextZoom }));
          return;
        }
      }

      const inter = interactionRef.current;
      if (inter.mode === "pan" && inter.pointerId === event.pointerId) {
        const dx = sx - inter.startScreenX;
        const dy = sy - inter.startScreenY;
        if (!inter.moved && Math.hypot(dx, dy) > 3) {
          inter.moved = true;
          if (!inter.captured) {
            inter.captured = true;
            try {
              event.currentTarget.setPointerCapture?.(event.pointerId);
            } catch {
              // ignore if pointer already ended
            }
          }
        }
        if (inter.moved) {
          setViewport((prev) => ({
            ...prev,
            x: inter.startViewportX + dx,
            y: inter.startViewportY + dy,
          }));
        }
        return;
      }

      if (inter.mode === "drag-node" && inter.pointerId === event.pointerId && inter.dragNodeId) {
        const dx = sx - inter.startScreenX;
        const dy = sy - inter.startScreenY;
        if (!inter.moved && Math.hypot(dx, dy) > 3) {
          inter.moved = true;
          if (!inter.captured) {
            inter.captured = true;
            try {
              event.currentTarget.setPointerCapture?.(event.pointerId);
            } catch {
              // ignore if pointer already ended
            }
          }
        }
        if (inter.moved) {
          const world = screenToWorld(sx, sy, viewportRef.current, width, height);
          const snapped = {
            x: Math.round(world.x * 10) / 10,
            y: Math.round(world.y * 10) / 10,
          };
          const draggedId = inter.dragNodeId;
          setDragPositions((prev) => ({ ...prev, [draggedId]: snapped }));
        }
        return;
      }

      // Hover hit-test in canvas mode
      if (activeRenderer === "canvas") {
        const world = screenToWorld(sx, sy, viewportRef.current, width, height);
        const hit = hitTestGraphNode(world.x, world.y, layout);
        setHoveredNodeId((prev) => (prev === (hit?.id ?? null) ? prev : hit?.id ?? null));
      }
    },
    [activeRenderer, layout, width, height]
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "touch") {
        touchPointsRef.current.delete(event.pointerId);
        if (touchPointsRef.current.size < 2) pinchStartRef.current = null;
      }

      const inter = interactionRef.current;
      const wasMoved = inter.moved;
      const wasCaptured = inter.captured;
      const draggedId = inter.dragNodeId;
      const mode = inter.mode;

      interactionRef.current.mode = "none";
      interactionRef.current.pointerId = null;
      interactionRef.current.dragNodeId = null;
      interactionRef.current.moved = false;
      interactionRef.current.captured = false;

      if (wasCaptured) {
        try {
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        } catch {
          // ignore if capture was already released
        }
      }

      if (mode === "drag-node" && draggedId && wasMoved) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          const world = screenToWorld(
            event.clientX - rect.left,
            event.clientY - rect.top,
            viewportRef.current,
            width,
            height
          );
          onNodePositionChange?.(draggedId, {
            x: Math.round(world.x * 10) / 10,
            y: Math.round(world.y * 10) / 10,
          });
        }
        return;
      }

      // Click hit-testing in Canvas mode (or background click in SVG mode)
      if (!wasMoved) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        const world = screenToWorld(sx, sy, viewportRef.current, width, height);
        const hit = hitTestGraphNode(world.x, world.y, layout);

        if (activeRenderer === "canvas") {
          if (hit) {
            setFocusedNodeId(hit.id);
            activateNode(hit, false);
          } else {
            const compareHit = hitTestCompareEdge(world.x, world.y, layout);
            if (compareHit?.crossLink) {
              onSelectCompareLink?.(compareHit.crossLink);
            } else {
              onSelectThread?.(null);
            }
          }
        } else if (!hit) {
          const compareHit = hitTestCompareEdge(world.x, world.y, layout);
          if (!compareHit) {
            onSelectThread?.(null);
          }
        }
      }
    },
    [
      activeRenderer,
      activateNode,
      layout,
      onNodePositionChange,
      onSelectCompareLink,
      onSelectThread,
      width,
      height,
    ]
  );

  const handleCanvasDoubleClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (activeRenderer !== "canvas") return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const world = screenToWorld(
        event.clientX - rect.left,
        event.clientY - rect.top,
        viewportRef.current,
        width,
        height
      );
      const hit = hitTestGraphNode(world.x, world.y, layout);
      if (hit) {
        activateNode(hit, true);
      }
    },
    [activeRenderer, activateNode, layout, width, height]
  );

  // Keyboard navigation (Acceptance Test J2: Tab / Arrow keys / Enter / Escape)
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (focusableNodes.length === 0) return;

      if (event.key === "Escape") {
        event.preventDefault();
        setFocusedNodeId(null);
        onSelectThread?.(null);
        return;
      }

      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(1.18);
        return;
      }

      if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomBy(1 / 1.18);
        return;
      }

      if (event.key === "0") {
        event.preventDefault();
        resetViewport();
        return;
      }

      const currentIdx = focusableNodes.findIndex(
        (n) => n.id === (focusedNodeId ?? selectedThreadId)
      );

      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        const nextIdx = (currentIdx + 1) % focusableNodes.length;
        const nextNode = focusableNodes[nextIdx]!;
        setFocusedNodeId(nextNode.id);
        if (nextNode.kind === "thread") {
          onSelectThread?.(nextNode.node);
        }
        return;
      }

      if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        const prevIdx =
          currentIdx <= 0 ? focusableNodes.length - 1 : currentIdx - 1;
        const prevNode = focusableNodes[prevIdx]!;
        setFocusedNodeId(prevNode.id);
        if (prevNode.kind === "thread") {
          onSelectThread?.(prevNode.node);
        }
        return;
      }

      if (event.key === "Enter" || event.key === " ") {
        const active =
          focusableNodes.find((n) => n.id === focusedNodeId) ??
          (selectedThreadId
            ? layout.threads.find((t) => t.id === selectedThreadId)
            : undefined);
        if (active) {
          event.preventDefault();
          if (active.kind === "thread") {
            onOpenThread?.(active.node);
          } else {
            activateNode(active, true);
          }
        }
      }
    },
    [
      focusableNodes,
      focusedNodeId,
      selectedThreadId,
      layout.threads,
      onSelectThread,
      onOpenThread,
      activateNode,
      zoomBy,
      resetViewport,
    ]
  );

  // Canvas 2D requestAnimationFrame render loop (only redraws on state changes)
  useEffect(() => {
    if (activeRenderer !== "canvas") return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    rafId = window.requestAnimationFrame(() => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.floor(width * dpr));
      const targetH = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderHubGraphCanvas2D(ctx, {
        layout,
        viewport,
        width,
        height,
        theme,
        stars,
        selectedThreadId,
        currentThreadId,
        hoveredNodeId,
        focusedNodeId,
        searchMatches,
        reducedMotion,
      });
    });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    activeRenderer,
    layout,
    viewport,
    width,
    height,
    theme,
    stars,
    selectedThreadId,
    currentThreadId,
    hoveredNodeId,
    focusedNodeId,
    searchMatches,
    reducedMotion,
  ]);

  // Minimap click-to-pan handler
  const handleMinimapClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      event.stopPropagation();
      const rect = event.currentTarget.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const worldX = layout.bounds.minX + (mx / rect.width) * layout.bounds.width;
      const worldY = layout.bounds.minY + (my / rect.height) * layout.bounds.height;
      setViewport((prev) => ({
        ...prev,
        x: -worldX * prev.zoom,
        y: -worldY * prev.zoom,
      }));
    },
    [layout.bounds]
  );

  const transitionStyle = reducedMotion ? "none" : "opacity 150ms ease, transform 150ms ease";

  const renderSvgThreadNode = (thread: RadialThreadNode) => {
    const matchCount = searchMatches?.[thread.id] ?? 0;
    const isMatched = hasSearch && matchCount > 0;
    const isDimmed = hasSearch && !isMatched;
    const isSelected = selectedThreadId === thread.id;
    const isCurrent = currentThreadId === thread.id;
    const isHovered = hoveredNodeId === thread.id || focusedNodeId === thread.id;
    const primaryColor = resolveSubjectColor(thread.color_tokens[0], theme);
    const showLabel = shouldShowThreadLabel(
      thread,
      viewport.zoom,
      layout.threads.length,
      {
        selected: isSelected,
        hovered: isHovered,
        current: isCurrent,
        searchMatched: isMatched,
      }
    );

    const ariaParts = [
      `Thread: ${thread.title}`,
      `${thread.entry_count} ${thread.entry_count === 1 ? "entry" : "entries"}`,
    ];
    if (thread.isDraft) ariaParts.push("draft");
    if (isMatched) ariaParts.push(formatMatchCountLabel(matchCount));

    return (
      <g
        key={thread.id}
        transform={`translate(${thread.x.toFixed(2)}, ${thread.y.toFixed(2)})`}
        opacity={isDimmed ? 0.26 : 1}
        role="button"
        tabIndex={0}
        aria-label={ariaParts.join(", ")}
        aria-pressed={isSelected}
        data-node-kind="thread"
        data-node-id={thread.id}
        data-draft={thread.isDraft ? "true" : "false"}
        data-selected={isSelected ? "true" : "false"}
        data-matched={isMatched ? "true" : "false"}
        style={{ cursor: editable ? "grab" : "pointer", transition: transitionStyle }}
        onMouseEnter={() => setHoveredNodeId(thread.id)}
        onMouseLeave={() => setHoveredNodeId((prev) => (prev === thread.id ? null : prev))}
        onFocus={() => setFocusedNodeId(thread.id)}
        onClick={(e) => {
          e.stopPropagation();
          setFocusedNodeId(thread.id);
          onSelectThread?.(thread.node);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onOpenThread?.(thread.node);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            if (isSelected) onOpenThread?.(thread.node);
            else onSelectThread?.(thread.node);
          }
        }}
      >
        {/* Amber glow for Search Topic Scan matches (D1) */}
        {isMatched && (
          <circle
            r={thread.radius + 9}
            fill={palette.matchGlowAlpha}
            pointerEvents="none"
          />
        )}

        {/* Selected / hovered dashed outer ring */}
        {(isSelected || isHovered) && (
          <circle
            r={thread.radius + 5.5}
            fill="none"
            stroke={isMatched ? palette.matchGlow : palette.selectionRing}
            strokeWidth={isSelected ? 1.8 : 1.2}
            strokeDasharray="4 3"
            pointerEvents="none"
          />
        )}

        {/* Core thread node fill */}
        <circle
          r={thread.radius}
          fill={isCurrent ? palette.currentThreadFill : palette.hubFill}
          stroke={
            thread.color_tokens.length >= 2
              ? "none"
              : isMatched
                ? palette.matchGlow
                : primaryColor
          }
          strokeWidth={2.2}
          strokeDasharray={thread.isDraft ? "4 3" : undefined}
        />

        {/* Multi-subject split-color ring */}
        {thread.color_tokens.length >= 2 &&
          thread.color_tokens.map((tok, idx) => {
            const seg = (Math.PI * 2) / thread.color_tokens.length;
            const start = -Math.PI / 2 + idx * seg;
            const end = start + seg;
            return (
              <path
                key={`${thread.id}-arc-${idx}`}
                d={describeArc(0, 0, thread.radius, start, end)}
                fill="none"
                stroke={isMatched ? palette.matchGlow : resolveSubjectColor(tok, theme)}
                strokeWidth={2.7}
                strokeDasharray={thread.isDraft ? "4 3" : undefined}
                pointerEvents="none"
              />
            );
          })}

        {/* Entry count inside node */}
        {thread.radius >= 12 && (
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={9.5}
            fontWeight={600}
            fontFamily="'Fira Sans', system-ui, sans-serif"
            fill={isCurrent ? palette.currentThreadInk : palette.inkMuted}
            pointerEvents="none"
          >
            {thread.entry_count}
          </text>
        )}

        {/* Halo-stroked title label */}
        {showLabel && (
          <text
            y={thread.radius + 14}
            textAnchor="middle"
            fontSize={11}
            fontWeight={600}
            fontFamily="'Fira Sans', system-ui, sans-serif"
            fill={isMatched ? palette.matchGlow : palette.ink}
            stroke={palette.labelHalo}
            strokeWidth={3.5}
            paintOrder="stroke"
            pointerEvents="none"
          >
            {truncateLabel(thread.title, 26)}
          </text>
        )}

        {/* Search match count pill ("9 matches") */}
        {isMatched && (
          <g transform={`translate(0, ${-(thread.radius + 16)})`} pointerEvents="none">
            <rect
              x={-36}
              y={-9}
              width={72}
              height={18}
              rx={9}
              fill={palette.matchPillBg}
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={9.5}
              fontWeight={700}
              fontFamily="'Fira Sans', system-ui, sans-serif"
              fill={palette.matchPillInk}
            >
              {formatMatchCountLabel(matchCount)}
            </text>
          </g>
        )}
      </g>
    );
  };

  // Minimap viewport indicator math
  const minimapW = 148;
  const minimapH = 104;
  const viewTopLeft = screenToWorld(0, 0, viewport, width, height);
  const viewBotRight = screenToWorld(width, height, viewport, width, height);
  const mmRectX =
    ((viewTopLeft.x - layout.bounds.minX) / layout.bounds.width) * minimapW;
  const mmRectY =
    ((viewTopLeft.y - layout.bounds.minY) / layout.bounds.height) * minimapH;
  const mmRectW =
    ((viewBotRight.x - viewTopLeft.x) / layout.bounds.width) * minimapW;
  const mmRectH =
    ((viewBotRight.y - viewTopLeft.y) / layout.bounds.height) * minimapH;

  return (
    <div
      ref={containerRef}
      className={className}
      data-testid="hub-graph-canvas"
      data-renderer={activeRenderer}
      data-visible-nodes={layout.visibleNodeCount}
      data-theme={theme}
      tabIndex={0}
      aria-label={`Hub graph for ${graph.hub.title}, ${layout.subjects.length} subjects, ${layout.threads.length} threads`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={handleCanvasDoubleClick}
      onKeyDown={handleKeyDown}
      style={{
        position: "relative",
        width: explicitWidth ? `${explicitWidth}px` : "100%",
        height: explicitHeight ? `${explicitHeight}px` : "100%",
        minHeight: "420px",
        overflow: "hidden",
        background: palette.surfaceBgCss,
        color: palette.ink,
        userSelect: "none",
        touchAction: "none",
        outline: "none",
        fontFamily: "'Fira Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {activeRenderer === "svg" ? (
        <svg
          role="application"
          aria-label={`Radial hub graph: ${graph.hub.title}`}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{ display: "block", width: "100%", height: "100%" }}
        >
          {/* Sparse deterministic starfield (8%–30% opacity) */}
          {theme === "dark" && (
            <g aria-hidden="true">
              {stars.map((star, idx) => (
                <circle
                  key={`star-${idx}`}
                  cx={(star.x * width).toFixed(1)}
                  cy={(star.y * height).toFixed(1)}
                  r={star.r.toFixed(2)}
                  fill="#EAF0FA"
                  opacity={star.opacity.toFixed(3)}
                />
              ))}
            </g>
          )}

          {/* World camera group */}
          <g
            transform={`translate(${(width * 0.5 + viewport.x).toFixed(2)}, ${(height * 0.5 + viewport.y).toFixed(2)}) scale(${viewport.zoom.toFixed(4)})`}
          >
            {/* Faint concentric orbit rings */}
            <g aria-hidden="true">
              {layout.orbitRings.map((ring) => (
                <circle
                  key={`orbit-${ring.kind}`}
                  cx={layout.hub.x}
                  cy={layout.hub.y}
                  r={ring.radius}
                  fill="none"
                  stroke={palette.orbitRing}
                  strokeWidth={ring.kind === "ring1" ? 1.2 : 1}
                  strokeDasharray={ring.kind === "outer" ? "4 8" : undefined}
                />
              ))}
            </g>

            {/* Edges */}
            <g>
              {layout.edges.map((edge) => {
                let opacity = 1;
                if (hasSearch && searchMatches) {
                  if (edge.kind === "subject_membership") {
                    opacity = (searchMatches[edge.to_id] ?? 0) > 0 ? 0.92 : 0.2;
                  } else if (edge.kind === "hub_to_subject") {
                    opacity = brightSubjectIds.has(edge.to_id) ? 0.65 : 0.18;
                  } else if (edge.kind === "cross_compare") {
                    const mFrom = (searchMatches[edge.from_id] ?? 0) > 0;
                    const mTo = (searchMatches[edge.to_id] ?? 0) > 0;
                    opacity = mFrom || mTo ? 0.9 : 0.2;
                  } else {
                    opacity = 0.22;
                  }
                }

                const d = `M ${edge.x1.toFixed(2)} ${edge.y1.toFixed(2)} Q ${edge.cx.toFixed(2)} ${edge.cy.toFixed(2)} ${edge.x2.toFixed(2)} ${edge.y2.toFixed(2)}`;

                if (edge.kind === "cross_compare") {
                  return (
                    <g
                      key={edge.id}
                      data-edge-kind="cross_compare"
                      data-from-id={edge.from_id}
                      data-to-id={edge.to_id}
                      opacity={opacity}
                      style={{
                        cursor: onSelectCompareLink ? "pointer" : "default",
                        transition: transitionStyle,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (edge.crossLink) onSelectCompareLink?.(edge.crossLink);
                      }}
                    >
                      <path
                        d={d}
                        fill="none"
                        stroke={palette.compareStroke}
                        strokeWidth={1.8}
                        strokeDasharray="3 5"
                      />
                      {/* Subtle compare diamond marker */}
                      <g transform={`translate(${edge.midX.toFixed(2)}, ${edge.midY.toFixed(2)})`}>
                        <title>{edge.label ?? "Compare link"}</title>
                        <rect
                          x={-4.5}
                          y={-4.5}
                          width={9}
                          height={9}
                          transform="rotate(45)"
                          fill={palette.compareMarkerFill}
                          stroke={palette.compareStroke}
                          strokeWidth={1.5}
                        />
                      </g>
                    </g>
                  );
                }

                const stroke =
                  edge.kind === "child_portal"
                    ? palette.portalOuterStroke
                    : resolveSubjectColor(edge.color_token, theme);

                const baseAlpha =
                  edge.kind === "hub_to_subject"
                    ? 0.28
                    : edge.kind === "child_portal"
                      ? 0.44
                      : edge.isDashed
                        ? 0.45
                        : 0.56;

                return (
                  <path
                    key={edge.id}
                    d={d}
                    data-edge-kind={edge.kind}
                    data-curve-sign={edge.curveSign}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={edge.kind === "hub_to_subject" ? 1.4 : 1.65}
                    strokeOpacity={opacity * baseAlpha}
                    strokeDasharray={
                      edge.kind === "child_portal"
                        ? "5 5"
                        : edge.isDashed
                          ? "4 4"
                          : undefined
                    }
                    style={{ transition: transitionStyle }}
                  />
                );
              })}
            </g>

            {/* Center Hub Node */}
            <g
              transform={`translate(${layout.hub.x.toFixed(2)}, ${layout.hub.y.toFixed(2)})`}
              opacity={hasSearch ? 0.85 : 1}
              role="button"
              tabIndex={0}
              aria-label={`Hub: ${layout.hub.title}`}
              data-node-kind="hub"
              data-node-id={layout.hub.id}
              style={{ cursor: editable ? "grab" : "default", transition: transitionStyle }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectThread?.(null);
              }}
            >
              <circle
                r={layout.hub.radius + 7}
                fill={palette.hubGlow}
                pointerEvents="none"
              />
              <circle
                r={layout.hub.radius}
                fill={palette.hubFill}
                stroke={palette.hubStroke}
                strokeWidth={2.2}
              />
              <text
                y={layout.hub.radius + 16}
                textAnchor="middle"
                fontSize={13}
                fontWeight={700}
                fontFamily="'Fira Sans', system-ui, sans-serif"
                fill={palette.ink}
                stroke={palette.labelHalo}
                strokeWidth={4}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {truncateLabel(layout.hub.title, 28)}
              </text>
            </g>

            {/* Ring 1: Subjects */}
            {layout.subjects.map((subject) => {
              const color = resolveSubjectColor(subject.color_token, theme);
              const dash = resolveSubjectDashPattern(subject.subjectIndex);
              const isBright = !hasSearch || brightSubjectIds.has(subject.id);
              const isHovered =
                hoveredNodeId === subject.id || focusedNodeId === subject.id;

              return (
                <g
                  key={subject.id}
                  transform={`translate(${subject.x.toFixed(2)}, ${subject.y.toFixed(2)})`}
                  opacity={isBright ? 1 : 0.28}
                  role="button"
                  tabIndex={0}
                  aria-label={`Subject: ${subject.title}, ${subject.threadCount} threads${subject.folded ? ", folded" : ""}`}
                  aria-expanded={!subject.folded}
                  data-node-kind="subject"
                  data-node-id={subject.id}
                  data-folded={subject.folded ? "true" : "false"}
                  style={{ cursor: editable ? "grab" : "pointer", transition: transitionStyle }}
                  onMouseEnter={() => setHoveredNodeId(subject.id)}
                  onMouseLeave={() =>
                    setHoveredNodeId((prev) => (prev === subject.id ? null : prev))
                  }
                  onFocus={() => setFocusedNodeId(subject.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSubjectFold?.(subject.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      onToggleSubjectFold?.(subject.id);
                    }
                  }}
                >
                  <circle
                    r={subject.radius + (isHovered ? 7 : 4)}
                    fill={color}
                    fillOpacity={isHovered ? 0.24 : 0.14}
                    pointerEvents="none"
                  />
                  <circle
                    r={subject.radius}
                    fill={subject.folded ? color : palette.hubFill}
                    stroke={color}
                    strokeWidth={isHovered ? 3 : 2.4}
                    strokeDasharray={dash ? dash.join(" ") : undefined}
                  />
                  {/* Folded subject renders thread count cleanly inside the circle (A3) */}
                  {subject.folded ? (
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={12}
                      fontWeight={700}
                      fontFamily="'Fira Sans', system-ui, sans-serif"
                      fill={theme === "dark" ? "#0B101B" : "#FFFFFF"}
                      pointerEvents="none"
                    >
                      {subject.threadCount}
                    </text>
                  ) : (
                    <circle r={4} fill={color} pointerEvents="none" />
                  )}
                  <text
                    y={subject.radius + 15}
                    textAnchor="middle"
                    fontSize={12}
                    fontWeight={700}
                    fontFamily="'Fira Sans', system-ui, sans-serif"
                    fill={palette.ink}
                    stroke={palette.labelHalo}
                    strokeWidth={3.5}
                    paintOrder="stroke"
                    pointerEvents="none"
                  >
                    {truncateLabel(subject.title, 22)}
                  </text>
                </g>
              );
            })}

            {/* Ring 1: Child Hub Double-Ring Portals (FIX #1) */}
            {layout.portals.map((portal) => {
              const isHovered =
                hoveredNodeId === portal.id || focusedNodeId === portal.id;
              return (
                <g
                  key={portal.id}
                  transform={`translate(${portal.x.toFixed(2)}, ${portal.y.toFixed(2)})`}
                  opacity={hasSearch ? 0.3 : 1}
                  role="button"
                  tabIndex={0}
                  aria-label={`Child hub portal: ${portal.title}, ${portal.thread_count} threads`}
                  data-node-kind="portal"
                  data-node-id={portal.id}
                  style={{ cursor: editable ? "grab" : "pointer", transition: transitionStyle }}
                  onMouseEnter={() => setHoveredNodeId(portal.id)}
                  onMouseLeave={() =>
                    setHoveredNodeId((prev) => (prev === portal.id ? null : prev))
                  }
                  onFocus={() => setFocusedNodeId(portal.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChildHub?.(portal.portal);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      onOpenChildHub?.(portal.portal);
                    }
                  }}
                >
                  {/* Outer portal ring */}
                  <circle
                    r={portal.radius}
                    fill={palette.portalFill}
                    stroke={palette.portalOuterStroke}
                    strokeWidth={isHovered ? 2.6 : 2}
                  />
                  {/* Inner portal ring */}
                  <circle
                    r={portal.innerRadius}
                    fill="none"
                    stroke={palette.portalInnerStroke}
                    strokeWidth={1.4}
                    pointerEvents="none"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={11}
                    fontWeight={700}
                    fill={palette.portalOuterStroke}
                    pointerEvents="none"
                  >
                    ↗
                  </text>
                  <text
                    y={portal.radius + 15}
                    textAnchor="middle"
                    fontSize={11.5}
                    fontWeight={600}
                    fontFamily="'Fira Sans', system-ui, sans-serif"
                    fill={palette.ink}
                    stroke={palette.labelHalo}
                    strokeWidth={3.5}
                    paintOrder="stroke"
                    pointerEvents="none"
                  >
                    {truncateLabel(portal.title, 24)}
                  </text>
                </g>
              );
            })}

            {/* Ring 2+: Threads */}
            {layout.threads.map(renderSvgThreadNode)}
          </g>
        </svg>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            style={{
              display: "block",
              width: "100%",
              height: "100%",
              cursor:
                hoveredNodeId !== null
                  ? editable
                    ? "grab"
                    : "pointer"
                  : "grab",
            }}
          />
          {/* Hidden accessible keyboard navigation overlay for Canvas 2D mode (A4 + J2) */}
          <div
            role="application"
            aria-label={`Interactive hub graph for ${graph.hub.title} (${layout.visibleNodeCount} nodes, Canvas mode)`}
            style={{
              position: "absolute",
              width: "1px",
              height: "1px",
              overflow: "hidden",
              clip: "rect(0 0 0 0)",
              whiteSpace: "nowrap",
            }}
          >
            {focusableNodes.map((node) => {
              const label =
                node.kind === "hub"
                  ? `Hub: ${node.title}`
                  : node.kind === "subject"
                    ? `Subject: ${node.title}, ${node.threadCount} threads${node.folded ? ", folded" : ""}`
                    : node.kind === "portal"
                      ? `Child hub portal: ${node.title}, ${node.thread_count} threads`
                      : `Thread: ${node.title}, ${node.entry_count} entries${node.isDraft ? ", draft" : ""}`;
              return (
                <button
                  key={`a11y-${node.id}`}
                  type="button"
                  onFocus={() => setFocusedNodeId(node.id)}
                  onClick={() => activateNode(node, node.kind === "thread" && selectedThreadId === node.id)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Zoom & Reset Controls */}
      <div
        role="toolbar"
        aria-label="Graph zoom controls"
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          top: "14px",
          right: "14px",
          display: "flex",
          gap: "6px",
          padding: "5px",
          borderRadius: "10px",
          background: palette.panelBg,
          border: `1px solid ${palette.panelBorder}`,
          backdropFilter: "blur(12px)",
        }}
      >
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => zoomBy(1.22)}
          style={{
            width: "30px",
            height: "30px",
            borderRadius: "7px",
            border: `1px solid ${palette.panelBorder}`,
            background: "transparent",
            color: palette.ink,
            fontWeight: 700,
            fontSize: "15px",
            cursor: "pointer",
          }}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => zoomBy(1 / 1.22)}
          style={{
            width: "30px",
            height: "30px",
            borderRadius: "7px",
            border: `1px solid ${palette.panelBorder}`,
            background: "transparent",
            color: palette.ink,
            fontWeight: 700,
            fontSize: "15px",
            cursor: "pointer",
          }}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Reset zoom and pan"
          onClick={resetViewport}
          style={{
            height: "30px",
            padding: "0 10px",
            borderRadius: "7px",
            border: `1px solid ${palette.panelBorder}`,
            background: "transparent",
            color: palette.ink,
            fontWeight: 600,
            fontSize: "12px",
            cursor: "pointer",
          }}
        >
          Reset
        </button>
      </div>

      {/* Optional Interactive Minimap (auto-enabled in Canvas mode / large hubs) */}
      {displayMinimap && (
        <div
          aria-label="Graph minimap"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            right: "14px",
            bottom: "14px",
            width: `${minimapW}px`,
            height: `${minimapH}px`,
            borderRadius: "10px",
            overflow: "hidden",
            background: palette.panelBg,
            border: `1px solid ${palette.panelBorder}`,
            backdropFilter: "blur(12px)",
          }}
        >
          <svg
            width={minimapW}
            height={minimapH}
            viewBox={`0 0 ${minimapW} ${minimapH}`}
            onClick={handleMinimapClick}
            style={{ display: "block", cursor: "crosshair" }}
          >
            {layout.subjects.map((s) => {
              const mx = ((s.x - layout.bounds.minX) / layout.bounds.width) * minimapW;
              const my = ((s.y - layout.bounds.minY) / layout.bounds.height) * minimapH;
              return (
                <circle
                  key={`mm-s-${s.id}`}
                  cx={mx}
                  cy={my}
                  r={3}
                  fill={resolveSubjectColor(s.color_token, theme)}
                />
              );
            })}
            {layout.portals.map((p) => {
              const mx = ((p.x - layout.bounds.minX) / layout.bounds.width) * minimapW;
              const my = ((p.y - layout.bounds.minY) / layout.bounds.height) * minimapH;
              return (
                <circle
                  key={`mm-p-${p.id}`}
                  cx={mx}
                  cy={my}
                  r={2.8}
                  fill="none"
                  stroke={palette.portalOuterStroke}
                  strokeWidth={1.2}
                />
              );
            })}
            {layout.threads.map((t) => {
              const mx = ((t.x - layout.bounds.minX) / layout.bounds.width) * minimapW;
              const my = ((t.y - layout.bounds.minY) / layout.bounds.height) * minimapH;
              const matched = hasSearch && (searchMatches?.[t.id] ?? 0) > 0;
              return (
                <circle
                  key={`mm-t-${t.id}`}
                  cx={mx}
                  cy={my}
                  r={matched ? 2.2 : 1.4}
                  fill={
                    matched
                      ? palette.matchGlow
                      : resolveSubjectColor(t.color_tokens[0], theme)
                  }
                  opacity={hasSearch && !matched ? 0.25 : 0.85}
                />
              );
            })}
            <rect
              x={clamp(mmRectX, 0, minimapW)}
              y={clamp(mmRectY, 0, minimapH)}
              width={clamp(mmRectW, 8, minimapW)}
              height={clamp(mmRectH, 8, minimapH)}
              fill="rgba(234, 240, 250, 0.08)"
              stroke={palette.ink}
              strokeWidth={1}
              rx={2}
            />
          </svg>
        </div>
      )}
    </div>
  );
}
