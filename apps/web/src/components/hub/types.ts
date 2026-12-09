import type {
  HubGraphNodeThread,
  HubGraphResponse,
  SuggestedQuestion,
} from "@common-thread/schema";

export interface EnrichedHubGraphThread extends HubGraphNodeThread {
  new_count?: number;
  date_span?: {
    earliest: string | null;
    latest: string | null;
  };
  latest_quote?: string | null;
}

export interface EnrichedHubGraphResponse extends Omit<HubGraphResponse, "threads"> {
  threads: EnrichedHubGraphThread[];
  fold_state?: Record<string, boolean>;
}

export interface SearchHighlightSpan {
  start: number;
  end: number;
  term: string;
}

export interface TopicScanThreadMatch {
  threadId: string;
  threadTitle: string;
  hubId: string;
  subjectIds: string[];
  matchCount: number;
  entryCount: number;
  passageCount: number;
  noteCount: number;
  topPassageIds: string[];
  topEntryIds: string[];
}

export interface TopicScanSubjectMatch {
  subjectId: string;
  title: string;
  colorToken: string;
  matchCount: number;
  threadIds: string[];
}

export interface QuestionPassageHit {
  refType: "passage" | "entry" | "note";
  refId: string;
  entryId: string | null;
  passageId: string | null;
  entryVersionId: string | null;
  threadId: string | null;
  threadTitle: string | null;
  hubId: string | null;
  spaceId: string;
  title: string;
  sourceName: string | null;
  sourceDate: string | null;
  voice: "source" | "author";
  label: "source" | "commentary";
  text: string;
  startOffset: number;
  endOffset: number;
  highlightSpans: SearchHighlightSpan[];
  score: number;
}

export interface QuestionThreadGroup {
  threadId: string;
  threadTitle: string;
  hubId: string | null;
  earliestDate: string | null;
  latestDate: string | null;
  hits: QuestionPassageHit[];
}

export interface DisagreementCandidate {
  id: string;
  threadId: string;
  fromRefType: "entry" | "passage";
  fromRefId: string;
  toRefType: "entry" | "passage";
  toRefId: string;
  olderDate: string | null;
  newerDate: string | null;
  olderTitle: string;
  newerTitle: string;
  olderSnippet: string;
  newerSnippet: string;
  confidence: number;
  label: "These two may disagree";
  reason: string;
  sharedTopicTerms: string[];
}

export interface RelatedThreadFallback {
  threadId: string;
  threadTitle: string;
  hubId: string;
  summary: string;
  label: "related, no matching words";
  score: number;
}

export interface HubSearchApiResponse {
  query: string;
  normalizedQuery?: string;
  detectedMode?: "topic_scan" | "question";
  mode_used: "lexical" | "semantic" | "hybrid" | "question";
  matched: boolean;
  pointers_summary?: string;
  searchedCounts?: {
    threadsSearched: number;
    entriesSearched: number;
    notesSearched: number;
  };
  topicScan?: {
    threads: TopicScanThreadMatch[];
    subjects: TopicScanSubjectMatch[];
    matchCountByThreadId: Record<string, number>;
  };
  questionResults?: {
    items: QuestionPassageHit[];
    groupedByThread: QuestionThreadGroup[];
    totalCandidates: number;
  };
  disagreements?: DisagreementCandidate[];
  noMatch?: {
    message: string;
    threadsSearched: number;
    entriesSearched: number;
    notesSearched: number;
    relatedThreads: RelatedThreadFallback[];
  };
}

export interface LabeledSuggestedQuestion extends SuggestedQuestion {
  label?: "suggested";
}

export interface SuggestedQuestionsApiResponse {
  hub_id: string;
  label: "suggested";
  questions: LabeledSuggestedQuestion[];
}
