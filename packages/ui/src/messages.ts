import type { EntryKind, SubjectColorToken } from "@common-thread/schema";

/**
 * Centralized message catalog (Rule of Engagement #4: every user-facing string
 * goes through a message catalog rather than scattering inline literals).
 */
export const MESSAGES = {
  app: {
    name: "Common Thread",
    tagline: "Primary-source research hubs, timelines, and right of reply",
    skipToContent: "Skip to main content",
  },
  nav: {
    breadcrumbLabel: "Breadcrumb",
    home: "Home",
    hub: "Hub",
    childHub: "Sub-hub",
    thread: "Thread",
    compare: "Compare",
    inbox: "Inbox",
    sources: "Sources",
    lineView: "Line",
    readerView: "Reader",
    sourcesView: "Sources",
    graphView: "Graph",
    indexView: "Index",
    openThread: "Open thread",
    openChildHub: "Open sub-hub",
    backToParentHub: "Back to parent hub",
  },
  theme: {
    label: "Appearance",
    system: "System",
    light: "Light",
    dark: "Dark",
    immersiveGraphLabel: "Immersive dark graph",
    immersiveGraphDescription:
      "Keep Hub Graph on a luminous dark canvas even in light mode.",
  },
  voices: {
    source: {
      label: "Primary Source",
      shortLabel: "Source",
      description: "Verbatim primary-source quote, transcript, or record",
    },
    author: {
      label: "Author Note",
      shortLabel: "Author",
      description: "Researcher framing and editorial commentary",
    },
    reader: {
      label: "Reader Response",
      shortLabel: "Response",
      description: "Anchored reader response with preserved snapshot",
    },
    machine: {
      label: "System / Studio",
      shortLabel: "Studio",
      description: "Automated pointers and metadata — never invents facts",
    },
  },
  entryKinds: {
    interview: {
      label: "Interview",
      description: "On-the-record Q&A or broadcast interview",
    },
    video: {
      label: "Video",
      description: "Timestamped video clip or forum recording",
    },
    record: {
      label: "Official Record",
      description: "Roll-call vote, filing, or legislative record",
    },
    book: {
      label: "Book Excerpt",
      description: "Bounded excerpt with page reference",
    },
    article: {
      label: "Article",
      description: "Journalism or scholarly excerpt with canonical link",
    },
    image: {
      label: "Image / Exhibit",
      description: "Chart, photograph, or visual exhibit",
    },
    document: {
      label: "Document",
      description: "Ordinance, brief, memo, or primer",
    },
    audio: {
      label: "Audio",
      description: "Hearing audio or spoken recording",
    },
  } satisfies Record<EntryKind, { label: string; description: string }>,
  contentRights: {
    owned: "Original / Owned",
    public_record: "Public Record",
    transcript: "Verbatim Transcript",
    third_party_excerpt: "Fair-Use Excerpt",
  },
  subjects: {
    "subject-red": "Red subject",
    "subject-gold": "Gold subject",
    "subject-blue": "Blue subject",
    "subject-green": "Green subject",
    "subject-violet": "Violet subject",
    "subject-teal": "Teal subject",
    extendedCycleHint: "Dashed or dotted rings distinguish subjects beyond six.",
    colorRuleSummary: "Color means subject only; shape means entry type.",
  } satisfies Record<SubjectColorToken, string> & {
    extendedCycleHint: string;
    colorRuleSummary: string;
  },
  symbols: {
    heading: "Symbol key",
    graphHeading: "How to read this graph",
    railHeading: "Reading rail key",
    entryKindsHeading: "Entry types (shape = type)",
    graph: {
      hubCenter: {
        label: "Hub",
        description: "Center node — the current research beat or topic.",
      },
      subjectOrbit: {
        label: "Subject",
        description: "Colored circle — click to fold or unfold its threads.",
      },
      childHubPortal: {
        label: "Sub-hub portal",
        description: "Double ring — opens a nested hub inside this beat.",
      },
      threadSize: {
        label: "Thread size",
        description: "Larger circles hold more primary-source entries.",
      },
      multiSubject: {
        label: "Multi-subject thread",
        description: "Positioned between two subjects with twin curved links.",
      },
      draftNode: {
        label: "Draft",
        description: "Dashed ring — visible only to members of this space.",
      },
      compareArc: {
        label: "Compare link",
        description: "Dotted arc connecting two statements or records to compare.",
      },
    },
    rail: {
      sourceStop: {
        label: "Source entry",
        description: "Ringed stop — a primary-source record or quote.",
      },
      authorStop: {
        label: "Author note",
        description: "Filled dot — researcher commentary or framing.",
      },
      draftStop: {
        label: "Draft entry",
        description: "Dashed ring — unpublished draft visible to space members.",
      },
      activeStop: {
        label: "Current position",
        description: "Filled ink ring — the entry you are reading now.",
      },
      keyMoment: {
        label: "Key moment",
        description: "Highlighted marker for a turning point in the timeline.",
      },
    },
  },
  search: {
    formLabel: "Search the record",
    inputPlaceholder: "Search topics or ask a question…",
    shortcutHint: "Press / to search",
    submitLabel: "Search",
    clearLabel: "Clear search",
    modes: {
      groupLabel: "Search mode",
      auto: "Auto",
      topic: "Topic",
      question: "Question",
    },
    scope: {
      label: "Scope",
      hub: "This hub",
      thread: "This thread",
      space: "This space",
      all: "All public records",
      clearScope: "Remove scope filter",
    },
    includeAuthorNotes: "Include author notes",
    commentaryLabel: "commentary",
    suggestedLabel: "suggested",
    disagreementMarker: "These two may disagree",
    noMatchTitle: "Nothing in this record mentions it",
    noMatchStats: "Searched {threads} threads, {entries} entries, and {notes} notes.",
    relatedFallbackLabel: "related, no matching words",
    matchesCount: "{count} matches",
    matchCountSingular: "1 match",
  },
  compare: {
    title: "Compare statements",
    olderLabel: "Earlier record",
    newerLabel: "Later record",
    removedLegend: "Removed or changed from earlier text",
    addedLegend: "Added in later text",
    elapsedLabel: "Time elapsed",
    viewSource: "View source record",
  },
  history: {
    versionBadge: "v{version}",
    editHistoryLabel: "Version history",
    editNoteRequired: "An edit note is required when editing a published entry.",
    sourceWithdrawn: "Source withdrawn",
    snapshotPreserved: "Anchored to {version} snapshot",
  },
  responses: {
    heading: "Responses",
    sortOrderNotice: "Source-backed responses appear first.",
    replyFlagTitle: "Author's reply",
    replyFlagCanonicalBadge: "Canonical reply",
    authorNotifiedOn: "Author notified on {date}",
    addResponse: "Respond to passage",
    addReplyFlag: "Attach Author's reply",
    responderFollowUp: "Responder follow-up",
    nonHideableNotice:
      "Right of reply is guaranteed: the quoted author's reply flag cannot be hidden.",
  },
  audio: {
    heading: "Listen",
    play: "Play",
    pause: "Pause",
    loading: "Preparing audio…",
    playbackRate: "Speed",
    voiceSourceCue: "Primary source voice",
    voiceAuthorCue: "Author note voice",
    voiceReplyCue: "Author's reply voice",
    cachedUnlimited: "Cached audio — unlimited playback",
    dailyCapReached:
      "Daily new audio generation cap reached ({used}/{limit}). Cached briefings remain unlimited.",
    transcriptSync: "Follow along with synchronized transcript",
  },
  studio: {
    title: "Studio",
    subtitle: "Grounded pointers & listening — never invents facts",
    openDrawer: "Open Studio",
    closeDrawer: "Close Studio",
    tabsLabel: "Studio tools",
    tabs: {
      ask: "Ask",
      listen: "Listen",
      suggested: "Suggested",
      disagreements: "Disagreements",
    },
    emptyAsk:
      "Ask a question to jump directly to matching entries, passages, and author notes.",
    emptyListen:
      "Play a multi-voice reading of this thread, hub, or comparison.",
    emptySuggested:
      "No suggested questions have been published for this hub yet.",
    emptyDisagreements:
      "No disagreement markers or cross-record compare links found here yet.",
    v2SlotTitle: "v2 Cited Briefings",
    v2SlotBadge: "Coming in v2",
    v2SlotDescription:
      "v1 stays strictly pointer-based. Cited multi-source briefings with inline passage anchors are reserved for v2.",
  },
  states: {
    emptyTitle: "Nothing here yet",
    emptyDescription: "There are no items to display in this view.",
    loadingLabel: "Loading",
    loadingDescription: "Fetching primary-source records…",
    errorTitle: "Something went wrong",
    errorDescription: "We could not load this part of the record.",
    retry: "Try again",
    offlineTitle: "You are offline",
    offlineDescription:
      "Changes cannot be saved until your connection returns. Cached reading views remain available.",
    offlineReconnect: "Retry connection",
  },
  modal: {
    close: "Close dialog",
  },
} as const;

export type MessageCatalog = typeof MESSAGES;

/**
 * Interpolates `{key}` placeholders in a catalog string safely.
 */
export function formatMessage(
  template: string,
  params: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key];
    return value !== undefined ? String(value) : match;
  });
}
