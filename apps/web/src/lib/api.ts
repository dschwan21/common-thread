import type {
  AudioChunk,
  AudioTargetType,
  CompareResponse,
  Entry,
  EntryVersion,
  GeneratedAudio,
  HubGraphResponse,
  Link,
  Media,
  Note,
  Passage,
  Reaction,
  ReplyFlag,
  ResponseWithFlag,
  SpaceDetailResponse,
  SuggestedQuestion,
  ThreadDetailResponse,
} from "@common-thread/schema";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  "http://localhost:4000";

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  const isFormData =
    typeof FormData !== "undefined" && init?.body instanceof FormData;
  if (init?.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    credentials: init?.credentials ?? "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === "object" && "error" in parsed
        ? (parsed as { error?: { code?: string; message?: string; details?: unknown } }).error
        : null;
    const code = errObj?.code ?? `HTTP_${response.status}`;
    const message =
      errObj?.message ??
      (typeof parsed === "string" && parsed.length > 0
        ? parsed
        : `Request failed with status ${response.status}`);
    throw new ApiError(response.status, code, message, errObj?.details);
  }

  return parsed as T;
}

/* ==========================================================================
   Shared Hydrated API Response Types (matching apps/api routes)
   ========================================================================== */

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

export interface SearchApiResponse {
  query: string;
  normalizedQuery?: string;
  detectedMode: "topic_scan" | "question";
  mode_used: "lexical" | "semantic" | "hybrid" | "question";
  matched: boolean;
  message?: string;
  pointers_summary?: string;
  searchedCounts: {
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
  disagreements: DisagreementCandidate[];
  noMatch?: {
    message: "Nothing in this record mentions it";
    threadsSearched: number;
    entriesSearched: number;
    notesSearched: number;
    relatedThreads: Array<{
      threadId: string;
      threadTitle: string;
      hubId: string;
      summary: string;
      label: "related, no matching words";
      score: number;
    }>;
  };
}

export interface SuggestedQuestionsResponse {
  hub_id: string;
  label: "suggested";
  questions: Array<SuggestedQuestion & { label?: "suggested" }>;
}

export interface AudioApiResponse extends GeneratedAudio {
  cached?: boolean;
  chunk_urls: string[];
  chunks: AudioChunk[];
}

export interface AnnotatedResponseWithFlag extends ResponseWithFlag {
  source_withdrawn?: boolean;
  source_status_label?: string | null;
  anchor_entry_id?: string | null;
  anchor_thread_id?: string | null;
  anchor_space_id?: string | null;
  anchor_source_name?: string | null;
  anchor_source_date?: string | null;
  anchor_current_version_id?: string | null;
  anchor_current_body?: string | null;
  original_changed?: boolean;
}

export interface EntryDetailApiResponse {
  entry: Entry;
  current_version: EntryVersion | null;
  media: Media[];
  passages: Passage[];
  notes: Note[];
  versions: EntryVersion[];
  links: Link[];
  responses: AnnotatedResponseWithFlag[];
  withdrawn: boolean;
}

export interface PassageDetailApiResponse {
  passage: Passage;
  reactions: Reaction[];
  response_count: number;
}

export interface PassageResponsesApiResponse {
  passage_id: string;
  items: AnnotatedResponseWithFlag[];
  next_cursor: string | null;
}

export interface LinkSuggestionItem {
  from_ref_type: "entry" | "passage";
  from_ref_id: string;
  to_ref_type: "entry" | "passage";
  to_ref_id: string;
  label: string;
  marker: string;
  confidence: number;
  reason: string;
}

export type {
  AudioTargetType,
  CompareResponse,
  HubGraphResponse,
  ReplyFlag,
  SpaceDetailResponse,
  ThreadDetailResponse,
};
