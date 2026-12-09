import type {
  Hub,
  HubGraphCrossLink,
  HubGraphNodeThread,
  HubGraphPortalNode,
  HubGraphResponse,
  Subject,
  SubjectColorToken,
} from "@common-thread/schema";

export type GraphTheme = "dark" | "light";
export type GraphRendererMode = "svg" | "canvas";
export type HubIndexSortKey = "name" | "recent" | "size";

export interface Point2D {
  x: number;
  y: number;
}

export interface GraphViewport {
  /** Pan offset in screen pixels relative to container center. */
  x: number;
  y: number;
  /** Scale factor (1 = 100%). */
  zoom: number;
}

export interface GraphBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/**
 * Optional rich metadata for a thread (used by preview cards and Index view).
 * If omitted, components gracefully derive sensible defaults from HubGraphNodeThread.
 */
export interface ThreadPreviewMeta {
  dateSpan?: string;
  latestUpdate?: string;
  newCount?: number;
  isNew?: boolean;
  latestQuote?: string;
  latestQuoteSource?: string;
  latestQuoteDate?: string;
}

export type SavedNodePositions = Record<string, Point2D>;

export interface RadialLayoutOptions {
  /** Base orbit radius for Ring 1 (subjects & child hub portals). Scales up automatically for dense hubs. */
  ring1Radius?: number;
  /** Base orbit radius for Ring 2 (threads). Scales up automatically for dense hubs. */
  ring2Radius?: number;
  /** Saved coordinates to honor verbatim (merged on top of `graph.hub.position.node_positions`). */
  savedPositions?: SavedNodePositions;
  /** Subject IDs currently folded (collapsed). */
  foldedSubjectIds?: Iterable<string>;
  /** Number of collision-relaxation passes (default adapts to node count for <100ms @ 300 nodes). */
  relaxationIterations?: number;
  /** Node count threshold at or above which `recommendedRenderer` becomes `"canvas"` (default 150). */
  canvasThreshold?: number;
}

export interface RadialHubCenterNode {
  kind: "hub";
  id: string;
  title: string;
  summary: string;
  x: number;
  y: number;
  radius: number;
  pinned: boolean;
  hub: Hub;
}

export interface RadialSubjectNode {
  kind: "subject";
  id: string;
  title: string;
  color_token: SubjectColorToken;
  /** Zero-based index for dash-pattern fallback when a hub has >6 subjects. */
  subjectIndex: number;
  angle: number;
  wedgeStart: number;
  wedgeEnd: number;
  x: number;
  y: number;
  radius: number;
  threadCount: number;
  hiddenThreadCount: number;
  folded: boolean;
  pinned: boolean;
  subject: Subject;
}

export interface RadialThreadNode {
  kind: "thread";
  id: string;
  title: string;
  summary: string;
  subject_ids: string[];
  primary_subject_id: string | null;
  color_tokens: SubjectColorToken[];
  entry_count: number;
  response_count: number;
  key_moment_count: number;
  isDraft: boolean;
  isMultiSubject: boolean;
  angle: number;
  x: number;
  y: number;
  radius: number;
  collisionRadius: number;
  pinned: boolean;
  updatedAt: string;
  node: HubGraphNodeThread;
}

/** FIX #1: Child Hubs render as distinct double-ring portal nodes orbiting the hub. */
export interface RadialPortalNode {
  kind: "portal";
  id: string;
  title: string;
  summary: string;
  thread_count: number;
  subject_count: number;
  child_hub_count: number;
  angle: number;
  x: number;
  y: number;
  radius: number;
  innerRadius: number;
  pinned: boolean;
  is_portal: true;
  portal: HubGraphPortalNode;
}

export type RadialGraphNode =
  | RadialHubCenterNode
  | RadialSubjectNode
  | RadialThreadNode
  | RadialPortalNode;

export type RadialEdgeKind =
  | "hub_to_subject"
  | "subject_membership"
  | "cross_compare"
  | "child_portal";

export interface RadialEdge {
  id: string;
  from_id: string;
  to_id: string;
  kind: RadialEdgeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Quadratic Bézier control point. */
  cx: number;
  cy: number;
  /** Curve midpoint (t = 0.5) for compare markers or labels. */
  midX: number;
  midY: number;
  /** -1 for left-bowing curve, +1 for right-bowing curve, 0 for straight/gentle arc. */
  curveSign: -1 | 0 | 1;
  color_token?: SubjectColorToken;
  isDotted?: boolean;
  isDashed?: boolean;
  label?: string;
  crossLink?: HubGraphCrossLink;
}

export interface OrbitRing {
  radius: number;
  kind: "ring1" | "ring2" | "outer";
}

