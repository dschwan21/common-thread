import {
  generateUuidV7,
  type ActorContext,
  type CommonThreadRepository,
  type DatabaseSnapshot,
  type SearchDocument,
  type SearchHit,
  type Thread,
} from "@common-thread/schema";
import {
  computeHighlightSpans,
  detectSearchMode,
  normalizeQuery,
  parseScope,
  stemToken,
  tokenizeText,
} from "./normalize.js";
import {
  cosineSimilarity,
  defaultLocalEmbedder,
  embedTextLocally,
  extractConceptClusters,
} from "./semantic.js";
import {
  detectDisagreements,
  type ComparableClaimItem,
} from "./disagreement.js";
import type {
  CrossEncoderReranker,
  DetailedSearchResponse,
  QuestionPassageHit,
  QuestionThreadGroup,
  RelatedThreadFallback,
  RerankCandidate,
  SearchEngineOptions,
  SearchScopeFilter,
  TopicScanSubjectMatch,
  TopicScanThreadMatch,
} from "./types.js";

interface IndexedRecord {
  id: string;
  refType: "passage" | "entry" | "note";
  refId: string;
  entryId: string | null;
  passageId: string | null;
  entryVersionId: string | null;
  threadId: string | null;
  threadTitle: string | null;
  hubId: string | null;
  spaceId: string;
  subjectIds: string[];
  title: string;
  sourceName: string | null;
  sourceDate: string | null;
  speaker: string | null;
  voice: "source" | "author";
  label: "source" | "commentary";
  text: string;
  searchableText: string;
  startOffset: number;
  endOffset: number;
  tokens: string[];
  stemmedTokens: string[];
  termFreq: Map<string, number>;
  stemmedTermFreq: Map<string, number>;
  concepts: Set<string>;
  embedding: number[];
}

export class LocalCrossEncoderReranker implements CrossEncoderReranker {
  rerank(query: string, candidates: RerankCandidate[]): number[] {
    const parsed = normalizeQuery(query);
    const terms = parsed.expandedTerms;
    const stemmedTerms = Array.from(new Set(terms.map(stemToken)));
    const phrase = parsed.contentTerms.join(" ");

    return candidates.map((cand) => {
      const combinedLower = `${cand.title} ${cand.sourceName ?? ""} ${cand.text}`.toLowerCase();
      const candStems = new Set(tokenizeText(combinedLower).map(stemToken));

      let matchedStems = 0;
      for (const st of stemmedTerms) {
        if (candStems.has(st)) matchedStems += 1;
      }
      const coverage =
        stemmedTerms.length > 0 ? matchedStems / stemmedTerms.length : 0;

      // Exact phrase bonus
      const exactPhraseBonus =
        phrase.length >= 4 && combinedLower.includes(phrase) ? 0.35 : 0;

      // Year match bonus (e.g. "2021", "2024")
      let yearBonus = 0;
      for (const yr of parsed.years) {
        if (
          cand.sourceDate?.startsWith(yr) ||
          combinedLower.includes(yr)
        ) {
          yearBonus += 0.25;
        }
      }

      // Passage specificity bonus (prefer direct passages over full entries, and source over note slightly)
      const specificityBonus =
        cand.refType === "passage" ? 0.14 : cand.refType === "entry" ? 0.06 : 0;

      const score =
        cand.rrfScore * 12 +
        coverage * 0.55 +
        cand.semanticScore * 0.35 +
        Math.min(0.4, cand.lexicalScore * 0.06) +
        exactPhraseBonus +
        yearBonus +
        specificityBonus;

      return Math.round(score * 10000) / 10000;
    });
  }
}

export const defaultCrossEncoderReranker = new LocalCrossEncoderReranker();

export function reciprocalRankFusion(
  lexicalOrderedIds: string[],
  semanticOrderedIds: string[],
  k: number = 60
): Map<string, number> {
  const scores = new Map<string, number>();

  lexicalOrderedIds.forEach((id, rank) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1));
  });

  semanticOrderedIds.forEach((id, rank) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1));
  });

  return scores;
}

function isThreadVisibleForSearch(
  thread: Thread | null,
  hubVisibility: "draft" | "unlisted" | "public" | null,
  isMember: boolean,
  scope: SearchScopeFilter
): boolean {
  if (scope.publicOnly) {
    return (
      thread !== null &&
      thread.visibility === "public" &&
      hubVisibility === "public"
    );
  }
  if (isMember) return true;
  if (!thread || hubVisibility === null) return false;
  if (thread.visibility === "draft" || hubVisibility === "draft") return false;
  // Unlisted is excluded from general search for non-members unless directly scoped by threadId or hubId
  if (thread.visibility === "unlisted" && scope.threadId !== thread.id) {
    return false;
  }
  if (hubVisibility === "unlisted" && scope.hubId !== thread.hub_id) {
    return false;
  }
  return true;
}

