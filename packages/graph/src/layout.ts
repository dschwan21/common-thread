import type { HubGraphResponse, SubjectColorToken } from "@common-thread/schema";
import {
  clamp,
  computeOutwardCurve,
  computeQuadraticCurve,
  normalizeAngle,
  shortestAngleDiff,
} from "./geometry.js";
import type {
  GraphBounds,
  OrbitRing,
  Point2D,
  RadialEdge,
  RadialHubCenterNode,
  RadialHubLayout,
  RadialLayoutOptions,
  RadialPortalNode,
  RadialSubjectNode,
  RadialThreadNode,
  SavedNodePositions,
} from "./types.js";

/** Threshold at or above which HubGraphCanvas automatically switches from SVG to Canvas 2D. */
export const CANVAS_NODE_THRESHOLD = 150;

/**
 * Sensibly clamped thread node radius scaled by entry count.
 */
export function computeThreadRadius(entryCount: number, denseScale: number = 1): number {
  const base = 10.5 + Math.sqrt(Math.max(0, entryCount)) * 3.6;
  return clamp(base * denseScale, 8.5, 25);
}

/**
 * Collision radius derived from node radius + estimated label footprint.
 */
export function computeThreadCollisionRadius(
  nodeRadius: number,
  title: string,
  denseMode: boolean
): number {
  const labelAllowance = denseMode
    ? clamp(Math.min(title.length, 16) * 0.75, 8, 15)
    : clamp(Math.min(title.length, 24) * 1.4, 14, 30);
  return nodeRadius + labelAllowance;
}

function getSavedPoint(
  nodeId: string,
  mergedSaved: SavedNodePositions
): Point2D | null {
  const pt = mergedSaved[nodeId];
  if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
    return { x: pt.x, y: pt.y };
  }
  return null;
}

interface Ring1Slot {
  kind: "subject" | "portal";
  index: number;
  weight: number;
}

/**
 * Deterministic radial wedge layout for a Common Thread Hub Graph.
 *
 * - Center `(0, 0)`: current Hub node.
 * - Ring 1: Subjects distributed by angular wedge weight + Child Hubs (FIX #1)
 *   as distinct double-ring portal nodes.
 * - Ring 2+: Single-subject threads arranged in constrained angular wedges around
 *   their primary subject, relaxed with a deterministic O(N) spatial-hash collision
 *   solver. Multi-subject threads sit at the angular midpoint between their subjects
 *   and emit two opposing quadratic Bézier curves (left/right).
 * - Saved positions (`hub.position.node_positions` + `options.savedPositions`) are
 *   honored verbatim and pinned during relaxation.
 */
