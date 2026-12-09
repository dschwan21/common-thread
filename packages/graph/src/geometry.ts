import type {
  GraphBounds,
  GraphViewport,
  Point2D,
  RadialEdge,
  RadialGraphNode,
  RadialHubLayout,
  RadialThreadNode,
} from "./types.js";

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Normalize an angle to [-PI, PI).
 */
export function normalizeAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a >= Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Compute shortest signed angular difference from `from` to `to` in [-PI, PI].
 */
export function shortestAngleDiff(from: number, to: number): number {
  return normalizeAngle(to - from);
}

/**
 * Compute a quadratic Bézier control point and curve midpoint (t = 0.5).
 * `curveSign`: -1 bows left of segment, +1 bows right, 0 bows subtly outward or straight.
 */
export function computeQuadraticCurve(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  curveSign: -1 | 0 | 1,
  curvature: number = 0.22,
  minOffset: number = 18,
  maxOffset: number = 96
): { cx: number; cy: number; midX: number; midY: number } {
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);

  if (dist < 1e-4 || curveSign === 0) {
    return { cx: mx, cy: my, midX: mx, midY: my };
  }

  const nx = -dy / dist;
  const ny = dx / dist;
  const offset = curveSign * clamp(dist * curvature, minOffset, maxOffset);
  const cx = mx + nx * offset;
  const cy = my + ny * offset;

  // Quadratic Bézier at t = 0.5: 0.25*P0 + 0.5*C + 0.25*P1
  const midX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const midY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;

  return { cx, cy, midX, midY };
}

/**
 * Compute a quadratic Bézier curve bowing outward away from a reference center (usually hub 0,0).
 */
export function computeOutwardCurve(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  centerX: number,
  centerY: number,
  curvature: number = 0.26
): { cx: number; cy: number; midX: number; midY: number; curveSign: -1 | 1 } {
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;

  // Choose normal direction pointing away from center
  const outX = mx - centerX;
  const outY = my - centerY;
  const dot = nx * outX + ny * outY;
  const curveSign: -1 | 1 = dot >= 0 ? 1 : -1;

  const res = computeQuadraticCurve(x1, y1, x2, y2, curveSign, curvature, 28, 120);
  return { ...res, curveSign };
}

/**
 * Convert a point in SVG/Canvas screen coordinates into graph world coordinates.
 */
export function screenToWorld(
  screenX: number,
  screenY: number,
  viewport: GraphViewport,
  width: number,
  height: number
): Point2D {
  const cx = width * 0.5 + viewport.x;
  const cy = height * 0.5 + viewport.y;
  return {
    x: (screenX - cx) / viewport.zoom,
    y: (screenY - cy) / viewport.zoom,
  };
}

/**
 * Convert a point in graph world coordinates into screen coordinates.
 */
export function worldToScreen(
  worldX: number,
  worldY: number,
  viewport: GraphViewport,
  width: number,
  height: number
): Point2D {
  return {
    x: width * 0.5 + viewport.x + worldX * viewport.zoom,
    y: height * 0.5 + viewport.y + worldY * viewport.zoom,
  };
}

/**
 * Compute a viewport that fits the entire graph cleanly inside the given container dimensions.
 */
export function computeFitViewport(
  bounds: GraphBounds,
  width: number,
  height: number,
  padding: number = 72
): GraphViewport {
  const availW = Math.max(120, width - padding * 2);
  const availH = Math.max(120, height - padding * 2);
  const bw = Math.max(120, bounds.width);
  const bh = Math.max(120, bounds.height);
  const zoom = clamp(Math.min(availW / bw, availH / bh), 0.22, 1.35);
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerY = (bounds.minY + bounds.maxY) * 0.5;

  return {
    x: -centerX * zoom,
    y: -centerY * zoom,
    zoom,
  };
}

/**
 * Hit-test graph nodes in world coordinates (front-to-back: threads, portals, subjects, hub).
 */
export function hitTestGraphNode(
  worldX: number,
  worldY: number,
  layout: RadialHubLayout,
  hitSlop: number = 6
): RadialGraphNode | null {
  // Check threads first (topmost interactive layer)
  for (let i = layout.threads.length - 1; i >= 0; i--) {
    const t = layout.threads[i]!;
    const r = t.radius + hitSlop;
    const dx = worldX - t.x;
    const dy = worldY - t.y;
    if (dx * dx + dy * dy <= r * r) return t;
  }

  // Check child hub portals
  for (let i = layout.portals.length - 1; i >= 0; i--) {
    const p = layout.portals[i]!;
    const r = p.radius + hitSlop;
    const dx = worldX - p.x;
    const dy = worldY - p.y;
    if (dx * dx + dy * dy <= r * r) return p;
  }

  // Check subjects
  for (let i = layout.subjects.length - 1; i >= 0; i--) {
    const s = layout.subjects[i]!;
    const r = s.radius + hitSlop;
    const dx = worldX - s.x;
    const dy = worldY - s.y;
    if (dx * dx + dy * dy <= r * r) return s;
  }

  // Check center hub
  const h = layout.hub;
  const hr = h.radius + hitSlop;
  const hdx = worldX - h.x;
  const hdy = worldY - h.y;
  if (hdx * hdx + hdy * hdy <= hr * hr) return h;

  return null;
}

/**
 * Hit-test compare link midpoint badges in world coordinates.
 */
export function hitTestCompareEdge(
  worldX: number,
  worldY: number,
  layout: RadialHubLayout,
  hitRadius: number = 14
): RadialEdge | null {
  const r2 = hitRadius * hitRadius;
  for (const edge of layout.edges) {
    if (edge.kind !== "cross_compare") continue;
    const dx = worldX - edge.midX;
    const dy = worldY - edge.midY;
    if (dx * dx + dy * dy <= r2) return edge;
  }
  return null;
}

/**
 * Progressive label reveal policy for legibility across small (7-node) and massive (300-node) hubs.
 * - Hub, subjects, and child hub portals always display labels.
 * - Selected, hovered, current, or search-matching threads always display labels.
 * - In compact hubs (< 36 visible threads), all thread labels show cleanly.
 * - In dense hubs, major threads (high entry_count / multi-subject) appear at medium zoom
 *   and all thread labels smoothly reveal as zoom increases.
 */
export function shouldShowThreadLabel(
  thread: RadialThreadNode,
  zoom: number,
  visibleThreadCount: number,
  opts: {
    selected?: boolean;
    hovered?: boolean;
    current?: boolean;
    searchMatched?: boolean;
  }
): boolean {
  if (opts.selected || opts.hovered || opts.current || opts.searchMatched) {
    return true;
  }
  if (visibleThreadCount <= 36) {
    return zoom >= 0.42;
  }
  if (visibleThreadCount <= 120) {
    if (zoom >= 0.9) return true;
    if (zoom >= 0.65) return thread.isMultiSubject || thread.entry_count >= 3;
    return false;
  }
  // 120+ / 300-node hubs: progressive reveal by zoom level
  if (zoom >= 1.25) return true;
  if (zoom >= 0.92) return thread.isMultiSubject || thread.key_moment_count > 0 || thread.entry_count >= 3;
  if (zoom >= 0.72) return thread.isMultiSubject && thread.entry_count >= 2;
  return false;
}