function buildIndexedCorpus(
  repo: CommonThreadRepository,
  snapshot: DatabaseSnapshot,
  actor: ActorContext,
  scope: SearchScopeFilter,
  includeNotes: boolean
): {
  records: IndexedRecord[];
  visibleThreads: Thread[];
  threadsSearched: number;
  entriesSearched: number;
  notesSearched: number;
} {
  const hubsById = new Map(
    snapshot.hubs.filter((h) => h.deleted_at === null).map((h) => [h.id, h])
  );
  const threadsById = new Map(
    snapshot.threads.filter((t) => t.deleted_at === null).map((t) => [t.id, t])
  );
  const versionsById = new Map(snapshot.entry_versions.map((v) => [v.id, v]));
  const usersById = new Map(
    snapshot.users.filter((u) => u.deleted_at === null).map((u) => [u.id, u])
  );
  const subjectIdsByThread = new Map<string, string[]>();
  for (const ts of snapshot.thread_subjects) {
    const list = subjectIdsByThread.get(ts.thread_id) ?? [];
    list.push(ts.subject_id);
    subjectIdsByThread.set(ts.thread_id, list);
  }

  // Determine visible threads in scope
  const visibleThreads: Thread[] = [];
  const visibleThreadIdSet = new Set<string>();

  for (const thread of threadsById.values()) {
    const hub = hubsById.get(thread.hub_id);
    if (!hub) continue;
    if (scope.spaceId && hub.space_id !== scope.spaceId) continue;
    if (scope.hubId && hub.id !== scope.hubId) continue;
    if (scope.threadId && thread.id !== scope.threadId) continue;

    const isMember = repo.isSpaceMember(hub.space_id, actor.userId);
    if (!isThreadVisibleForSearch(thread, hub.visibility, isMember, scope)) {
      continue;
    }

    visibleThreads.push(thread);
    visibleThreadIdSet.add(thread.id);
  }

  const records: IndexedRecord[] = [];
  const visibleEntryIds = new Set<string>();
  const entryMetaById = new Map<
    string,
    {
      threadId: string | null;
      threadTitle: string | null;
      hubId: string | null;
      spaceId: string;
      subjectIds: string[];
      title: string;
      sourceName: string;
      sourceDate: string | null;
    }
  >();

  let entriesSearched = 0;

  const makeRecord = (
    partial: Omit<
      IndexedRecord,
      "tokens" | "stemmedTokens" | "termFreq" | "stemmedTermFreq" | "concepts" | "embedding"
    >
  ): IndexedRecord => {
    const tokens = tokenizeText(partial.searchableText);
    const stemmedTokens = tokens.map(stemToken);
    const termFreq = new Map<string, number>();
    const stemmedTermFreq = new Map<string, number>();
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i]!;
      const st = stemmedTokens[i]!;
      termFreq.set(t, (termFreq.get(t) ?? 0) + 1);
      stemmedTermFreq.set(st, (stemmedTermFreq.get(st) ?? 0) + 1);
    }

    return {
      ...partial,
      tokens,
      stemmedTokens,
      termFreq,
      stemmedTermFreq,
      concepts: extractConceptClusters(partial.searchableText),
      embedding: embedTextLocally(partial.searchableText),
    };
  };

  for (const entry of snapshot.entries) {
    if (entry.deleted_at !== null || entry.withdrawn_at !== null) continue;
    if (scope.spaceId && entry.space_id !== scope.spaceId) continue;

    const thread = entry.thread_id
      ? threadsById.get(entry.thread_id) ?? null
      : null;
    const hub = thread ? hubsById.get(thread.hub_id) ?? null : null;

    if (scope.hubId && hub?.id !== scope.hubId) continue;
    if (scope.threadId && thread?.id !== scope.threadId) continue;

    const isMember = repo.isSpaceMember(entry.space_id, actor.userId);
    // Unfiled inbox entries are strictly space-member draft items
    if (!thread) {
      if (!isMember || scope.publicOnly || scope.hubId || scope.threadId) {
        continue;
      }
    } else if (!visibleThreadIdSet.has(thread.id)) {
      continue;
    }

    const version = entry.current_version_id
      ? versionsById.get(entry.current_version_id) ?? null
      : null;
    const body = version?.body ?? "";
    if (!body && !entry.title) continue;

    entriesSearched += 1;
    visibleEntryIds.add(entry.id);

    const subjectIds = thread ? subjectIdsByThread.get(thread.id) ?? [] : [];
    entryMetaById.set(entry.id, {
      threadId: thread?.id ?? null,
      threadTitle: thread?.title ?? null,
      hubId: hub?.id ?? null,
      spaceId: entry.space_id,
      subjectIds,
      title: entry.title,
      sourceName: entry.source_name,
      sourceDate: entry.source_date,
    });

    const entryPassages = version
      ? snapshot.passages.filter(
          (p) => p.entry_version_id === version.id && p.deleted_at === null
        )
      : [];

    const subjectNames = subjectIds
      .map((sid) => snapshot.subjects.find((s) => s.id === sid)?.title ?? "")
      .filter(Boolean)
      .join(" ");

    if (entryPassages.length > 0) {
      for (const passage of entryPassages) {
        records.push(
          makeRecord({
            id: `passage:${passage.id}`,
            refType: "passage",
            refId: passage.id,
            entryId: entry.id,
            passageId: passage.id,
            entryVersionId: version?.id ?? null,
            threadId: thread?.id ?? null,
            threadTitle: thread?.title ?? null,
            hubId: hub?.id ?? null,
            spaceId: entry.space_id,
            subjectIds,
            title: entry.title,
            sourceName: entry.source_name,
            sourceDate: entry.source_date,
            speaker: passage.speaker,
            voice: "source",
            label: "source",
            text: passage.text,
            searchableText: `${entry.title} ${entry.source_name} ${subjectNames} ${passage.speaker ?? ""} ${entry.source_date ?? ""} ${passage.text}`,
            startOffset: passage.start_offset,
            endOffset: passage.end_offset,
          })
        );
      }
    }

    // Index the full entry body too (if no passages cover it, or to catch context outside passages)
    const coveredFullBody =
      entryPassages.length === 1 &&
      entryPassages[0]!.start_offset === 0 &&
      entryPassages[0]!.end_offset >= body.length - 5;

    if (!coveredFullBody && body.length > 0) {
      records.push(
        makeRecord({
          id: `entry:${entry.id}`,
          refType: "entry",
          refId: entry.id,
          entryId: entry.id,
          passageId: null,
          entryVersionId: version?.id ?? null,
          threadId: thread?.id ?? null,
          threadTitle: thread?.title ?? null,
          hubId: hub?.id ?? null,
          spaceId: entry.space_id,
          subjectIds,
          title: entry.title,
          sourceName: entry.source_name,
          sourceDate: entry.source_date,
          speaker: null,
          voice: "source",
          label: "source",
          text: body,
          searchableText: `${entry.title} ${entry.source_name} ${subjectNames} ${entry.source_date ?? ""} ${body}`,
          startOffset: 0,
          endOffset: body.length,
        })
      );
    }
  }

  // Notes (labeled "commentary", never mixed into the same row as a source passage)
  let notesSearched = 0;
  if (includeNotes) {
    for (const note of snapshot.notes) {
      if (note.deleted_at !== null) continue;

      let threadId: string | null = null;
      let threadTitle: string | null = null;
      let hubId: string | null = null;
      let spaceId: string | null = null;
      let entryId: string | null = null;
      let passageId: string | null = null;
      let subjectIds: string[] = [];
      let sourceDate: string | null = note.created_at.slice(0, 10);

      if (note.target_type === "thread") {
        if (!visibleThreadIdSet.has(note.target_id)) continue;
        const thread = threadsById.get(note.target_id)!;
        const hub = hubsById.get(thread.hub_id)!;
        threadId = thread.id;
        threadTitle = thread.title;
        hubId = hub.id;
        spaceId = hub.space_id;
        subjectIds = subjectIdsByThread.get(thread.id) ?? [];
      } else if (note.target_type === "entry") {
        if (!visibleEntryIds.has(note.target_id)) continue;
        const meta = entryMetaById.get(note.target_id)!;
        entryId = note.target_id;
        threadId = meta.threadId;
        threadTitle = meta.threadTitle;
        hubId = meta.hubId;
        spaceId = meta.spaceId;
        subjectIds = meta.subjectIds;
        sourceDate = meta.sourceDate ?? sourceDate;
      } else if (note.target_type === "passage") {
        const passage = snapshot.passages.find(
          (p) => p.id === note.target_id && p.deleted_at === null
        );
        if (!passage) continue;
        const ver = versionsById.get(passage.entry_version_id);
        if (!ver || !visibleEntryIds.has(ver.entry_id)) continue;
        const meta = entryMetaById.get(ver.entry_id)!;
        entryId = ver.entry_id;
        passageId = passage.id;
        threadId = meta.threadId;
        threadTitle = meta.threadTitle;
        hubId = meta.hubId;
        spaceId = meta.spaceId;
        subjectIds = meta.subjectIds;
        sourceDate = meta.sourceDate ?? sourceDate;
      }

      if (!spaceId) continue;
      notesSearched += 1;

      const author = usersById.get(note.author_id);
      const title = note.framing_tag
        ? `Author note (${note.framing_tag})`
        : "Author note";

      records.push(
        makeRecord({
          id: `note:${note.id}`,
          refType: "note",
          refId: note.id,
          entryId,
          passageId,
          entryVersionId: null,
          threadId,
          threadTitle,
          hubId,
          spaceId,
          subjectIds,
          title,
          sourceName: author?.display_name ?? "Author",
          sourceDate,
          speaker: author?.display_name ?? null,
          voice: "author",
          label: "commentary",
          text: note.body,
          searchableText: `${title} ${author?.display_name ?? ""} ${threadTitle ?? ""} ${note.body}`,
          startOffset: 0,
          endOffset: note.body.length,
        })
      );
    }
  }

  return {
    records,
    visibleThreads,
    threadsSearched: visibleThreads.length,
    entriesSearched,
    notesSearched,
  };
}

