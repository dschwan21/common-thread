import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createInMemoryRepository } from "@common-thread/schema";
import {
  createSeededDataset,
  generateStressHub,
  SEED_IDS,
} from "@common-thread/fixtures";
import {
  CANVAS_NODE_THRESHOLD,
  HubGraphCanvas,
  HubGraphSidePanel,
  HubIndexView,
  computeFitViewport,
  computeRadialHubLayout,
  hitTestGraphNode,
  screenToWorld,
  shortestAngleDiff,
  shouldShowThreadLabel,
  sortHubIndexThreads,
  worldToScreen,
  type ThreadPreviewMeta,
} from "../src/index.js";

function loadHousingGraph(asMember: boolean = true) {
  const repo = createInMemoryRepository(createSeededDataset());
  const graph = repo.getHubGraph(SEED_IDS.hubs.housingPolicy, {
    userId: asMember ? SEED_IDS.users.mayaChen : null,
  });
  if (!graph) {
    throw new Error("Expected seeded Housing policy hub graph");
  }
  return graph;
}

function loadStressGraph(nodeCount: number = 300) {
  const stress = generateStressHub(nodeCount);
  const repo = createInMemoryRepository(stress.snapshot);
  const graph = repo.getHubGraph(stress.rootHubId, { userId: null });
  if (!graph) {
    throw new Error("Expected generated stress hub graph");
  }
  return graph;
}

