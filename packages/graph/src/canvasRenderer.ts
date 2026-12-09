import { shouldShowThreadLabel } from "./geometry.js";
import {
  GRAPH_PALETTES,
  resolveSubjectColor,
  resolveSubjectDashPattern,
} from "./palette.js";
import type {
  GraphTheme,
  GraphViewport,
  RadialHubLayout,
  StarPoint,
} from "./types.js";

export interface CanvasRenderState {
  layout: RadialHubLayout;
  viewport: GraphViewport;
  width: number;
  height: number;
  theme: GraphTheme;
  stars: StarPoint[];
  selectedThreadId: string | null;
  currentThreadId: string | null;
  hoveredNodeId: string | null;
  focusedNodeId: string | null;
  searchMatches?: Record<string, number>;
  reducedMotion: boolean;
}

export function formatMatchCountLabel(count: number): string {
  return count === 1 ? "1 match" : `${count} matches`;
}

function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}

function drawHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fill: string,
  halo: string,
  font: string,
  align: CanvasTextAlign = "center",
  baseline: CanvasTextBaseline = "top"
) {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = halo;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/**
 * High-DPI HTML5 Canvas 2D renderer for dense hubs (>= 150 nodes, Acceptance Test A4).
 * Designed to run at 60fps inside requestAnimationFrame with exact visual parity to SVG mode.
 */
export function renderHubGraphCanvas2D(
  ctx: CanvasRenderingContext2D,
  state: CanvasRenderState
): void {
  const {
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
  } = state;

  const palette = GRAPH_PALETTES[theme];
  const hasSearch =
    searchMatches !== undefined && Object.keys(searchMatches).length > 0;

  // Subjects that have at least one matching thread stay bright during search (D1)
  const brightSubjectIds = new Set<string>();
  if (hasSearch && searchMatches) {
    for (const t of layout.threads) {
      if ((searchMatches[t.id] ?? 0) > 0) {
        for (const sid of t.subject_ids) {
          brightSubjectIds.add(sid);
        }
      }
    }
  }

  // 1. Background radial gradient
  ctx.save();
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    0,
    width * 0.5,
    height * 0.45,
    Math.max(width, height) * 0.72
  );
  grad.addColorStop(0, palette.bgInner);
  grad.addColorStop(1, palette.bgOuter);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Sparse deterministic starfield (8%–30% opacity in dark theme)
  if (theme === "dark") {
    for (const star of stars) {
      ctx.beginPath();
      ctx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(234, 240, 250, ${star.opacity.toFixed(3)})`;
      ctx.fill();
    }
  }

  // 3. Apply world camera transform
  ctx.translate(width * 0.5 + viewport.x, height * 0.5 + viewport.y);
  ctx.scale(viewport.zoom, viewport.zoom);

  // 4. Faint concentric orbit rings
  for (const ring of layout.orbitRings) {
    ctx.beginPath();
    ctx.arc(layout.hub.x, layout.hub.y, ring.radius, 0, Math.PI * 2);
    ctx.strokeStyle = palette.orbitRing;
    ctx.lineWidth = ring.kind === "ring1" ? 1.2 : 1;
    ctx.setLineDash(ring.kind === "outer" ? [4, 8] : []);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 5. Edges (spokes, subject curves, compare dotted arcs)
  for (const edge of layout.edges) {
    let alpha = 1;
    if (hasSearch && searchMatches) {
      if (edge.kind === "subject_membership") {
        alpha = (searchMatches[edge.to_id] ?? 0) > 0 ? 0.92 : 0.2;
      } else if (edge.kind === "hub_to_subject") {
        alpha = brightSubjectIds.has(edge.to_id) ? 0.65 : 0.18;
      } else if (edge.kind === "cross_compare") {
        const fromMatch = (searchMatches[edge.from_id] ?? 0) > 0;
        const toMatch = (searchMatches[edge.to_id] ?? 0) > 0;
        alpha = fromMatch || toMatch ? 0.9 : 0.2;
      } else {
        alpha = 0.22;
      }
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(edge.x1, edge.y1);
    ctx.quadraticCurveTo(edge.cx, edge.cy, edge.x2, edge.y2);

    if (edge.kind === "hub_to_subject") {
      ctx.strokeStyle = resolveSubjectColor(edge.color_token, theme);
      ctx.globalAlpha = alpha * 0.28;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (edge.kind === "child_portal") {
      ctx.strokeStyle = palette.portalOuterStroke;
      ctx.globalAlpha = alpha * 0.42;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
    } else if (edge.kind === "subject_membership") {
      ctx.strokeStyle = resolveSubjectColor(edge.color_token, theme);
      ctx.globalAlpha = alpha * (edge.isDashed ? 0.45 : 0.52);
      ctx.lineWidth = 1.6;
      if (edge.isDashed) ctx.setLineDash([4, 4]);
      ctx.stroke();
    } else if (edge.kind === "cross_compare") {
      ctx.strokeStyle = palette.compareStroke;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 5]);
      ctx.stroke();

      // Subtle compare marker diamond at midpoint
      ctx.setLineDash([]);
      ctx.translate(edge.midX, edge.midY);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = palette.compareMarkerFill;
      ctx.strokeStyle = palette.compareStroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(-4.5, -4.5, 9, 9);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Center Hub node
  {
    const hub = layout.hub;
    ctx.save();
    ctx.globalAlpha = hasSearch ? 0.85 : 1;
    ctx.beginPath();
    ctx.arc(hub.x, hub.y, hub.radius + 7, 0, Math.PI * 2);
    ctx.fillStyle = palette.hubGlow;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(hub.x, hub.y, hub.radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.hubFill;
    ctx.fill();
    ctx.strokeStyle = palette.hubStroke;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    drawHaloText(
      ctx,
      truncateLabel(hub.title, 26),
      hub.x,
      hub.y + hub.radius + 9,
      palette.ink,
      palette.labelHalo,
      "700 13px 'Fira Sans', system-ui, sans-serif"
    );
    ctx.restore();
  }

  // 7. Subject nodes (Ring 1)
  for (const subject of layout.subjects) {
    const color = resolveSubjectColor(subject.color_token, theme);
    const dash = resolveSubjectDashPattern(subject.subjectIndex);
    const isBright = !hasSearch || brightSubjectIds.has(subject.id);
    const isHovered = hoveredNodeId === subject.id || focusedNodeId === subject.id;

    ctx.save();
    ctx.globalAlpha = isBright ? 1 : 0.28;

    // Soft halo glow
    ctx.beginPath();
    ctx.arc(subject.x, subject.y, subject.radius + (isHovered ? 7 : 4), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = (isBright ? 1 : 0.28) * (isHovered ? 0.24 : 0.14);
    ctx.fill();

    // Main circle
    ctx.globalAlpha = isBright ? 1 : 0.28;
    ctx.beginPath();
    ctx.arc(subject.x, subject.y, subject.radius, 0, Math.PI * 2);
    ctx.fillStyle = subject.folded ? color : palette.hubFill;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = isHovered ? 3 : 2.4;
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);

    // Folded subject renders thread count cleanly inside the circle (A3)
    if (subject.folded) {
      ctx.font = "700 12px 'Fira Sans', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme === "dark" ? "#0B101B" : "#FFFFFF";
      ctx.fillText(String(subject.threadCount), subject.x, subject.y + 0.5);
    } else {
      ctx.beginPath();
      ctx.arc(subject.x, subject.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    drawHaloText(
      ctx,
      truncateLabel(subject.title, 22),
      subject.x,
      subject.y + subject.radius + 7,
      palette.ink,
      palette.labelHalo,
      "700 12px 'Fira Sans', system-ui, sans-serif"
    );
    ctx.restore();
  }

  // 8. Child Hub Portal nodes (FIX #1: distinct double-ring portal)
  for (const portal of layout.portals) {
    const isHovered = hoveredNodeId === portal.id || focusedNodeId === portal.id;
    ctx.save();
    ctx.globalAlpha = hasSearch ? 0.3 : 1;

    // Outer portal ring
    ctx.beginPath();
    ctx.arc(portal.x, portal.y, portal.radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.portalFill;
    ctx.fill();
    ctx.strokeStyle = palette.portalOuterStroke;
    ctx.lineWidth = isHovered ? 2.6 : 2;
    ctx.stroke();

    // Inner portal ring
    ctx.beginPath();
    ctx.arc(portal.x, portal.y, portal.innerRadius, 0, Math.PI * 2);
    ctx.strokeStyle = palette.portalInnerStroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Portal indicator glyph (↗)
    ctx.font = "700 11px 'Fira Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = palette.portalOuterStroke;
    ctx.fillText("↗", portal.x, portal.y + 0.5);

    drawHaloText(
      ctx,
      truncateLabel(portal.title, 24),
      portal.x,
      portal.y + portal.radius + 7,
      palette.ink,
      palette.labelHalo,
      "600 11.5px 'Fira Sans', system-ui, sans-serif"
    );
    ctx.restore();
  }

  // 9. Thread nodes (Ring 2+)
  const visibleThreadCount = layout.threads.length;
  for (const thread of layout.threads) {
    const matchCount = searchMatches?.[thread.id] ?? 0;
    const isMatched = hasSearch && matchCount > 0;
    const isDimmed = hasSearch && !isMatched;
    const isSelected = selectedThreadId === thread.id;
    const isCurrent = currentThreadId === thread.id;
    const isHovered = hoveredNodeId === thread.id || focusedNodeId === thread.id;
    const primaryColor = resolveSubjectColor(thread.color_tokens[0], theme);

    ctx.save();
    ctx.globalAlpha = isDimmed ? 0.26 : 1;

    // Amber glow when search-matched (Acceptance Test D1)
    if (isMatched) {
      ctx.beginPath();
      ctx.arc(thread.x, thread.y, thread.radius + 9, 0, Math.PI * 2);
      ctx.fillStyle = palette.matchGlowAlpha;
      ctx.fill();
    }

    // Selection dashed outer ring
    if (isSelected || isHovered) {
      ctx.beginPath();
      ctx.arc(thread.x, thread.y, thread.radius + 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = isMatched ? palette.matchGlow : palette.selectionRing;
      ctx.lineWidth = isSelected ? 1.8 : 1.2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Fill: current-thread node is filled light; others use dark luminous fill
    ctx.beginPath();
    ctx.arc(thread.x, thread.y, thread.radius, 0, Math.PI * 2);
    ctx.fillStyle = isCurrent ? palette.currentThreadFill : palette.hubFill;
    ctx.fill();

    // Stroke: split dual/multi-subject ring or single subject ring (dashed if draft)
    if (thread.color_tokens.length >= 2) {
      const segSpan = (Math.PI * 2) / thread.color_tokens.length;
      thread.color_tokens.forEach((tok, idx) => {
        ctx.beginPath();
        ctx.arc(
          thread.x,
          thread.y,
          thread.radius,
          -Math.PI / 2 + idx * segSpan,
          -Math.PI / 2 + (idx + 1) * segSpan
        );
        ctx.strokeStyle = isMatched ? palette.matchGlow : resolveSubjectColor(tok, theme);
        ctx.lineWidth = 2.6;
        if (thread.isDraft) ctx.setLineDash([4, 3]);
        ctx.stroke();
      });
      ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.arc(thread.x, thread.y, thread.radius, 0, Math.PI * 2);
      ctx.strokeStyle = isMatched ? palette.matchGlow : primaryColor;
      ctx.lineWidth = 2.2;
      if (thread.isDraft) ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Entry count inside larger nodes or at higher zoom
    if (thread.radius >= 12 && viewport.zoom >= 0.65) {
      ctx.font = "600 9.5px 'Fira Sans', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = isCurrent ? palette.currentThreadInk : palette.inkMuted;
      ctx.fillText(String(thread.entry_count), thread.x, thread.y + 0.5);
    }

    // Progressive label reveal
    const showLabel = shouldShowThreadLabel(thread, viewport.zoom, visibleThreadCount, {
      selected: isSelected,
      hovered: isHovered,
      current: isCurrent,
      searchMatched: isMatched,
    });

    if (showLabel) {
      drawHaloText(
        ctx,
        truncateLabel(thread.title, 26),
        thread.x,
        thread.y + thread.radius + 5,
        isMatched ? palette.matchGlow : palette.ink,
        palette.labelHalo,
        "600 11px 'Fira Sans', system-ui, sans-serif"
      );
    }

    // Match count pill ("9 matches") when search-matched
    if (isMatched) {
      const pillText = formatMatchCountLabel(matchCount);
      ctx.font = "700 10px 'Fira Sans', system-ui, sans-serif";
      const textW = ctx.measureText(pillText).width;
      const pillW = textW + 12;
      const pillH = 17;
      const px = thread.x - pillW * 0.5;
      const py = thread.y - thread.radius - pillH - 6;

      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 8.5);
      ctx.fillStyle = palette.matchPillBg;
      ctx.fill();
      ctx.fillStyle = palette.matchPillInk;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pillText, thread.x, py + pillH * 0.5 + 0.5);
    }

    ctx.restore();
  }

  ctx.restore();
}
