import type { ActorContext, CommonThreadRepository } from "@common-thread/schema";
import { suggestDisagreementLinksForThread } from "./disagreement.js";
import type { LabeledSuggestedQuestion } from "./types.js";

/**
 * Generates up to 3 publish-time suggested questions per hub, labeled "suggested".
 * Grounded strictly in the visible threads, entries, compare links, and sections of the hub.
 */
export function generateSuggestedQuestions(
  repo: CommonThreadRepository,
  hubId: string,
  actor: ActorContext,
  count: number = 3
): LabeledSuggestedQuestion[] {
  const graph = repo.getHubGraph(hubId, actor);
  if (!graph) return [];

  const snapshot = repo.getSnapshot();
  const questions: LabeledSuggestedQuestion[] = [];
  const usedThreadIds = new Set<string>();

  const threadsSorted = [...graph.threads].sort(
    (a, b) => b.entry_count - a.entry_count || a.thread.title.localeCompare(b.thread.title)
  );

  // 1. Prioritize a thread with a detected disagreement or chronological position shift
  for (const node of threadsSorted) {
    if (questions.length >= count) break;
    const disagreements = suggestDisagreementLinksForThread(
      repo,
      node.thread.id,
      actor,
      { maxResults: 1 }
    );
    const first = disagreements[0];
    if (first) {
      const olderYear = first.olderDate?.slice(0, 4);
      const newerYear = first.newerDate?.slice(0, 4);
      const primarySubject = graph.subjects.find(
        (s) => s.id === node.primary_subject_id
      );
      const subjectPrefix = primarySubject ? `${primarySubject.title}'s ` : "";
      const spanPhrase =
        olderYear && newerYear && olderYear !== newerYear
          ? ` between ${olderYear} and ${newerYear}`
          : "";

      questions.push({
        id: `suggested-${node.thread.id.slice(-8)}-shift`,
        question: `How did ${subjectPrefix}position on ${node.thread.title.toLowerCase()} change${spanPhrase}?`,
        target_ref_type: "thread",
        target_ref_id: node.thread.id,
        label: "suggested",
      });
      usedThreadIds.add(node.thread.id);
      break;
    }
  }

  // 2. Prioritize a thread participating in a cross-thread compare link
  for (const cross of graph.cross_links) {
    if (questions.length >= count) break;
    const candidateId = !usedThreadIds.has(cross.from_thread_id)
      ? cross.from_thread_id
      : !usedThreadIds.has(cross.to_thread_id)
        ? cross.to_thread_id
        : null;
    if (!candidateId) continue;

    const node = graph.threads.find((t) => t.thread.id === candidateId);
    if (!node) continue;

    questions.push({
      id: `suggested-${node.thread.id.slice(-8)}-link`,
      question: `What primary records in ${node.thread.title} connect to ${cross.link.label.toLowerCase()}?`,
      target_ref_type: "thread",
      target_ref_id: node.thread.id,
      label: "suggested",
    });
    usedThreadIds.add(node.thread.id);
    break;
  }

  // 3. Prioritize a roadmap thread (has phase sections)
  for (const node of threadsSorted) {
    if (questions.length >= count) break;
    if (usedThreadIds.has(node.thread.id)) continue;
    const hasPhases = snapshot.thread_sections.some(
      (sec) =>
        sec.thread_id === node.thread.id &&
        sec.kind === "phase" &&
        sec.deleted_at === null
    );
    if (hasPhases) {
      questions.push({
        id: `suggested-${node.thread.id.slice(-8)}-roadmap`,
        question: `Where should a reader start in ${node.thread.title}?`,
        target_ref_type: "thread",
        target_ref_id: node.thread.id,
        label: "suggested",
      });
      usedThreadIds.add(node.thread.id);
      break;
    }
  }

  // 4. Fill remaining slots from largest remaining visible threads
  for (const node of threadsSorted) {
    if (questions.length >= count) break;
    if (usedThreadIds.has(node.thread.id)) continue;

    questions.push({
      id: `suggested-${node.thread.id.slice(-8)}-overview`,
      question: `What do the primary sources show on ${node.thread.title.toLowerCase()}?`,
      target_ref_type: "thread",
      target_ref_id: node.thread.id,
      label: "suggested",
    });
    usedThreadIds.add(node.thread.id);
  }

  return questions.slice(0, count);
}