function computeBm25Scores(
  records: IndexedRecord[],
  queryTerms: string[]
): Map<string, number> {
  const scores = new Map<string, number>();
  if (records.length === 0 || queryTerms.length === 0) return scores;

  const N = records.length;
  const avgDocLen =
    records.reduce((acc, r) => acc + Math.max(1, r.tokens.length), 0) / N;
  const k1 = 1.5;
  const b = 0.75;

  const stemmedQuery = Array.from(new Set(queryTerms.map(stemToken)));
  const df = new Map<string, number>();
  for (const qt of stemmedQuery) {
    let count = 0;
    for (const rec of records) {
      if ((rec.stemmedTermFreq.get(qt) ?? 0) > 0) count += 1;
    }
    df.set(qt, count);
  }

  for (const rec of records) {
    const docLen = Math.max(1, rec.tokens.length);
    let score = 0;

    for (const qt of stemmedQuery) {
      const tf = rec.stemmedTermFreq.get(qt) ?? 0;
      if (tf === 0) continue;
      const docFreq = df.get(qt) ?? 0;
      const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
      score +=
        idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / avgDocLen))));
    }

    // Exact unstemmed bonus
    for (const rawQt of queryTerms) {
      if ((rec.termFreq.get(rawQt) ?? 0) > 0) {
        score += 0.35;
      }
    }

    if (score > 0) {
      scores.set(rec.id, Math.round(score * 10000) / 10000);
    }
  }

  return scores;
}

