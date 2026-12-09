import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ENTRY_KINDS } from "@common-thread/schema";
import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  EmptyState,
  EntryKindIcon,
  ErrorState,
  GlassPanel,
  LoadingState,
  MESSAGES,
  Modal,
  OfflineBanner,
  RailStop,
  SearchBar,
  SegmentedControl,
  StudioDrawer,
  SymbolKey,
  ThemeProvider,
  VoiceBlock,
  useTheme,
} from "../src/index.js";

describe("@common-thread/ui React Components", () => {
  it("provides ThemeProvider with immersiveGraph defaulting to true", () => {
    function ThemeProbe() {
      const theme = useTheme();
      return (
        <div
          data-mode={theme.mode}
          data-resolved={theme.resolvedTheme}
          data-immersive={String(theme.immersiveGraph)}
          data-effective={theme.effectiveTheme}
        />
      );
    }

    const readingHtml = renderToStaticMarkup(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    expect(readingHtml).toContain('data-mode="system"');
    expect(readingHtml).toContain('data-immersive="true"');
    expect(readingHtml).toContain('data-effective="light"');

    const graphHtml = renderToStaticMarkup(
      <ThemeProvider defaultMode="light" defaultSurface="graph">
        <ThemeProbe />
      </ThemeProvider>,
    );
    expect(graphHtml).toContain('data-resolved="light"');
    expect(graphHtml).toContain('data-effective="dark"');
  });

  it("renders Button, SegmentedControl, Badge, Card, GlassPanel, and Breadcrumb cleanly", () => {
    const html = renderToStaticMarkup(
      <div>
        <Button variant="primary" loading>
          Publish
        </Button>
        <SegmentedControl
          ariaLabel="View mode"
          value="reader"
          onChange={() => {}}
          options={[
            { value: "line", label: "Line" },
            { value: "reader", label: "Reader" },
            { value: "sources", label: "Sources" },
          ]}
        />
        <Badge variant="draft">Draft</Badge>
        <Badge variant="subject" subjectToken="subject-gold" subjectIndex={7}>
          Rent control
        </Badge>
        <Card>Card body</Card>
        <GlassPanel>Glass body</GlassPanel>
        <Breadcrumb
          items={[
            { id: "space", label: "civic-record", href: "/spaces/civic-record" },
            { id: "hub", label: "Housing policy", href: "/spaces/civic-record/hubs/1" },
            { id: "child", label: "Municipal Zoning Reform" },
          ]}
        />
      </div>,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('data-subject-token="subject-gold"');
    expect(html).toContain('data-subject-pattern="dashed"');
    expect(html).toContain("ct-glass-panel");
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Municipal Zoning Reform");
  });

  it("renders VoiceBlock with distinct semantic framing for all voices (Principle 2)", () => {
    const sourceHtml = renderToStaticMarkup(
      <VoiceBlock
        voice="source"
        quoteScale="compare"
        attribution="Sen. Calloway"
        meta="Oct 14, 2024"
        versionLabel="v2"
      >
        We must carefully examine rent-pricing software.
      </VoiceBlock>,
    );
    expect(sourceHtml).toContain('data-voice="source"');
    expect(sourceHtml).toContain("<blockquote");
    expect(sourceHtml).toContain("ct-voice-source--compare");
    expect(sourceHtml).toContain(MESSAGES.voices.source.label);

    const authorHtml = renderToStaticMarkup(
      <VoiceBlock voice="author" attribution="Maya Chen">
        This contradicts his March 2021 floor remarks.
      </VoiceBlock>,
    );
    expect(authorHtml).toContain('data-voice="author"');
    expect(authorHtml).toContain("ct-voice-author");
    expect(authorHtml).not.toContain("<blockquote");

    const withdrawnHtml = renderToStaticMarkup(
      <VoiceBlock voice="reader" withdrawn>
        Snapshot text preserved.
      </VoiceBlock>,
    );
    expect(withdrawnHtml).toContain('data-voice="reader"');
    expect(withdrawnHtml).toContain(MESSAGES.history.sourceWithdrawn);

    const machineHtml = renderToStaticMarkup(
      <VoiceBlock voice="machine">
        3 matching passages found across 2 threads.
      </VoiceBlock>,
    );
    expect(machineHtml).toContain('data-voice="machine"');
    expect(machineHtml).toContain(MESSAGES.voices.machine.label);
  });

  it("renders distinct accessible SVG icons for all 8 EntryKinds (Principle 3)", () => {
    const svgOutputs = new Set<string>();
    for (const kind of ENTRY_KINDS) {
      const html = renderToStaticMarkup(<EntryKindIcon kind={kind} />);
      expect(html).toContain(`data-entry-kind="${kind}"`);
      expect(html).toContain(`aria-label="${MESSAGES.entryKinds[kind].label}"`);
      expect(html).toContain(`<title>${MESSAGES.entryKinds[kind].label}</title>`);
      svgOutputs.add(html);

      const withLabel = renderToStaticMarkup(
        <EntryKindIcon kind={kind} showLabel />,
      );
      expect(withLabel).toContain(`<span>${MESSAGES.entryKinds[kind].label}</span>`);
      expect(withLabel).toContain('aria-hidden="true"');
    }
    expect(svgOutputs.size).toBe(ENTRY_KINDS.length);
  });

  it("renders plain-language SymbolKey for Graph and Rail symbols (Acceptance Test I2)", () => {
    const graphKey = renderToStaticMarkup(<SymbolKey variant="graph" />);
    expect(graphKey).toContain(MESSAGES.symbols.graphHeading);
    expect(graphKey).toContain(MESSAGES.symbols.graph.childHubPortal.label);
    expect(graphKey).toContain(MESSAGES.symbols.graph.draftNode.label);
    expect(graphKey).toContain(MESSAGES.symbols.graph.compareArc.label);

    const railKey = renderToStaticMarkup(<SymbolKey variant="rail" />);
    expect(railKey).toContain(MESSAGES.symbols.railHeading);
    expect(railKey).toContain(MESSAGES.symbols.rail.sourceStop.label);
    expect(railKey).toContain(MESSAGES.symbols.rail.authorStop.label);
    expect(railKey).toContain(MESSAGES.symbols.rail.draftStop.label);
    expect(railKey).toContain(MESSAGES.symbols.rail.activeStop.label);
  });

  it("renders RailStop states: source ring, author filled dot, draft dashed ring, and active ink ring", () => {
    const source = renderToStaticMarkup(<RailStop kind="source" />);
    const author = renderToStaticMarkup(<RailStop kind="author" />);
    const draft = renderToStaticMarkup(<RailStop kind="draft" />);
    const active = renderToStaticMarkup(
      <RailStop kind="source" active onClick={() => {}} />,
    );

    expect(source).toContain('data-rail-stop="source"');
    expect(author).toContain('data-rail-stop="author"');
    expect(draft).toContain('data-rail-stop="draft"');
    expect(draft).toContain("stroke-dasharray");
    expect(active).toContain('data-active="true"');
    expect(active).toContain('aria-current="step"');
  });

  it("renders SearchBar with Auto/Topic/Question modes, scope chip, notes toggle, and '/' hint", () => {
    const html = renderToStaticMarkup(
      <SearchBar
        query=""
        onQueryChange={() => {}}
        mode="auto"
        onModeChange={() => {}}
        scopeLabel="Housing policy"
        onClearScope={() => {}}
        includeAuthorNotes={true}
        onIncludeAuthorNotesChange={() => {}}
        onSubmit={() => {}}
      />,
    );

    expect(html).toContain('role="search"');
    expect(html).toContain("Housing policy");
    expect(html).toContain(MESSAGES.search.modes.auto);
    expect(html).toContain(MESSAGES.search.modes.topic);
    expect(html).toContain(MESSAGES.search.modes.question);
    expect(html).toContain(MESSAGES.search.includeAuthorNotes);
    expect(html).toContain("<kbd");
  });

  it("renders StudioDrawer collapsible shell with all 4 tabs and labeled v2 Cited Briefings slot (FIX #5)", () => {
    const closedHtml = renderToStaticMarkup(<StudioDrawer defaultOpen={false} />);
    expect(closedHtml).toContain(MESSAGES.studio.openDrawer);
    expect(closedHtml).toContain('aria-expanded="false"');

    const openHtml = renderToStaticMarkup(
      <StudioDrawer
        defaultOpen={true}
        defaultTab="disagreements"
        counts={{ suggested: 3, disagreements: 2 }}
      />,
    );
    expect(openHtml).toContain('data-studio-drawer="open"');
    expect(openHtml).toContain('role="tablist"');
    expect(openHtml).toContain(MESSAGES.studio.tabs.ask);
    expect(openHtml).toContain(MESSAGES.studio.tabs.listen);
    expect(openHtml).toContain(MESSAGES.studio.tabs.suggested);
    expect(openHtml).toContain(MESSAGES.studio.tabs.disagreements);
    expect(openHtml).toContain('data-studio-v2-slot="true"');
    expect(openHtml).toContain(MESSAGES.studio.v2SlotTitle);
    expect(openHtml).toContain(MESSAGES.studio.v2SlotBadge);
  });

  it("renders EmptyState, LoadingState, ErrorState, OfflineBanner, and Modal with proper ARIA roles", () => {
    const html = renderToStaticMarkup(
      <div>
        <EmptyState />
        <LoadingState />
        <ErrorState onRetry={() => {}} details="HTTP 503" />
        <OfflineBanner offline={true} />
        <Modal open={true} onClose={() => {}} title="Edit entry" description="Provide an edit note.">
          <p>Form body</p>
        </Modal>
      </div>,
    );

    expect(html).toContain(MESSAGES.states.emptyTitle);
    expect(html).toContain('role="status"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("HTTP 503");
    expect(html).toContain(MESSAGES.states.offlineTitle);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Edit entry");
  });

  it("keeps 'use client' strictly on interactive client components", () => {
    const clientFiles = [
      "ThemeProvider.tsx",
      "SegmentedControl.tsx",
      "SearchBar.tsx",
      "StudioDrawer.tsx",
      "Modal.tsx",
    ];
    const serverSafeFiles = [
      "Button.tsx",
      "Badge.tsx",
      "Card.tsx",
      "GlassPanel.tsx",
      "Breadcrumb.tsx",
      "VoiceBlock.tsx",
      "EntryKindIcon.tsx",
      "SymbolKey.tsx",
      "RailStop.tsx",
      "FeedbackStates.tsx",
    ];

    for (const file of clientFiles) {
      const src = readFileSync(
        resolve(import.meta.dirname, "../src/components", file),
        "utf8",
      );
      expect(src.startsWith('"use client";'), `${file} must start with "use client"`).toBe(true);
    }

    for (const file of serverSafeFiles) {
      const src = readFileSync(
        resolve(import.meta.dirname, "../src/components", file),
        "utf8",
      );
      expect(src.includes("use client"), `${file} should remain Server-Component compatible`).toBe(false);
    }
  });
});