export interface RadialHubLayout {
  hub: RadialHubCenterNode;
  subjects: RadialSubjectNode[];
  threads: RadialThreadNode[];
  /** All threads before subject fold filtering (useful for counts & accessibility). */
  allThreads: RadialThreadNode[];
  portals: RadialPortalNode[];
  edges: RadialEdge[];
  orbitRings: OrbitRing[];
  bounds: GraphBounds;
  ring1Radius: number;
  ring2Radius: number;
  /** Total visible nodes: 1 (hub) + subjects + portals + visible threads. */
  visibleNodeCount: number;
  recommendedRenderer: GraphRendererMode;
}

/** Backwards-compatible alias for the initial shell export. */
export type HubRadialLayout = RadialHubLayout;

export interface StarPoint {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

export interface HubGraphCanvasProps {
  graph: HubGraphResponse;
  /** Optional precomputed layout; if omitted, computed deterministically from `graph` and options. */
  layout?: RadialHubLayout;
  /** Currently selected thread ID (renders dashed selection ring). */
  selectedThreadId?: string | null;
  /** Currently active/open thread ID (renders filled light node). */
  currentThreadId?: string | null;
  /** Folded subject IDs (threads exclusively in folded subjects collapse into subject badge count). */
  foldedSubjectIds?: string[];
  /** Search Topic Scan matches keyed by thread ID -> match count (triggers amber glow + pill + dimming). */
  searchMatches?: Record<string, number>;
  /** Saved node position overrides (merged on top of `graph.hub.position.node_positions`). */
  savedPositions?: SavedNodePositions;
  /** When true, dragging any node repositions it and invokes `onNodePositionChange`. */
  editable?: boolean;
  /** Surface theme (defaults to dark luminous radial surface). */
  theme?: GraphTheme;
  /** Force a specific renderer mode; otherwise automatically switches at >= 150 visible nodes. */
  rendererMode?: GraphRendererMode;
  /** Show interactive minimap (defaults to true in canvas mode or when >= 40 nodes). */
  showMinimap?: boolean;
  /** Optional externally controlled width/height (otherwise fills container via ResizeObserver). */
  width?: number;
  height?: number;
  className?: string;
  /** Emitted on single click of a thread node (opens right-hand preview card). */
  onSelectThread?: (thread: HubGraphNodeThread | null) => void;
  /** Emitted on double-click or Enter on a thread node. */
  onOpenThread?: (thread: HubGraphNodeThread) => void;
  /** Emitted on click / Enter on a subject node to fold or unfold its threads. */
  onToggleSubjectFold?: (subjectId: string) => void;
  /** Emitted on click / Enter on a child hub double-ring portal node. */
  onOpenChildHub?: (childHub: HubGraphPortalNode) => void;
  /** Emitted on click of a dotted compare link between threads. */
  onSelectCompareLink?: (crossLink: HubGraphCrossLink) => void;
  /** Emitted when a node is dragged in edit mode (`editable: true`). */
  onNodePositionChange?: (nodeId: string, position: Point2D) => void;
}

export interface HubIndexViewProps {
  graph: HubGraphResponse;
  selectedThreadId?: string | null;
  currentThreadId?: string | null;
  foldedSubjectIds?: string[];
  searchMatches?: Record<string, number>;
  threadMeta?: Record<string, ThreadPreviewMeta>;
  sortBy?: HubIndexSortKey;
  defaultSortBy?: HubIndexSortKey;
  theme?: GraphTheme;
  className?: string;
  onSortChange?: (sortBy: HubIndexSortKey) => void;
  onSelectThread?: (thread: HubGraphNodeThread) => void;
  onOpenThread?: (thread: HubGraphNodeThread) => void;
  onToggleSubjectFold?: (subjectId: string) => void;
  onOpenChildHub?: (childHub: HubGraphPortalNode) => void;
  onAskThread?: (thread: HubGraphNodeThread) => void;
}

export interface HubGraphSidePanelProps {
  graph: HubGraphResponse;
  selectedThreadId?: string | null;
  foldedSubjectIds?: string[];
  searchMatches?: Record<string, number>;
  threadMeta?: Record<string, ThreadPreviewMeta>;
  theme?: GraphTheme;
  className?: string;
  onOpenThread?: (thread: HubGraphNodeThread) => void;
  onAskThread?: (thread: HubGraphNodeThread) => void;
  onSelectThread?: (thread: HubGraphNodeThread | null) => void;
  onToggleSubjectFold?: (subjectId: string) => void;
  onFocusSubject?: (subjectId: string) => void;
  onOpenChildHub?: (childHub: HubGraphPortalNode) => void;
}
