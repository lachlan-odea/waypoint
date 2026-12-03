import { useState } from "react";
import type { CampaignMilestone, MilestoneType, Project, ProjectCancellation, SocialPost } from "../types";
import { isSocialMilestone, newMilestoneId, withoutSocialPost } from "../campaigns";
import { shiftIso } from "../dates";
import { MilestonePostLink } from "./MilestonePostLink";
import { MilestonePostDeleteDialog } from "./MilestonePostDeleteDialog";
import { MilestoneProjectDialog } from "./MilestoneProjectDialog";
import { workflowProjectsFor } from "../workflows";

type Props = {
  milestones: CampaignMilestone[];
  onChange: (milestones: CampaignMilestone[]) => void;
  // The milestone type picker's options (Settings → Types & tags).
  milestoneTypes: MilestoneType[];
  // The campaign's dates, for the "falls outside" warning and the date a
  // first milestone defaults to. An evergreen campaign has no end.
  startDate: string;
  endDate: string;
  evergreen?: boolean;
  // For the link from each social milestone to the post it created, and
  // the "delete the post too?" question when such a milestone is removed.
  socialPosts?: SocialPost[];
  onOpenSocialPost?: (postId: string) => void;
  // Called when the person chooses to delete a removed milestone's post as
  // well. The caller holds the ids until its save, so cancelling the editor
  // leaves the post alone.
  onDeletePost?: (postId: string) => void;
  // Told when a removal prompt opens and closes, so a window around the
  // editor can leave Escape to the prompt meanwhile.
  onPrompting?: (open: boolean) => void;
  // Every project, to find the ones a workflow created for a milestone:
  // removing such a milestone asks first, and offers to cancel them.
  projects?: Project[];
  // Called when the person chooses to cancel a removed milestone's project
  // as well. Like onDeletePost, the caller holds these until its save.
  onCancelProject?: (cancellation: ProjectCancellation) => void;
};