export function computeRadialHubLayout(
  graph: HubGraphResponse,
  options: RadialLayoutOptions = {}
): RadialHubLayout {
  const canvasThreshold = options.canvasThreshold ?? CANVAS_NODE_THRESHOLD;
  const foldedSet = new Set<string>(options.foldedSubjectIds ?? []);

  // Merge saved positions: explicit options override stored hub.position.node_positions
  const mergedSaved: SavedNodePositions = {
    ...(graph.hub.position?.node_positions ?? {}),
    ...(options.savedPositions ?? {}),
  };

  // Deterministic ordering of subjects, child hubs, and threads
  const sortedSubjects = [...graph.subjects].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id)
  );
  const sortedPortals = [...graph.child_hubs].sort(
    (a, b) => a.hub.title.localeCompare(b.hub.title) || a.hub.id.localeCompare(b.hub.id)
  );
  const sortedThreads = [...graph.threads].sort(
    (a, b) => a.thread.id.localeCompare(b.thread.id)
  );

  const totalThreadCount = sortedThreads.length;
  const denseMode = totalThreadCount >= 80;
  const denseScale = totalThreadCount >= 180 ? 0.84 : totalThreadCount >= 80 ? 0.92 : 1;

  // Dynamic orbit radii scale gracefully from 7-node editorial hubs to 300-node stress hubs
  const ring1Radius =
    options.ring1Radius ??
    (totalThreadCount >= 180
      ? 260
      : totalThreadCount >= 60
        ? 220
        : 185);
  const ring2Radius =
    options.ring2Radius ??
    (totalThreadCount >= 180
      ? 420
      : totalThreadCount >= 60
        ? 365
        : 335);

  // 1. Center Hub node
  const savedHub = getSavedPoint(graph.hub.id, mergedSaved);
  const hub: RadialHubCenterNode = {
    kind: "hub",
    id: graph.hub.id,
    title: graph.hub.title,
    summary: graph.hub.summary,
    x: savedHub ? savedHub.x : 0,
    y: savedHub ? savedHub.y : 0,
    radius: denseMode ? 32 : 36,
    pinned: savedHub !== null,
    hub: graph.hub,
  };

  // Count primary threads per subject to size angular wedges fairly
  const subjectPrimaryCounts = new Map<string, number>();
  const subjectAllCounts = new Map<string, number>();
  for (const s of sortedSubjects) {
    subjectPrimaryCounts.set(s.id, 0);
    subjectAllCounts.set(s.id, 0);
  }
  for (const item of sortedThreads) {
    const primaryId = item.primary_subject_id ?? item.subject_ids[0] ?? null;
    if (primaryId && subjectPrimaryCounts.has(primaryId)) {
      subjectPrimaryCounts.set(primaryId, (subjectPrimaryCounts.get(primaryId) ?? 0) + 1);
    }
    for (const sid of item.subject_ids) {
      if (subjectAllCounts.has(sid)) {
        subjectAllCounts.set(sid, (subjectAllCounts.get(sid) ?? 0) + 1);
      }
    }
  }

  // Build Ring 1 slots: subjects keep their canonical order so adjacent subjects stay adjacent;
  // child hub portals occupy dedicated non-overlapping slots on Ring 1.
  const ring1Slots: Ring1Slot[] = [];
  const sCount = sortedSubjects.length;
  const pCount = sortedPortals.length;

  if (sCount === 0) {
    for (let pi = 0; pi < pCount; pi++) {
      ring1Slots.push({ kind: "portal", index: pi, weight: 1 });
    }
  } else if (pCount === 0) {
    for (let si = 0; si < sCount; si++) {
      const count = subjectPrimaryCounts.get(sortedSubjects[si]!.id) ?? 0;
      const weight = denseMode ? Math.max(1.2, Math.sqrt(count + 1)) : Math.max(1.4, 1 + count * 0.16);
      ring1Slots.push({ kind: "subject", index: si, weight });
    }
  } else if (pCount === 1) {
    // Keep all subjects contiguous (preserving subject 0 & 1 adjacency), place single portal at the end of Ring 1
    for (let si = 0; si < sCount; si++) {
      const count = subjectPrimaryCounts.get(sortedSubjects[si]!.id) ?? 0;
      const weight = denseMode ? Math.max(1.2, Math.sqrt(count + 1)) : Math.max(1.4, 1 + count * 0.16);
      ring1Slots.push({ kind: "subject", index: si, weight });
    }
    ring1Slots.push({ kind: "portal", index: 0, weight: denseMode ? 0.65 : 1.05 });
  } else {
    // Interleave multiple portals cleanly after subjects so Ring 1 stays visually balanced
    let nextPortal = 0;
    for (let si = 0; si < sCount; si++) {
      const count = subjectPrimaryCounts.get(sortedSubjects[si]!.id) ?? 0;
      const weight = denseMode ? Math.max(1.4, Math.sqrt(count + 1)) : Math.max(1.4, 1 + count * 0.16);
      ring1Slots.push({ kind: "subject", index: si, weight });

      const targetPortalsPlaced = Math.round(((si + 1) / sCount) * pCount);
      while (nextPortal < targetPortalsPlaced && nextPortal < pCount) {
        ring1Slots.push({
          kind: "portal",
          index: nextPortal,
          weight: denseMode ? 0.55 : 0.9,
        });
        nextPortal++;
      }
    }
    while (nextPortal < pCount) {
      ring1Slots.push({ kind: "portal", index: nextPortal, weight: 0.55 });
      nextPortal++;
    }
  }

  const totalWeight = ring1Slots.reduce((sum, slot) => sum + slot.weight, 0) || 1;
  const startAngle = -Math.PI / 2;

  const subjects: RadialSubjectNode[] = new Array(sCount);
  const portals: RadialPortalNode[] = new Array(pCount);
  const subjectMap = new Map<string, RadialSubjectNode>();

  let cursorAngle = startAngle;
  for (const slot of ring1Slots) {
    const span = (slot.weight / totalWeight) * Math.PI * 2;
    const wedgeStart = cursorAngle;
    const wedgeEnd = cursorAngle + span;
    const centerAngle = cursorAngle + span * 0.5;
    cursorAngle = wedgeEnd;

    if (slot.kind === "subject") {
      const subject = sortedSubjects[slot.index]!;
      const saved = getSavedPoint(subject.id, mergedSaved);
      const x = saved ? saved.x : hub.x + Math.cos(centerAngle) * ring1Radius;
      const y = saved ? saved.y : hub.y + Math.sin(centerAngle) * ring1Radius;
      const actualAngle = saved
        ? Math.atan2(y - hub.y, x - hub.x)
        : centerAngle;
      const totalForSubject = subjectAllCounts.get(subject.id) ?? 0;
      const radius = clamp(22 + Math.sqrt(totalForSubject) * 1.6, 22, 30);

      const node: RadialSubjectNode = {
        kind: "subject",
        id: subject.id,
        title: subject.title,
        color_token: subject.color_token,
        subjectIndex: slot.index,
        angle: actualAngle,
        wedgeStart,
        wedgeEnd,
        x,
        y,
        radius,
        threadCount: totalForSubject,
        hiddenThreadCount: 0,
        folded: foldedSet.has(subject.id),
        pinned: saved !== null,
        subject,
      };
      subjects[slot.index] = node;
      subjectMap.set(subject.id, node);
    } else {
      const child = sortedPortals[slot.index]!;
      const saved = getSavedPoint(child.hub.id, mergedSaved);
      // Place portals cleanly on Ring 1 (slightly proud by +14px when dense so double-ring pops)
      const portalOrbit = denseMode ? ring1Radius + 16 : ring1Radius;
      const x = saved ? saved.x : hub.x + Math.cos(centerAngle) * portalOrbit;
      const y = saved ? saved.y : hub.y + Math.sin(centerAngle) * portalOrbit;
      const actualAngle = saved
        ? Math.atan2(y - hub.y, x - hub.x)
        : centerAngle;
      const outerRadius = denseMode ? 22 : 25;

      portals[slot.index] = {
        kind: "portal",
        id: child.hub.id,
        title: child.hub.title,
        summary: child.hub.summary,
        thread_count: child.thread_count,
        subject_count: child.subject_count,
        child_hub_count: child.child_hub_count,
        angle: actualAngle,
        x,
        y,
        radius: outerRadius,
        innerRadius: outerRadius - 6.5,
        pinned: saved !== null,
        is_portal: true,
        portal: child,
      };
    }
  }

  // 2. Group threads into single-subject, multi-subject, and unassigned buckets
  const singleBySubject = new Map<string, typeof sortedThreads>();
  const multiByPairKey = new Map<string, typeof sortedThreads>();
  const unassignedThreads: typeof sortedThreads = [];

  for (const item of sortedThreads) {
    const linked = item.subject_ids
      .map((sid) => subjectMap.get(sid))
      .filter((s): s is RadialSubjectNode => s !== undefined);

    if (linked.length === 1) {
      const sid = linked[0]!.id;
      const bucket = singleBySubject.get(sid);
      if (bucket) bucket.push(item);
      else singleBySubject.set(sid, [item]);
    } else if (linked.length >= 2) {
      const pairKey = linked
        .map((s) => s.id)
        .sort()
        .join("|");
      const bucket = multiByPairKey.get(pairKey);
      if (bucket) bucket.push(item);
      else multiByPairKey.set(pairKey, [item]);
    } else {
      unassignedThreads.push(item);
    }
  }

  // 3. Initial deterministic placement of threads in wedges & multi-subject midpoints
  const threadNodeMap = new Map<string, RadialThreadNode>();
  const allThreads: RadialThreadNode[] = [];
  const threadWedgeConstraints = new Map<
    string,
    { wedgeStart: number; wedgeEnd: number; minR: number; maxR: number }
  >();

  // 3a. Single-subject threads arranged in concentric rows inside their subject's angular wedge
  for (const subject of subjects) {
    const bucket = singleBySubject.get(subject.id) ?? [];
    if (bucket.length === 0) continue;

    // Sort deterministically: higher entry_count closer to subject, then id
    bucket.sort(
      (a, b) => b.entry_count - a.entry_count || a.thread.id.localeCompare(b.thread.id)
    );

    const wedgeSpan = Math.max(0.24, subject.wedgeEnd - subject.wedgeStart);
    const padAngle = Math.min(0.08, wedgeSpan * 0.12);
    const usableStart = subject.wedgeStart + padAngle;
    const usableSpan = Math.max(0.12, wedgeSpan - padAngle * 2);

    // Pack into concentric rows inside the wedge
    let placed = 0;
    let ringIdx = 0;
    const radialStep = denseMode ? 52 : 66;

    while (placed < bucket.length) {
      const r = ring2Radius + ringIdx * radialStep;
      const arcLen = usableSpan * r;
      const minSpacing = denseMode ? 48 : 74;
      const slotsInRing = Math.max(1, Math.floor(arcLen / minSpacing));
      const countHere = Math.min(slotsInRing, bucket.length - placed);

      for (let slotIdx = 0; slotIdx < countHere; slotIdx++) {
        const item = bucket[placed]!;
        placed++;
        const frac = countHere === 1 ? 0.5 : (slotIdx + 0.5) / countHere;
        // Slight alternating angular jitter by ring so rings brick-pack cleanly
        const brickOffset =
          countHere > 1 && ringIdx % 2 === 1 ? (0.18 / countHere) * usableSpan : 0;
        const angle = usableStart + frac * usableSpan + brickOffset;
        const saved = getSavedPoint(item.thread.id, mergedSaved);
        const radius = computeThreadRadius(item.entry_count, denseScale);
        const collisionRadius = computeThreadCollisionRadius(
          radius,
          item.thread.title,
          denseMode
        );
        const x = saved ? saved.x : hub.x + Math.cos(angle) * r;
        const y = saved ? saved.y : hub.y + Math.sin(angle) * r;

        const node: RadialThreadNode = {
          kind: "thread",
          id: item.thread.id,
          title: item.thread.title,
          summary: item.thread.summary,
          subject_ids: item.subject_ids,
          primary_subject_id: item.primary_subject_id ?? subject.id,
          color_tokens: [subject.color_token],
          entry_count: item.entry_count,
          response_count: item.response_count,
          key_moment_count: item.key_moment_count,
          isDraft: item.thread.status === "draft" || item.thread.visibility === "draft",
          isMultiSubject: false,
          angle: Math.atan2(y - hub.y, x - hub.x),
          x,
          y,
          radius,
          collisionRadius,
          pinned: saved !== null,
          updatedAt: item.thread.updated_at,
          node: item,
        };
        allThreads.push(node);
        threadNodeMap.set(node.id, node);
        threadWedgeConstraints.set(node.id, {
          wedgeStart: usableStart,
          wedgeEnd: usableStart + usableSpan,
          minR: ring1Radius + 78,
          maxR: ring2Radius + (ringIdx + 2) * radialStep + 80,
        });
      }
      ringIdx++;
    }
  }

  // 3b. Multi-subject threads placed at the angular midpoint between their subjects
  for (const [, bucket] of multiByPairKey) {
    bucket.sort(
      (a, b) => b.entry_count - a.entry_count || a.thread.id.localeCompare(b.thread.id)
    );

    const first = bucket[0]!;
    const linkedSubjects = first.subject_ids
      .map((sid) => subjectMap.get(sid))
      .filter((s): s is RadialSubjectNode => s !== undefined);

    // Circular mean of linked subject angles
    let sinSum = 0;
    let cosSum = 0;
    for (const s of linkedSubjects) {
      sinSum += Math.sin(s.angle);
      cosSum += Math.cos(s.angle);
    }

    let midAngle: number;
    if (Math.hypot(cosSum, sinSum) > 1e-3) {
      midAngle = Math.atan2(sinSum, cosSum);
    } else if (linkedSubjects.length >= 2) {
      // Opposite subjects (180° apart): pick deterministic perpendicular bisector
      midAngle = normalizeAngle(linkedSubjects[0]!.angle + Math.PI / 2);
    } else {
      midAngle = 0;
    }

    const baseMultiRadius = ring1Radius * 1.42;
    const stepR = denseMode ? 48 : 60;

    bucket.forEach((item, idx) => {
      const itemSubjects = item.subject_ids
        .map((sid) => subjectMap.get(sid))
        .filter((s): s is RadialSubjectNode => s !== undefined);
      const colorTokens: SubjectColorToken[] = itemSubjects.map((s) => s.color_token);

      // Fan gently around the angular midpoint if multiple threads share the exact same subject pair
      const lane = idx % 3;
      const tier = Math.floor(idx / 3);
      const angularOffset =
        bucket.length === 1 ? 0 : (lane - (Math.min(3, bucket.length) - 1) * 0.5) * 0.11;
      const angle = midAngle + angularOffset;
      const r = baseMultiRadius + tier * stepR;

      const saved = getSavedPoint(item.thread.id, mergedSaved);
      const radius = computeThreadRadius(item.entry_count, denseScale);
      const collisionRadius = computeThreadCollisionRadius(
        radius,
        item.thread.title,
        denseMode
      );
      const x = saved ? saved.x : hub.x + Math.cos(angle) * r;
      const y = saved ? saved.y : hub.y + Math.sin(angle) * r;

      const node: RadialThreadNode = {
        kind: "thread",
        id: item.thread.id,
        title: item.thread.title,
        summary: item.thread.summary,
        subject_ids: item.subject_ids,
        primary_subject_id: item.primary_subject_id ?? itemSubjects[0]?.id ?? null,
        color_tokens: colorTokens,
        entry_count: item.entry_count,
        response_count: item.response_count,
        key_moment_count: item.key_moment_count,
        isDraft: item.thread.status === "draft" || item.thread.visibility === "draft",
        isMultiSubject: true,
        angle: Math.atan2(y - hub.y, x - hub.x),
        x,
        y,
        radius,
        collisionRadius,
        pinned: saved !== null,
        updatedAt: item.thread.updated_at,
        node: item,
      };
      allThreads.push(node);
      threadNodeMap.set(node.id, node);
    });
  }

  // 3c. Unassigned threads (no subjects)
  unassignedThreads.forEach((item, idx) => {
    const angle =
      (idx / Math.max(1, unassignedThreads.length)) * Math.PI * 2 - Math.PI / 2;
    const r = ring1Radius * 0.65;
    const saved = getSavedPoint(item.thread.id, mergedSaved);
    const radius = computeThreadRadius(item.entry_count, denseScale);
    const collisionRadius = computeThreadCollisionRadius(
      radius,
      item.thread.title,
      denseMode
    );
    const x = saved ? saved.x : hub.x + Math.cos(angle) * r;
    const y = saved ? saved.y : hub.y + Math.sin(angle) * r;

    const node: RadialThreadNode = {
      kind: "thread",
      id: item.thread.id,
      title: item.thread.title,
      summary: item.thread.summary,
      subject_ids: item.subject_ids,
      primary_subject_id: null,
      color_tokens: [],
      entry_count: item.entry_count,
      response_count: item.response_count,
      key_moment_count: item.key_moment_count,
      isDraft: item.thread.status === "draft" || item.thread.visibility === "draft",
      isMultiSubject: false,
      angle: Math.atan2(y - hub.y, x - hub.x),
      x,
      y,
      radius,
      collisionRadius,
      pinned: saved !== null,
      updatedAt: item.thread.updated_at,
      node: item,
    };
    allThreads.push(node);
    threadNodeMap.set(node.id, node);
  });

  // Ensure deterministic thread array ordering
  allThreads.sort((a, b) => a.id.localeCompare(b.id));

  // 4. Deterministic O(N) spatial-hash collision relaxation
  const defaultIters = totalThreadCount >= 200 ? 18 : totalThreadCount >= 80 ? 24 : 32;
  const iterations = options.relaxationIterations ?? defaultIters;

  // Static anchors that threads should not overlap (hub, subjects, portals)
  const anchors: Array<{ x: number; y: number; r: number }> = [
    { x: hub.x, y: hub.y, r: hub.radius + 26 },
    ...subjects.map((s) => ({ x: s.x, y: s.y, r: s.radius + 24 })),
    ...portals.map((p) => ({ x: p.x, y: p.y, r: p.radius + 24 })),
  ];

  const cellSize = 110;
  const grid = new Map<string, number[]>();
  const neighborOffsets: Array<[number, number]> = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [-1, 1],
  ];

  for (let iter = 0; iter < iterations; iter++) {
    grid.clear();
    for (let i = 0; i < allThreads.length; i++) {
      const t = allThreads[i]!;
      const gx = Math.floor(t.x / cellSize);
      const gy = Math.floor(t.y / cellSize);
      const key = `${gx},${gy}`;
      const list = grid.get(key);
      if (list) list.push(i);
      else grid.set(key, [i]);
    }

    // Thread-vs-thread repulsion
    for (const [key, cellA] of grid) {
      const comma = key.indexOf(",");
      const gx = Number(key.slice(0, comma));
      const gy = Number(key.slice(comma + 1));

      for (const [ox, oy] of neighborOffsets) {
        const cellB = ox === 0 && oy === 0 ? cellA : grid.get(`${gx + ox},${gy + oy}`);
        if (!cellB) continue;

        const sameCell = cellA === cellB;
        for (let ia = 0; ia < cellA.length; ia++) {
          const aIdx = cellA[ia]!;
          const a = allThreads[aIdx]!;
          const bStart = sameCell ? ia + 1 : 0;

          for (let ib = bStart; ib < cellB.length; ib++) {
            const bIdx = cellB[ib]!;
            const b = allThreads[bIdx]!;
            if (a.pinned && b.pinned) continue;

            let dx = b.x - a.x;
            let dy = b.y - a.y;
            let dist = Math.hypot(dx, dy);
            const minDist = a.collisionRadius + b.collisionRadius;

            if (dist < minDist) {
              if (dist < 1e-4) {
                // Deterministic tie-breaker using index
                const angle = ((aIdx * 17 + bIdx * 31) % 360) * (Math.PI / 180);
                dx = Math.cos(angle);
                dy = Math.sin(angle);
                dist = 1;
              }
              const overlap = (minDist - dist) * 0.42;
              const ux = dx / dist;
              const uy = dy / dist;

              if (!a.pinned && !b.pinned) {
                a.x -= ux * overlap * 0.5;
                a.y -= uy * overlap * 0.5;
                b.x += ux * overlap * 0.5;
                b.y += uy * overlap * 0.5;
              } else if (!a.pinned) {
                a.x -= ux * overlap;
                a.y -= uy * overlap;
              } else if (!b.pinned) {
                b.x += ux * overlap;
                b.y += uy * overlap;
              }
            }
          }
        }
      }
    }

    // Thread-vs-anchor (hub / subject / portal) repulsion + wedge clamping
    for (const t of allThreads) {
      if (t.pinned) continue;

      for (const anchor of anchors) {
        const dx = t.x - anchor.x;
        const dy = t.y - anchor.y;
        const dist = Math.hypot(dx, dy);
        const minDist = t.collisionRadius + anchor.r;
        if (dist < minDist) {
          const ux = dist > 1e-4 ? dx / dist : Math.cos(t.angle);
          const uy = dist > 1e-4 ? dy / dist : Math.sin(t.angle);
          const push = (minDist - dist) * 0.55;
          t.x += ux * push;
          t.y += uy * push;
        }
      }

      // Gently constrain single-subject threads inside their subject's angular wedge
      const constraint = threadWedgeConstraints.get(t.id);
      if (constraint) {
        const dx = t.x - hub.x;
        const dy = t.y - hub.y;
        const r = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const wedgeCenter = (constraint.wedgeStart + constraint.wedgeEnd) * 0.5;
        const halfSpan = (constraint.wedgeEnd - constraint.wedgeStart) * 0.5;
        const diff = shortestAngleDiff(wedgeCenter, angle);
        const clampedDiff = clamp(diff, -halfSpan, halfSpan);
        const clampedR = Math.max(constraint.minR, r);

        if (clampedDiff !== diff || clampedR !== r) {
          const targetAngle = wedgeCenter + clampedDiff;
          t.x = hub.x + Math.cos(targetAngle) * clampedR;
          t.y = hub.y + Math.sin(targetAngle) * clampedR;
        }
      }
    }
  }

  // Update final angles after relaxation
  for (const t of allThreads) {
    t.angle = Math.atan2(t.y - hub.y, t.x - hub.x);
  }

  // 5. Apply subject fold filtering (A3):
  // A thread is hidden when it has >= 1 subjects and ALL of its subjects are folded.
  const visibleThreads: RadialThreadNode[] = [];
  const visibleThreadMap = new Map<string, RadialThreadNode>();
  const hiddenCountsBySubject = new Map<string, number>();

  for (const t of allThreads) {
    const isHidden =
      t.subject_ids.length > 0 &&
      t.subject_ids.every((sid) => foldedSet.has(sid));
    if (isHidden) {
      for (const sid of t.subject_ids) {
        hiddenCountsBySubject.set(sid, (hiddenCountsBySubject.get(sid) ?? 0) + 1);
      }
    } else {
      visibleThreads.push(t);
      visibleThreadMap.set(t.id, t);
    }
  }

  for (const s of subjects) {
    s.hiddenThreadCount = hiddenCountsBySubject.get(s.id) ?? 0;
  }

  // 6. Build edges with quadratic Bézier control points
  const edges: RadialEdge[] = [];

  // 6a. Hub -> Subject spokes
  for (const s of subjects) {
    const curve = computeQuadraticCurve(hub.x, hub.y, s.x, s.y, 0);
    edges.push({
      id: `hub-sub:${hub.id}->${s.id}`,
      from_id: hub.id,
      to_id: s.id,
      kind: "hub_to_subject",
      x1: hub.x,
      y1: hub.y,
      x2: s.x,
      y2: s.y,
      cx: curve.cx,
      cy: curve.cy,
      midX: curve.midX,
      midY: curve.midY,
      curveSign: 0,
      color_token: s.color_token,
    });
  }

  // 6b. Hub -> Child Hub Portal spokes (FIX #1)
  for (const p of portals) {
    const curve = computeQuadraticCurve(hub.x, hub.y, p.x, p.y, 0);
    edges.push({
      id: `portal:${hub.id}->${p.id}`,
      from_id: hub.id,
      to_id: p.id,
      kind: "child_portal",
      x1: hub.x,
      y1: hub.y,
      x2: p.x,
      y2: p.y,
      cx: curve.cx,
      cy: curve.cy,
      midX: curve.midX,
      midY: curve.midY,
      curveSign: 0,
      isDashed: true,
    });
  }

  // 6c. Subject -> Thread membership curves
  // Multi-subject threads draw TWO opposing quadratic curves (curveSign = -1 left, +1 right)!
  for (const t of visibleThreads) {
    const linked = t.subject_ids
      .map((sid) => subjectMap.get(sid))
      .filter((s): s is RadialSubjectNode => s !== undefined);

    if (linked.length >= 2) {
      // Order subjects deterministically by angle relative to thread so left/right opposition is clean
      const ordered = [...linked].sort((a, b) => a.angle - b.angle);
      ordered.forEach((s, idx) => {
        const curveSign: -1 | 1 = idx % 2 === 0 ? -1 : 1;
        const curve = computeQuadraticCurve(
          s.x,
          s.y,
          t.x,
          t.y,
          curveSign,
          0.26,
          26,
          90
        );
        edges.push({
          id: `sub:${s.id}->${t.id}`,
          from_id: s.id,
          to_id: t.id,
          kind: "subject_membership",
          x1: s.x,
          y1: s.y,
          x2: t.x,
          y2: t.y,
          cx: curve.cx,
          cy: curve.cy,
          midX: curve.midX,
          midY: curve.midY,
          curveSign,
          color_token: s.color_token,
          isDashed: t.isDraft,
        });
      });
    } else if (linked.length === 1) {
      const s = linked[0]!;
      const diff = shortestAngleDiff(s.angle, t.angle);
      const curveSign: -1 | 0 | 1 = diff > 0.03 ? 1 : diff < -0.03 ? -1 : 0;
      const curve = computeQuadraticCurve(
        s.x,
        s.y,
        t.x,
        t.y,
        curveSign,
        0.14,
        10,
        42
      );
      edges.push({
        id: `sub:${s.id}->${t.id}`,
        from_id: s.id,
        to_id: t.id,
        kind: "subject_membership",
        x1: s.x,
        y1: s.y,
        x2: t.x,
        y2: t.y,
        cx: curve.cx,
        cy: curve.cy,
        midX: curve.midX,
        midY: curve.midY,
        curveSign,
        color_token: s.color_token,
        isDashed: t.isDraft,
      });
    }
  }

  // 6d. Cross-thread compare links (dotted arcs with compare marker)
  for (const cross of graph.cross_links) {
    const fromNode = visibleThreadMap.get(cross.from_thread_id);
    const toNode = visibleThreadMap.get(cross.to_thread_id);
    if (!fromNode || !toNode) continue;

    const curve = computeOutwardCurve(
      fromNode.x,
      fromNode.y,
      toNode.x,
      toNode.y,
      hub.x,
      hub.y,
      0.28
    );

    edges.push({
      id: `cross:${cross.link.id}`,
      from_id: cross.from_thread_id,
      to_id: cross.to_thread_id,
      kind: "cross_compare",
      x1: fromNode.x,
      y1: fromNode.y,
      x2: toNode.x,
      y2: toNode.y,
      cx: curve.cx,
      cy: curve.cy,
      midX: curve.midX,
      midY: curve.midY,
      curveSign: curve.curveSign,
      isDotted: true,
      label: cross.link.label,
      crossLink: cross,
    });
  }

  // 7. Compute bounding box & orbit rings
  let minX = hub.x - hub.radius;
  let maxX = hub.x + hub.radius;
  let minY = hub.y - hub.radius;
  let maxY = hub.y + hub.radius;
  let maxThreadOrbit = ring2Radius;

  const expand = (x: number, y: number, pad: number) => {
    if (x - pad < minX) minX = x - pad;
    if (x + pad > maxX) maxX = x + pad;
    if (y - pad < minY) minY = y - pad;
    if (y + pad > maxY) maxY = y + pad;
  };

  for (const s of subjects) expand(s.x, s.y, s.radius + 48);
  for (const p of portals) expand(p.x, p.y, p.radius + 54);
  for (const t of visibleThreads) {
    expand(t.x, t.y, t.radius + 52);
    const dist = Math.hypot(t.x - hub.x, t.y - hub.y);
    if (dist > maxThreadOrbit) maxThreadOrbit = dist;
  }

  const bounds: GraphBounds = {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(200, maxX - minX),
    height: Math.max(200, maxY - minY),
  };

  const orbitRings: OrbitRing[] = [
    { radius: ring1Radius, kind: "ring1" },
    { radius: ring2Radius, kind: "ring2" },
  ];
  if (maxThreadOrbit > ring2Radius + 80) {
    orbitRings.push({ radius: Math.round(maxThreadOrbit), kind: "outer" });
  }

  const visibleNodeCount =
    1 + subjects.length + portals.length + visibleThreads.length;
  const recommendedRenderer =
    visibleNodeCount >= canvasThreshold ? "canvas" : "svg";

  return {
    hub,
    subjects,
    threads: visibleThreads,
    allThreads,
    portals,
    edges,
    orbitRings,
    bounds,
    ring1Radius,
    ring2Radius,
    visibleNodeCount,
    recommendedRenderer,
  };
}

/**
 * Backwards-compatible wrapper preserving the Phase 0 shell signature.
 */
export function computeHubRadialLayout(
  graph: HubGraphResponse,
  radius: number = 185
): RadialHubLayout {
  return computeRadialHubLayout(graph, { ring1Radius: radius });
}