function buildRelatedThreadsFallback(
  visibleThreads: Thread[],
  queryVec: number[],
  maxCount: number = 3
): RelatedThreadFallback[] {
  const scored = visibleThreads.map((t) => {
    const vec = embedTextLocally(`${t.title} ${t.summary}`);
    const sim = cosineSimilarity(queryVec, vec);
    return {
      threadId: t.id,
      threadTitle: t.title,
      hubId: t.hub_id,
      summary: t.summary,
      label: "related, no matching words" as const,
      score: Math.round(Math.max(0, sim) * 1000) / 1000,
    };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score || a.threadTitle.localeCompare(b.threadTitle)
  );
  return scored.slice(0, maxCount);
}

/**
 * Principle 1: The record is the product.
 * Hybrid search engine implementing:
 * - Query normalization & Topic Scan vs Question Mode auto-detection (Section 7)
 * - BM25 lexical + local semantic vector similarity + RRF + cross-encoder reranking
 * - Exact character highlight offsets (never invents text)
 * - Candidate disagreement detection ("These two may disagree")
 * - No-match handling ("Nothing in this record mentions it" + searched counts + 3 related threads)
 * - Strict visibility & draft RLS enforcement (Acceptance Test D4 / L1)
 * - Include author notes toggle (labeled "commentary", never mixed with source passages)
 */
export function searchRecords(
  repo: CommonThreadRepository,
  actor: ActorContext,
  options: SearchEngineOptions
): DetailedSearchResponse {
  const snapshot = repo.getSnapshot();
  const parsed = normalizeQuery(options.query);
  const detectedMode = detectSearchMode(options.query, options.mode);
  const scope = parseScope(options.scope);
  const includeNotes = options.includeNotes ?? true;
  const reranker = options.reranker ?? defaultCrossEncoderReranker;

  const {
    records,
    visibleThreads,
    threadsSearched,
    entriesSearched,
    notesSearched,
  } = buildIndexedCorpus(repo, snapshot, actor, scope, includeNotes);

  const searchedCounts = {
    threadsSearched,
    entriesSearched,
    notesSearched,
  };

  const queryVec = options.embeddingAdapter?.embedSync
    ? options.embeddingAdapter.embedSync(options.query)
    : defaultLocalEmbedder.embedSync(options.query);

  if (parsed.expandedTerms.length === 0) {
    return {
      query: options.query,
      normalizedQuery: parsed.normalized,
      detectedMode,
      mode_used: detectedMode === "question" ? "question" : "lexical",
      matched: false,
      hits: [],
      pointers_summary: "Nothing in this record mentions it",
      searchedCounts,
      disagreements: [],
      noMatch: {
        message: "Nothing in this record mentions it",
        ...searchedCounts,
        relatedThreads: buildRelatedThreadsFallback(visibleThreads, queryVec, 3),
      },
    };
  }

  // 1. Lexical BM25 scores
  const lexicalScores = computeBm25Scores(records, parsed.expandedTerms);

  // 2. Semantic similarity scores
  const semanticScores = new Map<string, number>();
  for (const rec of records) {
    const sim = cosineSimilarity(queryVec, rec.embedding);
    if (sim > 0.05) {
      semanticScores.set(rec.id, Math.round(sim * 10000) / 10000);
    }
  }

  // 3. Determine grounded candidate set
  // A record qualifies if it has a lexical match OR (in question/semantic mode) strong semantic concept similarity
  const lexicalOrdered = Array.from(lexicalScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const semanticThreshold = detectedMode === "question" ? 0.34 : 0.45;
  const semanticOrdered = Array.from(semanticScores.entries())
    .filter(([, sim]) => sim >= semanticThreshold)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  const rrfScores = reciprocalRankFusion(lexicalOrdered, semanticOrdered, 60);

  // Filter records to those with actual lexical hit OR grounded semantic concept match
  const recordById = new Map(records.map((r) => [r.id, r]));
  const queryConcepts = extractConceptClusters(options.query);
  const sharesConcept = (rec: IndexedRecord): boolean => {
    if (queryConcepts.size === 0 || rec.concepts.size === 0) return false;
    for (const c of queryConcepts) {
      if (rec.concepts.has(c)) return true;
    }
    return false;
  };

  const qualifiedIds = new Set<string>();
  for (const id of lexicalOrdered) qualifiedIds.add(id);
  for (const id of semanticOrdered) {
    if (qualifiedIds.has(id)) continue;
    const rec = recordById.get(id);
    if (!rec || !sharesConcept(rec)) continue;
    const sim = semanticScores.get(id) ?? 0;
    if (sim >= 0.46 || (lexicalOrdered.length > 0 && sim >= semanticThreshold)) {
      qualifiedIds.add(id);
    }
  }

  // Also check thread titles/summaries in Topic Scan mode
  const threadTitleMatches = new Map<string, number>();
  if (detectedMode === "topic_scan") {
    const queryStems = parsed.expandedTerms.map(stemToken);
    for (const thread of visibleThreads) {
      const tStems = new Set(
        tokenizeText(`${thread.title} ${thread.summary}`).map(stemToken)
      );
      let overlap = 0;
      for (const qs of queryStems) {
        if (tStems.has(qs)) overlap += 1;
      }
      if (overlap > 0) {
        threadTitleMatches.set(thread.id, overlap);
      }
    }
  }

  // NO MATCH path (Acceptance Test D3)
  if (qualifiedIds.size === 0 && threadTitleMatches.size === 0) {
    return {
      query: options.query,
      normalizedQuery: parsed.normalized,
      detectedMode,
      mode_used: detectedMode === "question" ? "question" : "lexical",
      matched: false,
      hits: [],
      pointers_summary: "Nothing in this record mentions it",
      searchedCounts,
      disagreements: [],
      noMatch: {
        message: "Nothing in this record mentions it",
        ...searchedCounts,
        relatedThreads: buildRelatedThreadsFallback(visibleThreads, queryVec, 3),
      },
    };
  }

  // 4. Rerank qualified records via CrossEncoderReranker
  const qualifiedRecords = Array.from(qualifiedIds)
    .map((id) => recordById.get(id)!)
    .filter(Boolean);

  const rerankInputs: RerankCandidate[] = qualifiedRecords.map((rec) => ({
    id: rec.id,
    text: rec.text,
    title: rec.title,
    sourceName: rec.sourceName,
    sourceDate: rec.sourceDate,
    refType: rec.refType,
    lexicalScore: lexicalScores.get(rec.id) ?? 0,
    semanticScore: semanticScores.get(rec.id) ?? 0,
    rrfScore: rrfScores.get(rec.id) ?? 0,
  }));

  const rerankScores = reranker.rerank(options.query, rerankInputs);
  const scoredRecords = qualifiedRecords.map((rec, idx) => ({
    rec,
    lexicalScore: lexicalScores.get(rec.id) ?? 0,
    semanticScore: semanticScores.get(rec.id) ?? 0,
    rrfScore: rrfScores.get(rec.id) ?? 0,
    rerankScore: rerankScores[idx] ?? 0,
  }));

  scoredRecords.sort((a, b) => b.rerankScore - a.rerankScore);

  // Deduplicate entry if its passage is already higher-ranked in the results
  const dedupedScored: typeof scoredRecords = [];
  const seenEntriesWithPassage = new Set<string>();
  for (const item of scoredRecords) {
    if (item.rec.refType === "passage" && item.rec.entryId) {
      seenEntriesWithPassage.add(item.rec.entryId);
      dedupedScored.push(item);
    } else if (item.rec.refType === "entry") {
      if (item.rec.entryId && seenEntriesWithPassage.has(item.rec.entryId)) {
        continue;
      }
      dedupedScored.push(item);
    } else {
      // Notes are ALWAYS kept as separate commentary rows
      dedupedScored.push(item);
    }
  }

  // 5. Candidate Disagreement Detection over top source passages/entries
  const comparableItems: ComparableClaimItem[] = dedupedScored
    .filter(
      (item) =>
        item.rec.refType !== "note" &&
        item.rec.threadId !== null &&
        item.rec.entryId !== null
    )
    .slice(0, 16)
    .map((item) => ({
      refType: item.rec.refType === "passage" ? "passage" : "entry",
      refId: item.rec.refId,
      entryId: item.rec.entryId!,
      threadId: item.rec.threadId!,
      title: item.rec.title,
      text: item.rec.text,
      sourceDate: item.rec.sourceDate,
      speaker: item.rec.speaker,
    }));

  const disagreements = detectDisagreements(comparableItems, {
    threshold: options.disagreementThreshold ?? 0.62,
  });

  // 6. Build Topic Scan output
  const subjectsById = new Map(
    snapshot.subjects.filter((s) => s.deleted_at === null).map((s) => [s.id, s])
  );
  const threadById = new Map(visibleThreads.map((t) => [t.id, t]));
  const threadMatchesMap = new Map<
    string,
    {
      thread: Thread;
      subjectIds: Set<string>;
      entryIds: Set<string>;
      passageIds: string[];
      noteIds: Set<string>;
      matchCount: number;
    }
  >();

  const ensureThreadBucket = (threadId: string) => {
    const existing = threadMatchesMap.get(threadId);
    if (existing) return existing;
    const thread = threadById.get(threadId);
    if (!thread) return null;
    const subIds = snapshot.thread_subjects
      .filter((ts) => ts.thread_id === threadId)
      .map((ts) => ts.subject_id);
    const created = {
      thread,
      subjectIds: new Set(subIds),
      entryIds: new Set<string>(),
      passageIds: [] as string[],
      noteIds: new Set<string>(),
      matchCount: 0,
    };
    threadMatchesMap.set(threadId, created);
    return created;
  };

  for (const item of dedupedScored) {
    if (!item.rec.threadId) continue;
    const bucket = ensureThreadBucket(item.rec.threadId);
    if (!bucket) continue;
    bucket.matchCount += 1;
    if (item.rec.entryId) bucket.entryIds.add(item.rec.entryId);
    if (
      item.rec.refType === "passage" &&
      !bucket.passageIds.includes(item.rec.refId)
    ) {
      bucket.passageIds.push(item.rec.refId);
    }
    if (item.rec.refType === "note") {
      bucket.noteIds.add(item.rec.refId);
    }
  }

  for (const [threadId, titleScore] of threadTitleMatches.entries()) {
    const bucket = ensureThreadBucket(threadId);
    if (bucket && bucket.matchCount === 0) {
      bucket.matchCount += titleScore;
    }
  }

  const topicScanThreads: TopicScanThreadMatch[] = Array.from(
    threadMatchesMap.values()
  )
    .map((b) => ({
      threadId: b.thread.id,
      threadTitle: b.thread.title,
      hubId: b.thread.hub_id,
      subjectIds: Array.from(b.subjectIds),
      matchCount: b.matchCount,
      entryCount: b.entryIds.size,
      passageCount: b.passageIds.length,
      noteCount: b.noteIds.size,
      topPassageIds: b.passageIds.slice(0, 3),
      topEntryIds: Array.from(b.entryIds).slice(0, 3),
    }))
    .sort((a, b) => b.matchCount - a.matchCount || a.threadTitle.localeCompare(b.threadTitle));

  const matchCountByThreadId: Record<string, number> = {};
  const subjectAgg = new Map<
    string,
    { subjectId: string; title: string; colorToken: string; matchCount: number; threadIds: string[] }
  >();

  for (const tm of topicScanThreads) {
    matchCountByThreadId[tm.threadId] = tm.matchCount;
    for (const sid of tm.subjectIds) {
      const sub = subjectsById.get(sid);
      if (!sub) continue;
      const existing = subjectAgg.get(sid) ?? {
        subjectId: sid,
        title: sub.title,
        colorToken: sub.color_token,
        matchCount: 0,
        threadIds: [],
      };
      existing.matchCount += tm.matchCount;
      existing.threadIds.push(tm.threadId);
      subjectAgg.set(sid, existing);
    }
  }

  const topicScanSubjects: TopicScanSubjectMatch[] = Array.from(
    subjectAgg.values()
  ).sort((a, b) => b.matchCount - a.matchCount);

  // 7. Build Question Mode output (Top 8 returned OLDEST FIRST, grouped by thread, exact highlight offsets)
  const questionLimit = Math.min(options.limit ?? 8, 8);
  const topQuestionScored = dedupedScored.slice(0, questionLimit);

  const toQuestionHit = (item: (typeof dedupedScored)[number]): QuestionPassageHit => {
    const highlightSpans = computeHighlightSpans(
      item.rec.text,
      parsed.expandedTerms
    );
    return {
      refType: item.rec.refType,
      refId: item.rec.refId,
      entryId: item.rec.entryId,
      passageId: item.rec.passageId,
      entryVersionId: item.rec.entryVersionId,
      threadId: item.rec.threadId,
      threadTitle: item.rec.threadTitle,
      hubId: item.rec.hubId,
      spaceId: item.rec.spaceId,
      title: item.rec.title,
      sourceName: item.rec.sourceName,
      sourceDate: item.rec.sourceDate,
      voice: item.rec.voice,
      label: item.rec.label,
      text: item.rec.text,
      startOffset: item.rec.startOffset,
      endOffset: item.rec.endOffset,
      highlightSpans,
      score: item.rerankScore,
      lexicalScore: item.lexicalScore,
      semanticScore: item.semanticScore,
      rerankScore: item.rerankScore,
    };
  };

  // Sort oldest first (Section 7 Question mode)
  const questionHitsOldestFirst = topQuestionScored
    .map(toQuestionHit)
    .sort((a, b) => {
      const da = a.sourceDate ?? "9999-99-99";
      const db = b.sourceDate ?? "9999-99-99";
      if (da !== db) return da.localeCompare(db);
      return b.score - a.score;
    });

  // Group by thread (preserving oldest-first within each group and across groups)
  const groupsMap = new Map<string, QuestionThreadGroup>();
  for (const hit of questionHitsOldestFirst) {
    const key = hit.threadId ?? `unfiled:${hit.spaceId}`;
    const existing = groupsMap.get(key);
    if (existing) {
      existing.hits.push(hit);
      if (hit.sourceDate) {
        if (!existing.earliestDate || hit.sourceDate < existing.earliestDate) {
          existing.earliestDate = hit.sourceDate;
        }
        if (!existing.latestDate || hit.sourceDate > existing.latestDate) {
          existing.latestDate = hit.sourceDate;
        }
      }
    } else {
      groupsMap.set(key, {
        threadId: hit.threadId ?? key,
        threadTitle: hit.threadTitle ?? "Unfiled Drafts",
        hubId: hit.hubId,
        earliestDate: hit.sourceDate,
        latestDate: hit.sourceDate,
        hits: [hit],
      });
    }
  }
  const groupedByThread = Array.from(groupsMap.values());

  // 8. Build schema-compatible `hits: SearchHit[]`
  const hitLimit = options.limit ?? (detectedMode === "question" ? 8 : 20);
  const hitsSource =
    detectedMode === "question"
      ? questionHitsOldestFirst
      : dedupedScored.slice(0, hitLimit).map(toQuestionHit);

  const schemaHits: SearchHit[] = hitsSource.map((h) => ({
    ref_type: h.refType,
    ref_id: h.refId,
    space_id: h.spaceId,
    hub_id: h.hubId,
    thread_id: h.threadId,
    title: h.label === "commentary" ? `[Commentary] ${h.title}` : h.title,
    snippet: h.text.slice(0, 280),
    voice: h.voice,
    score: h.score,
    source_date: h.sourceDate,
  }));

  const modeUsed: DetailedSearchResponse["mode_used"] =
    detectedMode === "question"
      ? "question"
      : options.mode === "semantic"
        ? "semantic"
        : options.mode === "lexical"
          ? "lexical"
          : "hybrid";

  const pointersSummary =
    detectedMode === "question"
      ? `Found ${questionHitsOldestFirst.length} grounded record pointer(s) across ${groupedByThread.length} thread(s), ordered oldest first.`
      : `Matched ${topicScanThreads.length} thread(s) and ${schemaHits.length} grounded record pointer(s) for "${options.query}".`;

  return {
    query: options.query,
    normalizedQuery: parsed.normalized,
    detectedMode,
    mode_used: modeUsed,
    matched: true,
    hits: schemaHits,
    pointers_summary: pointersSummary,
    searchedCounts,
    topicScan: {
      threads: topicScanThreads,
      subjects: topicScanSubjects,
      matchCountByThreadId,
    },
    questionResults:
      detectedMode === "question"
        ? {
            items: questionHitsOldestFirst,
            groupedByThread,
            totalCandidates: dedupedScored.length,
          }
        : undefined,
    disagreements,
  };
}

/**
 * Builds SearchDocument records (with local deterministic embeddings) for an entry,
 * its passages, and attached notes — used by the worker `index-entry` job.
 */
export function buildSearchDocumentsForEntry(
  repo: CommonThreadRepository,
  entryId: string
): SearchDocument[] {
  const snapshot = repo.getSnapshot();
  const entry = snapshot.entries.find(
    (e) => e.id === entryId && e.deleted_at === null && e.withdrawn_at === null
  );
  if (!entry) return [];

  const thread = entry.thread_id
    ? snapshot.threads.find(
        (t) => t.id === entry.thread_id && t.deleted_at === null
      ) ?? null
    : null;
  const hub = thread
    ? snapshot.hubs.find((h) => h.id === thread.hub_id && h.deleted_at === null) ??
      null
    : null;
  const version = entry.current_version_id
    ? snapshot.entry_versions.find((v) => v.id === entry.current_version_id) ??
      null
    : null;

  const visibility =
    !thread || !hub
      ? "draft"
      : thread.visibility === "draft" || hub.visibility === "draft"
        ? "draft"
        : thread.visibility === "unlisted" || hub.visibility === "unlisted"
          ? "unlisted"
          : "public";

  const now = new Date().toISOString();
  const docs: SearchDocument[] = [];

  const entryText = `${entry.title} (${entry.source_name}${entry.source_date ? `, ${entry.source_date}` : ""}): ${version?.body ?? ""}`;
  docs.push({
    id: generateUuidV7(),
    ref_type: "entry",
    ref_id: entry.id,
    space_id: entry.space_id,
    hub_id: hub?.id ?? null,
    visibility,
    text: entryText,
    embedding: embedTextLocally(entryText),
    created_at: now,
    updated_at: now,
  });

  if (version) {
    const passages = snapshot.passages.filter(
      (p) => p.entry_version_id === version.id && p.deleted_at === null
    );
    for (const p of passages) {
      const pText = `${entry.title} — ${p.speaker ? `${p.speaker}: ` : ""}${p.text}`;
      docs.push({
        id: generateUuidV7(),
        ref_type: "passage",
        ref_id: p.id,
        space_id: entry.space_id,
        hub_id: hub?.id ?? null,
        visibility,
        text: pText,
        embedding: embedTextLocally(pText),
        created_at: now,
        updated_at: now,
      });
    }
  }

  const entryNotes = snapshot.notes.filter(
    (n) =>
      n.deleted_at === null &&
      n.target_type === "entry" &&
      n.target_id === entry.id
  );
  for (const note of entryNotes) {
    docs.push({
      id: generateUuidV7(),
      ref_type: "note",
      ref_id: note.id,
      space_id: entry.space_id,
      hub_id: hub?.id ?? null,
      visibility,
      text: note.body,
      embedding: embedTextLocally(note.body),
      created_at: now,
      updated_at: now,
    });
  }

  return docs;
}
