import type { Notification, Project, ProjectReview, ReviewDecision } from "./types";

// The review process on a project.
//
//   1. Someone on the project asks one or more reviewers (reviewerIds).
//   2. Each reviewer approves it or says it needs work, with a note. Their
//      decision is kept on the project (reviews) and posted to the comment
//      thread, and the assignees are notified.
//   3. After "needs work", the owner fixes it and asks for another review,
//      which clears that decision and puts the project back in the
//      reviewer's queue.
//
// The membership-email Cloud Function sends the same two moments by email
// (reviewDecisionsMade / reviewReRequests in functions/src/membership.ts),
// so keep the stored shape in step with it.
//
// Where a project stands is always derived from reviewerIds + reviews, never
// stored, so removing a reviewer can't leave a stale state behind.
export type ReviewState = "none" | "pending" | "changes" | "approved";

// A reviewer's standing decision, if they've made one. Decisions by people
// who are no longer reviewers don't count.
export function reviewBy(project: Project, reviewerId: string): ProjectReview | undefined {
  if (!(project.reviewerIds ?? []).includes(reviewerId)) return undefined;
  return (project.reviews ?? []).find((r) => r.reviewerId === reviewerId);
}

// True while this person has been asked and hasn't answered.
export function awaitingReviewFrom(project: Project, reviewerId: string): boolean {
  return (project.reviewerIds ?? []).includes(reviewerId) && !reviewBy(project, reviewerId);
}

// Needs work from anyone outranks everything; approved means every reviewer
// approved; otherwise somebody still has to answer.
export function reviewState(project: Project): ReviewState {
  const ids = project.reviewerIds ?? [];
  if (ids.length === 0) return "none";
  const decisions = ids.map((id) => reviewBy(project, id));
  if (decisions.some((d) => d?.decision === "changes")) return "changes";
  if (decisions.every((d) => d?.decision === "approved")) return "approved";
  return "pending";
}

export function reviewStateLabel(state: ReviewState): string {
  switch (state) {
    case "pending":
      return "In review";
    case "changes":
      return "Needs work";
    case "approved":
      return "Approved";
    default:
      return "";
  }
}

export function reviewDecisionLabel(decision: ReviewDecision): string {
  return decision === "approved" ? "Approved" : "Needs work";
}

// The reviewers who said it needs work.
export function changesRequestedBy(project: Project): ProjectReview[] {
  return (project.reviewerIds ?? [])
    .map((id) => reviewBy(project, id))
    .filter((r): r is ProjectReview => r?.decision === "changes");
}

// Record a reviewer's decision: replaces any earlier one of theirs and adds
// a line to the comment thread, which is the review's history.
export function withReviewDecision(
  project: Project,
  reviewer: { id: string; name: string },
  decision: ReviewDecision,
  note: string,
  now: string,
): Project {
  const text = note.trim();
  const review: ProjectReview = {
    reviewerId: reviewer.id,
    decision,
    decidedAt: now,
    ...(text ? { note: text } : {}),
  };
  return {
    ...project,
    reviews: [...(project.reviews ?? []).filter((r) => r.reviewerId !== reviewer.id), review],
    comments: [
      ...project.comments,
      {
        id: `c-${Date.now()}`,
        author: reviewer.name,
        text: `Review: ${reviewDecisionLabel(decision).toLowerCase()}.${text ? ` ${text}` : ""}`,
        createdAt: now,
      },
    ],
  };
}

// Ask the given reviewers to look again: drops their standing decisions so
// the project is back in their queues.
export function withReviewReRequested(project: Project, reviewerIds: string[]): Project {
  return {
    ...project,
    reviews: (project.reviews ?? []).filter((r) => !reviewerIds.includes(r.reviewerId)),
  };
}

// Keep only the decisions of people who are still reviewers.
export function pruneReviews(project: Project, reviewerIds: string[]): ProjectReview[] {
  return (project.reviews ?? []).filter((r) => reviewerIds.includes(r.reviewerId));
}

function reviewNotification(
  project: Project,
  recipientId: string,
  fromName: string,
  kind: Notification["kind"],
  snippet: string,
  now: string,
): Notification {
  return {
    id: `n-${Date.now()}-${kind}-${recipientId}`,
    workspaceId: project.workspaceId,
    recipientId,
    fromName,
    projectId: project.id,
    kind,
    snippet: snippet.length > 80 ? `${snippet.slice(0, 79)}…` : snippet,
    createdAt: now,
    read: false,
  };
}

// A decision goes to everyone assigned to the project, bar the reviewer.
export function decisionNotifications(
  project: Project,
  reviewer: { id: string; name: string },
  decision: ReviewDecision,
  note: string,
  now: string,
): Notification[] {
  return project.assigneeIds
    .filter((id) => id !== reviewer.id)
    .map((id) =>
      reviewNotification(
        project,
        id,
        reviewer.name,
        decision === "approved" ? "review-approved" : "review-changes",
        note.trim().replace(/\s+/g, " "),
        now,
      ),
    );
}

// A request to look again goes to the reviewers being asked.
export function reRequestNotifications(
  project: Project,
  reviewerIds: string[],
  from: { id: string; name: string },
  now: string,
): Notification[] {
  return reviewerIds
    .filter((id) => id !== from.id)
    .map((id) => reviewNotification(project, id, from.name, "review-request", project.title, now));
}
