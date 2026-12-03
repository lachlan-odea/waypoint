import { useEffect, useState } from "react";
import type { CampaignMilestone, Project } from "../types";
import { formatShort } from "../dates";

type Props = {
  milestone: CampaignMilestone;
  // The open projects a workflow created for this milestone.
  projects: Project[];
  // Remove the milestone. `cancelReason` is set when the person chose to
  // cancel the projects as well, and is why.
  onRemove: (cancelReason: string | null) => void;
  // Leave the milestone where it is.
  onCancel: () => void;
};

// Asked when a milestone that a workflow created a project for is removed
// from a campaign: confirm the removal, and say whether the project should
// be cancelled with it (and why) or carry on without the milestone.
export function MilestoneProjectDialog({ milestone, projects, onRemove, onCancel }: Props) {
  const [cancelToo, setCancelToo] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const one = projects.length === 1;
  const it = one ? "the project" : "the projects";
  const needsReason = cancelToo && !reason.trim();

  return (
    <div className="modal-overlay confirm-overlay">
      <div
        className="modal confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ms-project-title"
        aria-describedby="ms-project-body"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <h2 className="modal-title-static" id="ms-project-title">
            Remove this milestone?
          </h2>
        </header>
        <div className="modal-body" id="ms-project-body">
          <p style={{ margin: 0 }}>
            A workflow created {one ? "a project" : `${projects.length} projects`} for the{" "}
            <strong>{milestone.label}</strong> milestone you're removing:
          </p>
          {projects.map((p) => {
            const open = p.milestones.filter((t) => !t.done).length;
            return (
              <p key={p.id} className="confirm-post">
                <strong>{p.title || "Untitled project"}</strong>
                <span className="muted small">
                  Due {p.dueDate ? formatShort(p.dueDate) : "not set"} ·{" "}
                  {p.milestones.length === 0 ? "no tasks" : `${open} of ${p.milestones.length} tasks open`}
                </span>
              </p>
            );
          })}
          <label className="soc-check">
            <input type="radio" name="ms-project-choice" checked={!cancelToo} onChange={() => setCancelToo(false)} />
            <span>
              Keep {it}
              <span className="soc-check-hint">
                {one ? "It stays" : "They stay"} on the board as {one ? "it is" : "they are"}, with the dates {one ? "it has" : "they have"} now.
              </span>
            </span>
          </label>
          <label className="soc-check">
            <input type="radio" name="ms-project-choice" checked={cancelToo} onChange={() => setCancelToo(true)} />
            <span>
              Cancel {it} too
              <span className="soc-check-hint">
                {one ? "It moves" : "They move"} to Cancelled, with your reason on {one ? "it" : "each"}.
              </span>
            </span>
          </label>
          {cancelToo && (
            <label className="field">
              <span>Why {one ? "is it" : "are they"} being cancelled?</span>
              <textarea
                rows={3}
                value={reason}
                maxLength={500}
                autoFocus
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. The EDM was dropped from the campaign"
              />
            </label>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            Nothing changes until you save the campaign.
          </p>
        </div>
        <footer className="modal-foot">
          <button style={{ marginRight: "auto" }} onClick={onCancel}>
            Keep the milestone
          </button>
          <button
            className="danger"
            disabled={needsReason}
            title={needsReason ? "Say why the project is being cancelled" : undefined}
            onClick={() => onRemove(cancelToo ? reason.trim() : null)}
          >
            {cancelToo ? `Remove and cancel ${it}` : "Remove the milestone"}
          </button>
        </footer>
      </div>
    </div>
  );
}
