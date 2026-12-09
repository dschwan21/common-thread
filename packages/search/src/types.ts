import type {
  SearchHit,
  SearchMode,
  SearchRefType,
  SearchResponse,
  SuggestedQuestion,
} from "@common-thread/schema";

export type DetectedSearchMode = "topic_scan" | "question";

export interface SearchScopeFilter {
  spaceId?: string;
  hubId?: string;
  threadId?: string;
  publicOnly?: boolean;
}

export interface SearchEmbeddingAdapter {
  embed(texts: string[]): Promise<number[][]>;
  embedSync?(text: string): number[];
}

export interface RerankCandidate {
  id: string;
  text: string;
  title: string;
  sourceName: string | null;
  sourceDate: string | null;
  refType: "passage" | "entry" | "note";
  lexicalScore: number;
  semanticScore: number;
  rrfScore: number;
}

export interface CrossEncoderReranker {
  rerank(query: string, candidates: RerankCandidate[]): number[];
}

export interface SearchEngineOptions {
  query: string;
  scope?: SearchScopeFilter | string;
  mode?: SearchMode | "topic_scan";
  includeNotes?: boolean;
  limit?: number;
  disagreementThreshold?: number;
  embeddingAdapter?: SearchEmbeddingAdapter;
  reranker?: CrossEncoderReranker;
}

export interface HighlightSpan {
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

export interface TopicScanResult {
  threads: TopicScanThreadMatch[];
  subjects: TopicScanSubjectMatch[];
  matchCountByThreadId: Record<string, number>;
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
  highlightSpans: HighlightSpan[];
  score: number;
  lexicalScore: number;
  semanticScore: number;
  rerankScore: number;
}

export interface QuestionThreadGroup {
  threadId: string;
  threadTitle: string;
  hubId: string | null;
  earliestDate: string | null;
  latestDate: string | null;
  hits: QuestionPassageHit[];
}

export interface QuestionSearchResult {
  items: QuestionPassageHit[];
  groupedByThread: QuestionThreadGroup[];
  totalCandidates: number;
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

export interface SearchedCounts {
  threadsSearched: number;
  entriesSearched: number;
  notesSearched: number;
}

export interface NoMatchInfo extends SearchedCounts {
  message: "Nothing in this record mentions it";
  relatedThreads: RelatedThreadFallback[];
}

export interface DetailedSearchResponse extends SearchResponse {
  query: string;
  normalizedQuery: string;
  detectedMode: DetectedSearchMode;
  mode_used: "lexical" | "semantic" | "hybrid" | "question";
  matched: boolean;
  hits: SearchHit[];
  pointers_summary: string;
  searchedCounts: SearchedCounts;
  topicScan?: TopicScanResult;
  questionResults?: QuestionSearchResult;
  disagreements: DisagreementCandidate[];
  noMatch?: NoMatchInfo;
}

export interface LabeledSuggestedQuestion extends SuggestedQuestion {
  label: "suggested";
  target_ref_type?: SearchRefType;
}