// The list of milestone rows shared by the campaign editor (Details tab and
// the New campaign window) and the Milestones tab's edit mode. Controlled:
// the caller owns the list and saves it.
export function CampaignMilestonesEditor({
  milestones,
  onChange,
  milestoneTypes,
  startDate,
  endDate,
  evergreen = false,
  socialPosts,
  onOpenSocialPost,
  onDeletePost,
  onPrompting,
  projects,
  onCancelProject,
}: Props) {
  // A milestone with a social post, waiting on "delete the post too?".
  const [removing, setRemovingState] = useState<CampaignMilestone | null>(null);
  function setRemoving(m: CampaignMilestone | null) {
    setRemovingState(m);
    onPrompting?.(!!m);
  }
  // A milestone a workflow created a project for, waiting on "remove this
  // milestone?". Asked before the post question when both apply.
  const [asking, setAskingState] = useState<CampaignMilestone | null>(null);
  function setAsking(m: CampaignMilestone | null) {
    setAskingState(m);
    onPrompting?.(!!m);
  }
  const askingProjects = asking ? workflowProjectsFor(asking.id, projects ?? []) : [];

  function patch(id: string, p: Partial<CampaignMilestone>) {
    onChange(milestones.map((m) => (m.id === id ? { ...m, ...p } : m)));
  }

  function add() {
    // Default to the day after the last milestone, or the start date, so a
    // run of "EDM 1 / EDM 2 / EDM 3" needs a label each and little else.
    const last = milestones[milestones.length - 1];
    const date = last?.date ? shiftIso(last.date, 1) : startDate;
    onChange([...milestones, { id: newMilestoneId(), date, label: "", done: false }]);
  }

  // A milestone a workflow created a project for asks about the project
  // first; one whose post still exists then asks about the post. One with
  // neither just goes.
  function remove(id: string) {
    const m = milestones.find((x) => x.id === id);
    if (m && onCancelProject && workflowProjectsFor(m.id, projects ?? []).length > 0) {
      setAsking(m);
      return;
    }
    removeAfterProject(id);
  }

  function removeAfterProject(id: string) {
    const m = milestones.find((x) => x.id === id);
    const postId = m?.socialPostId;
    if (m && postId && socialPosts?.some((p) => p.id === postId)) {
      setRemoving(m);
      return;
    }
    drop(id);
  }

  function confirmProjectRemoval(cancelReason: string | null) {
    if (!asking) return;
    if (cancelReason !== null) {
      askingProjects.forEach((p) => onCancelProject?.({ projectId: p.id, reason: cancelReason }));
    }
    const id = asking.id;
    setAsking(null);
    removeAfterProject(id);
  }

  function drop(id: string) {
    onChange(milestones.filter((m) => m.id !== id));
  }

  function confirmRemoval(deletePost: boolean) {
    if (!removing) return;
    const postId = removing.socialPostId;
    if (deletePost && postId) onDeletePost?.(postId);
    drop(removing.id);
    setRemoving(null);
  }

  // A milestone can fall before any campaign's start, and after a dated
  // one's end; an evergreen campaign has no end to fall after.
  const isOutside = (m: CampaignMilestone) =>
    !!m.date && (m.date < startDate || (!evergreen && m.date > endDate));
  const outside = milestones.filter(isOutside).length;

  const removingPost = removing ? socialPosts?.find((p) => p.id === removing.socialPostId) : undefined;

  return (
    <>
      {milestones.length === 0 ? (
        <p className="muted small">No milestones yet.</p>
      ) : (
        <div className="camp-ms-list">
          {milestones.map((m) => (
            <div key={m.id} className={`camp-ms-row ${isOutside(m) ? "outside" : ""}`}>
              <label className="camp-ms-done" title="Done">
                <input
                  type="checkbox"
                  checked={m.done}
                  onChange={(e) => patch(m.id, { done: e.target.checked })}
                />
              </label>
              <input
                type="date"
                value={m.date}
                onChange={(e) => patch(m.id, { date: e.target.value })}
              />
              <select
                value={m.label}
                onChange={(e) => patch(m.id, { label: e.target.value })}
                aria-label="Milestone type"
              >
                <option value="" disabled>
                  Choose a type…
                </option>
                {milestoneTypes.map((t) => (
                  <option key={t.id} value={t.label}>
                    {t.label}
                  </option>
                ))}
                {/* A milestone whose type predates the list, or was since
                    renamed or removed, keeps its own text. */}
                {m.label && !milestoneTypes.some((t) => t.label === m.label) && (
                  <option value={m.label}>{m.label}</option>
                )}
              </select>
              {m.socialPostId ? (
                onOpenSocialPost && (
                  <MilestonePostLink
                    milestone={m}
                    socialPosts={socialPosts ?? []}
                    onOpen={onOpenSocialPost}
                    // Cutting the link is enough here: the row then reads
                    // "Creates a draft social post on save", and the save does.
                    onRedraft={
                      isSocialMilestone(m, milestoneTypes)
                        ? () => onChange(withoutSocialPost(milestones, m.id))
                        : undefined
                    }
                  />
                )
              ) : isSocialMilestone(m, milestoneTypes) ? (
                <span className="field-hint camp-ms-post-hint">Creates a draft social post on save</span>
              ) : (
                // Social milestones link to their post; the rest can carry a
                // link to their asset for the SharePoint page.
                <input
                  type="url"
                  className="camp-ms-url"
                  value={m.url ?? ""}
                  placeholder="Link (optional)"
                  aria-label={`Link for ${m.label || "this milestone"}`}
                  onChange={(e) => patch(m.id, { url: e.target.value })}
                />
              )}
              <button type="button" className="link-btn" onClick={() => remove(m.id)}>
                Remove
              </button>
              <input
                className="camp-ms-desc"
                value={m.description ?? ""}
                maxLength={200}
                placeholder="Short description (optional)"
                aria-label={`Description for ${m.label || "this milestone"}`}
                onChange={(e) => patch(m.id, { description: e.target.value })}
              />
            </div>
          ))}
        </div>
      )}
      {outside > 0 && (
        <p className="field-hint warn">
          {outside === 1
            ? "One milestone falls outside the campaign dates."
            : `${outside} milestones fall outside the campaign dates.`}{" "}
          That's allowed, but check it's intended.
        </p>
      )}
      <div className="section-actions" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="btn-mini" onClick={add}>
          + Add milestone
        </button>
      </div>
      {asking && askingProjects.length > 0 && (
        <MilestoneProjectDialog
          milestone={asking}
          projects={askingProjects}
          onRemove={confirmProjectRemoval}
          onCancel={() => setAsking(null)}
        />
      )}
      {removing && removingPost && (
        <MilestonePostDeleteDialog
          milestone={removing}
          post={removingPost}
          onDeletePost={() => confirmRemoval(true)}
          onKeepPost={() => confirmRemoval(false)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}
