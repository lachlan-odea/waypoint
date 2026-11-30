import { useState } from "react";
import type { Designer, Notification, Project, ReviewDecision } from "../types";
import { timeAgo } from "../dates";
import {
  changesRequestedBy,
  decisionNotifications,
  reRequestNotifications,
  reviewBy,
  reviewDecisionLabel,
  reviewState,
  reviewStateLabel,
  withReviewDecision,
  withReviewReRequested,
} from "../review";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { SideCard, StatusChip, type WpStatus } from "./pages/ItemPage";

type Props = {
  project: Project;
  designers: Designer[];
  currentDesignerId: string;
  currentDesignerName: string;
  onChange: (updater: (p: Project) => Project) => void;
  onNotify: (notifications: Notification[]) => void;
  // Opens wherever reviewers are picked (the Details tab).
  onEditReviewers: () => void;
};

const STATE_CHIP: Record<"pending" | "changes" | "approved", WpStatus> = {
  pending: "review",
  changes: "blocked",
  approved: "complete",
};

// The review on a project's page: who was asked and what each said, the
// approve / needs work form for a reviewer who hasn't answered, and the way
// back into the queue once the work's been fixed. Rendered only when the
// project has reviewers.
export function ReviewPanel({
  project,
  designers,
  currentDesignerId,
  currentDesignerName,
  onChange,
  onNotify,
  onEditReviewers,
}: Props) {
  const state = reviewState(project);
  const reviewerIds = project.reviewerIds ?? [];
  const isReviewer = reviewerIds.includes(currentDesignerId);
  const mine = reviewBy(project, currentDesignerId);

  const [note, setNote] = useState("");
  // A reviewer who has answered can reopen the form to change their mind.
  const [changing, setChanging] = useState(false);
  const [needNote, setNeedNote] = useState(false);

  if (state === "none") return null;

  const me = { id: currentDesignerId, name: currentDesignerName };
  const showForm = isReviewer && (!mine || changing);
  // Reviewers other than you who sent it back: the ones a re-request goes to.
  const sentBack = changesRequestedBy(project).filter((r) => r.reviewerId !== currentDesignerId);
  const nameOf = (id: string) => designers.find((d) => d.id === id)?.name ?? "A reviewer";

  function decide(decision: ReviewDecision) {
    if (decision === "changes" && !note.trim()) {
      setNeedNote(true);
      return;
    }
    const now = new Date().toISOString();
    onChange((p) => withReviewDecision(p, me, decision, note, now));
    onNotify(decisionNotifications(project, me, decision, note, now));
    setNote("");
    setNeedNote(false);
    setChanging(false);
  }

  function askAgain() {
    const ids = sentBack.map((r) => r.reviewerId);
    onChange((p) => withReviewReRequested(p, ids));
    onNotify(reRequestNotifications(project, ids, me, new Date().toISOString()));
  }

  return (
    <SideCard
      className="review-card"
      title="Review"
      aside={<StatusChip status={STATE_CHIP[state]}>{reviewStateLabel(state)}</StatusChip>}
    >
      <ul className="review-list">
        {reviewerIds.map((id) => {
          const person = designers.find((d) => d.id === id);
          const r = reviewBy(project, id);
          return (
            <li key={id}>
              <span className="review-who">
                {person && <Avatar designer={person} size={22} />}
                <b>{nameOf(id)}</b>
                {id === currentDesignerId && <span className="item-hint">you</span>}
              </span>
              {r ? (
                <StatusChip status={r.decision === "approved" ? "complete" : "blocked"}>
                  {reviewDecisionLabel(r.decision)}
                </StatusChip>
              ) : (
                <StatusChip status="review">Awaiting</StatusChip>
              )}
              {r && <span className="review-when">{timeAgo(r.decidedAt)}</span>}
              {r?.note && <p className="review-note">{r.note}</p>}
            </li>
          );
        })}
      </ul>

      {showForm && (
        <div className="review-form">
          <label className="item-hint" htmlFor={`review-note-${project.id}`}>
            {mine ? "Change your decision" : "Your decision"}. The note goes to the assignees and into the comments.
          </label>
          <textarea
            id={`review-note-${project.id}`}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (e.target.value.trim()) setNeedNote(false);
            }}
            rows={3}
            placeholder="What's good, or what needs to change"
            aria-invalid={needNote}
          />
          {needNote && (
            <span className="field-hint warn" role="alert">
              Say what needs to change so they know what to fix.
            </span>
          )}
          <div className="review-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => decide("approved")}>
              <Icon name="checkmark" size={14} /> Approve
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => decide("changes")}>
              Needs work
            </button>
            {changing && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setChanging(false);
                  setNeedNote(false);
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      )}

      {isReviewer && mine && !changing && (
        <button type="button" className="link-btn" onClick={() => setChanging(true)}>
          Change my decision
        </button>
      )}

      {sentBack.length > 0 && (
        <div className="review-again">
          <span className="item-hint">
            Made the changes? Send it back to {sentBack.map((r) => nameOf(r.reviewerId)).join(" and ")} for another look.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={askAgain}>
            Ask for another review
          </button>
        </div>
      )}

      <button type="button" className="link-btn" onClick={onEditReviewers}>
        Change reviewers on Details
      </button>
    </SideCard>
  );
}