describe("@common-thread/graph — radial layout & acceptance tests", () => {
  it("computes deterministic radial layout & preserves saved positions verbatim (A1)", () => {
    const graph = loadHousingGraph(true);

    const layoutA = computeRadialHubLayout(graph);
    const layoutB = computeRadialHubLayout(graph);

    expect(layoutA.hub.x).toBe(0);
    expect(layoutA.hub.y).toBe(0);
    expect(layoutA.subjects).toHaveLength(4);
    expect(layoutA.recommendedRenderer).toBe("svg");

    // Exact determinism across invocations
    expect(layoutA.subjects.map((s) => [s.id, s.x, s.y])).toEqual(
      layoutB.subjects.map((s) => [s.id, s.x, s.y])
    );
    expect(layoutA.threads.map((t) => [t.id, t.x, t.y])).toEqual(
      layoutB.threads.map((t) => [t.id, t.x, t.y])
    );
    expect(layoutA.portals.map((p) => [p.id, p.x, p.y])).toEqual(
      layoutB.portals.map((p) => [p.id, p.x, p.y])
    );

    // Node radius scales with entry_count (Rent-pricing software has 5 entries vs 1 entry threads)
    const rps = layoutA.threads.find(
      (t) => t.id === SEED_IDS.threads.rentPricingSoftware
    );
    const eviction = layoutA.threads.find(
      (t) => t.id === SEED_IDS.threads.evictionNoticeHearings
    );
    expect(rps).toBeDefined();
    expect(eviction).toBeDefined();
    expect(rps!.radius).toBeGreaterThan(eviction!.radius);

    // Saved positions honored verbatim for hub, subject, portal, and thread
    const savedLayout = computeRadialHubLayout(graph, {
      savedPositions: {
        [SEED_IDS.hubs.housingPolicy]: { x: 12, y: -18 },
        [SEED_IDS.subjects.senCalloway]: { x: 111, y: -222 },
        [SEED_IDS.threads.rentPricingSoftware]: { x: 333, y: 444 },
        [SEED_IDS.hubs.municipalZoningReform]: { x: -250, y: 150 },
      },
    });

    expect(savedLayout.hub.x).toBe(12);
    expect(savedLayout.hub.y).toBe(-18);
    expect(savedLayout.hub.pinned).toBe(true);

    const savedSub = savedLayout.subjects.find(
      (s) => s.id === SEED_IDS.subjects.senCalloway
    );
    expect(savedSub).toMatchObject({ x: 111, y: -222, pinned: true });

    const savedThread = savedLayout.threads.find(
      (t) => t.id === SEED_IDS.threads.rentPricingSoftware
    );
    expect(savedThread).toMatchObject({ x: 333, y: 444, pinned: true });

    const savedPortal = savedLayout.portals.find(
      (p) => p.id === SEED_IDS.hubs.municipalZoningReform
    );
    expect(savedPortal).toMatchObject({ x: -250, y: 150, pinned: true });
  });

  it("places multi-subject threads at midpoint with opposing quadratic curves & renders dotted compare link (A1)", () => {
    const graph = loadHousingGraph(true);
    const layout = computeRadialHubLayout(graph);

    const calloway = layout.subjects.find(
      (s) => s.id === SEED_IDS.subjects.senCalloway
    )!;
    const rentControl = layout.subjects.find(
      (s) => s.id === SEED_IDS.subjects.rentControl
    )!;
    const rps = layout.threads.find(
      (t) => t.id === SEED_IDS.threads.rentPricingSoftware
    )!;

    expect(rps.isMultiSubject).toBe(true);
    expect(rps.color_tokens).toEqual(["subject-red", "subject-gold"]);

    // Positioned near the angular midpoint between Sen. Calloway and Rent control
    const midAngle = Math.atan2(
      Math.sin(calloway.angle) + Math.sin(rentControl.angle),
      Math.cos(calloway.angle) + Math.cos(rentControl.angle)
    );
    expect(Math.abs(shortestAngleDiff(midAngle, rps.angle))).toBeLessThan(0.35);

    // Two opposing quadratic Bézier curves (one left -1, one right +1)
    const membershipEdges = layout.edges.filter(
      (e) =>
        e.kind === "subject_membership" &&
        e.to_id === SEED_IDS.threads.rentPricingSoftware
    );
    expect(membershipEdges).toHaveLength(2);
    const signs = membershipEdges.map((e) => e.curveSign).sort((a, b) => a - b);
    expect(signs).toEqual([-1, 1]);
    // Control points should genuinely diverge from straight midpoints
    for (const edge of membershipEdges) {
      const straightMidX = (edge.x1 + edge.x2) * 0.5;
      const straightMidY = (edge.y1 + edge.y2) * 0.5;
      expect(Math.hypot(edge.cx - straightMidX, edge.cy - straightMidY)).toBeGreaterThan(
        15
      );
    }

    // Dotted compare link between Landlord lobbying and Rent-pricing software
    const compareEdge = layout.edges.find(
      (e) =>
        e.kind === "cross_compare" &&
        ((e.from_id === SEED_IDS.threads.landlordLobbying &&
          e.to_id === SEED_IDS.threads.rentPricingSoftware) ||
          (e.to_id === SEED_IDS.threads.landlordLobbying &&
            e.from_id === SEED_IDS.threads.rentPricingSoftware))
    );
    expect(compareEdge).toBeDefined();
    expect(compareEdge!.isDotted).toBe(true);
    expect(Number.isFinite(compareEdge!.midX)).toBe(true);
    expect(Number.isFinite(compareEdge!.midY)).toBe(true);
  });

  it("generates distinct double-ring child hub portal node for Municipal Zoning Reform (FIX #1)", () => {
    const graph = loadHousingGraph(true);
    const layout = computeRadialHubLayout(graph);

    expect(layout.portals).toHaveLength(1);
    const portal = layout.portals[0]!;
    expect(portal.id).toBe(SEED_IDS.hubs.municipalZoningReform);
    expect(portal.title).toBe("Municipal Zoning Reform");
    expect(portal.is_portal).toBe(true);
    expect(portal.innerRadius).toBeLessThan(portal.radius);
    expect(portal.radius - portal.innerRadius).toBeGreaterThanOrEqual(5);

    const portalEdge = layout.edges.find(
      (e) => e.kind === "child_portal" && e.to_id === portal.id
    );
    expect(portalEdge).toBeDefined();
  });

  it("filters threads cleanly on subject fold/unfold while preserving multi-subject visibility (A3)", () => {
    const graph = loadHousingGraph(true);
    const unfolded = computeRadialHubLayout(graph);

    // Fold Tenant law -> hides Eviction notice hearings + Draft FOIA Follow-up (2 threads)
    const foldedTenant = computeRadialHubLayout(graph, {
      foldedSubjectIds: [SEED_IDS.subjects.tenantLaw],
    });
    const tenantSub = foldedTenant.subjects.find(
      (s) => s.id === SEED_IDS.subjects.tenantLaw
    )!;
    expect(tenantSub.folded).toBe(true);
    expect(tenantSub.hiddenThreadCount).toBe(2);
    expect(
      foldedTenant.threads.some(
        (t) => t.id === SEED_IDS.threads.evictionNoticeHearings
      )
    ).toBe(false);
    expect(
      foldedTenant.threads.some(
        (t) => t.id === SEED_IDS.threads.draftFoiaFollowUp
      )
    ).toBe(false);
    expect(foldedTenant.threads.length).toBe(unfolded.threads.length - 2);

    // Fold Zoning -> hides Upzoning ballot measures (1 thread)
    const foldedZoning = computeRadialHubLayout(graph, {
      foldedSubjectIds: [SEED_IDS.subjects.zoning],
    });
    const zoningSub = foldedZoning.subjects.find(
      (s) => s.id === SEED_IDS.subjects.zoning
    )!;
    expect(zoningSub.folded).toBe(true);
    expect(zoningSub.hiddenThreadCount).toBe(1);
    expect(foldedZoning.threads.length).toBe(unfolded.threads.length - 1);

    // Fold Sen. Calloway ONLY -> hides Landlord lobbying, keeps Rent-pricing software (also in Rent control)
    const foldedCalloway = computeRadialHubLayout(graph, {
      foldedSubjectIds: [SEED_IDS.subjects.senCalloway],
    });
    expect(
      foldedCalloway.threads.some((t) => t.id === SEED_IDS.threads.landlordLobbying)
    ).toBe(false);
    expect(
      foldedCalloway.threads.some((t) => t.id === SEED_IDS.threads.rentPricingSoftware)
    ).toBe(true);

    // Fold BOTH Sen. Calloway and Rent control -> hides Rent-pricing software too
    const foldedBoth = computeRadialHubLayout(graph, {
      foldedSubjectIds: [
        SEED_IDS.subjects.senCalloway,
        SEED_IDS.subjects.rentControl,
      ],
    });
    expect(
      foldedBoth.threads.some((t) => t.id === SEED_IDS.threads.rentPricingSoftware)
    ).toBe(false);
  });

  it("computes 300-node stress hub layout in < 100ms and triggers Canvas mode >= 150 nodes (A4)", () => {
    const stressGraph = loadStressGraph(300);

    const t0 = performance.now();
    const layout = computeRadialHubLayout(stressGraph);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(100);
    expect(layout.visibleNodeCount).toBeGreaterThanOrEqual(CANVAS_NODE_THRESHOLD);
    expect(layout.visibleNodeCount).toBe(301); // 1 hub + 300 nodes (6 subjects + portals + threads)
    expect(layout.recommendedRenderer).toBe("canvas");

    // Verify determinism on 300-node stress hub too
    const layout2 = computeRadialHubLayout(stressGraph);
    expect(layout.threads[0]!.x).toBe(layout2.threads[0]!.x);
    expect(layout.threads[200]!.y).toBe(layout2.threads[200]!.y);

    // Progressive label reveal at low zoom hides non-selected regular threads, reveals at high zoom
    const regularThread = layout.threads.find(
      (t) => !t.isMultiSubject && t.key_moment_count === 0 && t.entry_count <= 2
    )!;
    expect(
      shouldShowThreadLabel(regularThread, 0.45, layout.threads.length, {})
    ).toBe(false);
    expect(
      shouldShowThreadLabel(regularThread, 1.35, layout.threads.length, {})
    ).toBe(true);
    expect(
      shouldShowThreadLabel(regularThread, 0.45, layout.threads.length, {
        searchMatched: true,
      })
    ).toBe(true);
  });

  it("sorts Index view threads accurately by name, recent, and size (A5)", () => {
    const graph = loadHousingGraph(true);

    // Sort by name (alphabetical)
    const byName = sortHubIndexThreads(graph.threads, "name");
    const titles = byName.map((t) => t.thread.title);
    expect(titles).toEqual(
      [...titles].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))
    );

    // Sort by size (entry_count descending)
    const bySize = sortHubIndexThreads(graph.threads, "size");
    for (let i = 1; i < bySize.length; i++) {
      expect(bySize[i - 1]!.entry_count).toBeGreaterThanOrEqual(
        bySize[i]!.entry_count
      );
    }
    expect(bySize[0]!.thread.id).toBe(SEED_IDS.threads.rentPricingSoftware);

    // Sort by recent using explicit metadata timestamps
    const meta: Record<string, ThreadPreviewMeta> = {
      [SEED_IDS.threads.evictionNoticeHearings]: {
        latestUpdate: "2025-02-20T00:00:00.000Z",
      },
      [SEED_IDS.threads.landlordLobbying]: {
        latestUpdate: "2025-02-18T00:00:00.000Z",
      },
      [SEED_IDS.threads.rentPricingSoftware]: {
        latestUpdate: "2025-02-10T00:00:00.000Z",
      },
    };
    const byRecent = sortHubIndexThreads(graph.threads, "recent", meta);
    expect(byRecent[0]!.thread.id).toBe(SEED_IDS.threads.evictionNoticeHearings);
    expect(byRecent[1]!.thread.id).toBe(SEED_IDS.threads.landlordLobbying);
  });

  it("round-trips screen/world transforms and hit-tests graph nodes cleanly", () => {
    const graph = loadHousingGraph(true);
    const layout = computeRadialHubLayout(graph);
    const vp = computeFitViewport(layout.bounds, 1000, 700);

    const rps = layout.threads.find(
      (t) => t.id === SEED_IDS.threads.rentPricingSoftware
    )!;
    const screenPt = worldToScreen(rps.x, rps.y, vp, 1000, 700);
    const worldPt = screenToWorld(screenPt.x, screenPt.y, vp, 1000, 700);

    expect(worldPt.x).toBeCloseTo(rps.x, 5);
    expect(worldPt.y).toBeCloseTo(rps.y, 5);

    const hit = hitTestGraphNode(worldPt.x, worldPt.y, layout);
    expect(hit?.id).toBe(rps.id);
    expect(hit?.kind).toBe("thread");

    const portal = layout.portals[0]!;
    expect(hitTestGraphNode(portal.x, portal.y, layout)?.kind).toBe("portal");
    expect(hitTestGraphNode(layout.hub.x, layout.hub.y, layout)?.kind).toBe("hub");
  });

  it("renders HubGraphCanvas in SVG mode (<150 nodes) with search highlight (D1), folded badge (A3), and Canvas mode (>=150 nodes, A4)", () => {
    const housingGraph = loadHousingGraph(true);

    // SVG mode with Search Topic Scan overlay + folded Zoning subject (keeps Tenant law draft visible)
    const svgHtml = renderToStaticMarkup(
      React.createElement(HubGraphCanvas, {
        graph: housingGraph,
        selectedThreadId: SEED_IDS.threads.rentPricingSoftware,
        foldedSubjectIds: [SEED_IDS.subjects.zoning],
        searchMatches: { [SEED_IDS.threads.rentPricingSoftware]: 9 },
        width: 960,
        height: 640,
      })
    );

    expect(svgHtml).toContain('data-renderer="svg"');
    expect(svgHtml).toContain('role="application"');
    expect(svgHtml).toContain("9 matches");
    expect(svgHtml).toContain('data-node-kind="portal"');
    expect(svgHtml).toContain("Municipal Zoning Reform");
    expect(svgHtml).toContain('data-edge-kind="cross_compare"');
    expect(svgHtml).toContain('data-folded="true"');
    expect(svgHtml).toContain('data-draft="true"');

    // Canvas mode automatically selected for 300-node stress hub
    const stressGraph = loadStressGraph(300);
    const canvasHtml = renderToStaticMarkup(
      React.createElement(HubGraphCanvas, {
        graph: stressGraph,
        width: 1200,
        height: 800,
      })
    );
    expect(canvasHtml).toContain('data-renderer="canvas"');
    expect(canvasHtml).toContain("<canvas");
    expect(canvasHtml).toContain("Canvas mode");
    expect(canvasHtml).toContain("Graph minimap");
  });

  it("renders HubIndexView (A5) and HubGraphSidePanel with Gelasio quote & plain-language key (I2)", () => {
    const housingGraph = loadHousingGraph(true);
    const meta: Record<string, ThreadPreviewMeta> = {
      [SEED_IDS.threads.rentPricingSoftware]: {
        dateSpan: "Mar 2021 – Oct 2024",
        newCount: 2,
        isNew: true,
        latestQuote:
          "Modern pricing analytics software is simply market discovery by another name.",
        latestQuoteSource: "State Housing Forum",
        latestQuoteDate: "Oct 14, 2024",
      },
    };

    const indexHtml = renderToStaticMarkup(
      React.createElement(HubIndexView, {
        graph: housingGraph,
        threadMeta: meta,
        searchMatches: { [SEED_IDS.threads.rentPricingSoftware]: 9 },
        sortBy: "size",
      })
    );
    expect(indexHtml).toContain('data-testid="hub-index-view"');
    expect(indexHtml).toContain("Municipal Zoning Reform");
    expect(indexHtml).toContain("Mar 2021 – Oct 2024");
    expect(indexHtml).toContain("New (2)");
    expect(indexHtml).toContain("Draft");
    expect(indexHtml).toContain("9 matches");

    const panelHtml = renderToStaticMarkup(
      React.createElement(HubGraphSidePanel, {
        graph: housingGraph,
        selectedThreadId: SEED_IDS.threads.rentPricingSoftware,
        threadMeta: meta,
        searchMatches: { [SEED_IDS.threads.rentPricingSoftware]: 9 },
      })
    );
    expect(panelHtml).toContain('data-testid="thread-preview-card"');
    expect(panelHtml).toContain("Gelasio");
    expect(panelHtml).toContain("Modern pricing analytics software");
    expect(panelHtml).toContain("Open thread");
    expect(panelHtml).toContain("Ask this thread");
    expect(panelHtml).toContain('data-testid="hub-graph-symbol-key"');
    expect(panelHtml).toContain("Size = entries");
    expect(panelHtml).toContain("Double ring = child hub");
    expect(panelHtml).toContain("Dashed = draft");
    expect(panelHtml).toContain("Dotted = compare link");
  });
});
