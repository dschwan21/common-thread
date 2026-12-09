import type { HubGraphResponse, SubjectColorToken } from "@common-thread/schema";

export interface Point2D {
  x: number;
  y: number;
}

export interface RadialSubjectNode {
  id: string;
  title: string;
  color_token: SubjectColorToken;
  angle: number;
  x: number;
  y: number;
}

export interface RadialThreadNode {
  id: string;
  title: string;
  subject_ids: string[];
  color_tokens: SubjectColorToken[];
  entry_count: number;
  response_count: number;
  key_moment_count: number;
  x: number;
  y: number;
}

/** FIX #1: Child Hubs render as distinct double-ring portal nodes orbiting the hub. */
export interface RadialPortalNode {
  id: string;
  title: string;
  thread_count: number;
  subject_count: number;
  x: number;
  y: number;
  is_portal: true;
}

export interface RadialEdge {
  id: string;
  from_id: string;
  to_id: string;
  kind: "subject_membership" | "cross_compare" | "child_portal";
  label?: string;
}

export interface HubRadialLayout {
  subjects: RadialSubjectNode[];
  threads: RadialThreadNode[];
  portals: RadialPortalNode[];
  edges: RadialEdge[];
}

/**
 * Deterministic radial Hub Graph layout shell.
 * Places subjects around a central ring, threads near the centroid of their
 * associated subjects (so multi-subject threads sit cleanly between subjects),
 * and child hubs as outer double-ring portal nodes.
 */
export function computeHubRadialLayout(
  graph: HubGraphResponse,
  radius: number = 220
): HubRadialLayout {
  const subjectMap = new Map<string, RadialSubjectNode>();
  const subjectCount = Math.max(1, graph.subjects.length);

  const subjects: RadialSubjectNode[] = graph.subjects.map((subject, idx) => {
    const angle = (idx / subjectCount) * Math.PI * 2 - Math.PI / 2;
    const node: RadialSubjectNode = {
      id: subject.id,
      title: subject.title,
      color_token: subject.color_token,
      angle,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
    };
    subjectMap.set(subject.id, node);
    return node;
  });

  const edges: RadialEdge[] = [];
  const threads: RadialThreadNode[] = graph.threads.map((item, idx) => {
    const linkedSubjects = item.subject_ids
      .map((sid) => subjectMap.get(sid))
      .filter((s): s is RadialSubjectNode => s !== undefined);

    let x = 0;
    let y = 0;
    if (linkedSubjects.length === 1) {
      const s = linkedSubjects[0]!;
      const spreadAngle = s.angle + (((idx % 5) - 2) * 0.14);
      const r = radius * 1.48 + (idx % 3) * 28;
      x = Math.cos(spreadAngle) * r;
      y = Math.sin(spreadAngle) * r;
    } else if (linkedSubjects.length > 1) {
      // Multi-subject thread sits between its subjects at mid-outer radius
      const cx =
        linkedSubjects.reduce((sum, s) => sum + s.x, 0) / linkedSubjects.length;
      const cy =
        linkedSubjects.reduce((sum, s) => sum + s.y, 0) / linkedSubjects.length;
      const mag = Math.hypot(cx, cy) || 1;
      const r = radius * 1.15;
      x = (cx / mag) * r;
      y = (cy / mag) * r;
    } else {
      const angle = (idx / Math.max(1, graph.threads.length)) * Math.PI * 2;
      x = Math.cos(angle) * radius * 0.65;
      y = Math.sin(angle) * radius * 0.65;
    }

    for (const s of linkedSubjects) {
      edges.push({
        id: `sub:${s.id}->${item.thread.id}`,
        from_id: s.id,
        to_id: item.thread.id,
        kind: "subject_membership",
      });
    }

    return {
      id: item.thread.id,
      title: item.thread.title,
      subject_ids: item.subject_ids,
      color_tokens: linkedSubjects.map((s) => s.color_token),
      entry_count: item.entry_count,
      response_count: item.response_count,
      key_moment_count: item.key_moment_count,
      x,
      y,
    };
  });

  const portals: RadialPortalNode[] = graph.child_hubs.map((child, idx) => {
    const angle =
      (idx / Math.max(1, graph.child_hubs.length)) * Math.PI * 2 + Math.PI / 6;
    const portalRadius = radius * 1.85;
    const portal: RadialPortalNode = {
      id: child.hub.id,
      title: child.hub.title,
      thread_count: child.thread_count,
      subject_count: child.subject_count,
      x: Math.cos(angle) * portalRadius,
      y: Math.sin(angle) * portalRadius,
      is_portal: true,
    };
    edges.push({
      id: `portal:${graph.hub.id}->${child.hub.id}`,
      from_id: graph.hub.id,
      to_id: child.hub.id,
      kind: "child_portal",
    });
    return portal;
  });

  for (const cross of graph.cross_links) {
    edges.push({
      id: `cross:${cross.link.id}`,
      from_id: cross.from_thread_id,
      to_id: cross.to_thread_id,
      kind: "cross_compare",
      label: cross.link.label,
    });
  }

  return { subjects, threads, portals, edges };
}
