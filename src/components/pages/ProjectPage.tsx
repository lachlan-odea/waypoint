import { useState } from "react";
import type {
  BigRock,
  Campaign,
  Designer,
  Notification,
  Priority,
  Project,
  ProjectFile,
  ProjectStatus,
  SocialPost,
  Workspace,
} from "../../types";
import {
  PROJECT_STATUSES,
  brandColor,
  projectStatusLabel,
  socialStatusMeta,
} from "../../constants";
import { projectContentTypes } from "../../contentTypes";
import { daysUntil, formatShort, timeAgo, todayIso } from "../../dates";
import { copyText, projectShareUrl } from "../../share";
import { socialPostTitle } from "../../socialPosts";
import { fileHost, fileNameFrom, fileUrl, newFileId } from "../../projectFiles";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { GripDots } from "../DragGrip";
import { dropPosition, reorderIds } from "../../dragReorder";
import { LinkifiedText } from "../LinkifiedText";
import { ProjectDetailModal } from "../ProjectDetailModal";
import { ReviewPanel } from "../ReviewPanel";
import { reviewBy, reviewDecisionLabel, reviewState, reviewStateLabel } from "../../review";
import { BigRockChips } from "../BigRockPicker";
import { rocksFor } from "../../bigRocks";
import { useBasecampLink, useBasecampStatus } from "../../basecamp";
import "../../basecamp.css";
import {
  EmptyNote,
  ItemGrid,
  ItemPage,
  KeyValues,
  ReadyCount,
  ReadyWhen,
  SideCard,
  StatusChip,
  type StripCell,
  type WpStatus,
} from "./ItemPage";
import { countdownFor } from "./countdown";

type Props = {
  project: Project;
  // Admins can see (and mark) any confidential project.
  isAdmin: boolean;
  designers: Designer[];
  reviewers: Designer[];
  workspaces: Workspace[];
  // Every campaign and every social post; the page picks out the ones
  // linked to this project.
  campaigns: Campaign[];
  socialPosts: SocialPost[];
  contentTypeOptions: readonly string[];
  bigRocks: BigRock[];
  currentDesignerId: string;
  currentDesignerName: string;
  tab: string;
  onTab: (tab: string) => void;
  // Back to the project's team board.
  onBack: () => void;
  onChange: (updater: (p: Project) => Project) => void;
  onSetReviewers: (reviewerIds: string[]) => void;
  onStatusChange: (status: ProjectStatus) => void;
  onArchiveToggle: (archived: boolean) => void;
  onDelete: () => void;
  // A copy of the project, opened in place of this one.
  onDuplicate: () => void;
  onNotify: (notifications: Notification[]) => void;
  onMoveToWorkspace: (workspaceId: string) => void;
  onOpenSocialPost: (postId: string) => void;
  onOpenCampaign: (campaignId: string) => void;
};

const STATUS_CHIP: Record<ProjectStatus, WpStatus> = {
  planning: "planning",
  active: "in-progress",
  paused: "draft",
  completed: "complete",
  cancelled: "blocked",
};

const PRIORITIES: Priority[] = ["Urgent", "High", "Normal", "Low"];

function newMilestoneId(): string {
  return `ms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// Whether the Tasks tab hides completed tasks: one per-browser preference
// for every project.
const HIDE_DONE_KEY = "waypoint.project.hideDoneTasks";

// Only the Comms team's projects can be made confidential.
const CONFIDENTIAL_TEAM_ID = "comms";

export function ProjectPage({
  project,
  isAdmin,
  designers,
  reviewers,
  workspaces,
  campaigns,
  socialPosts,
  contentTypeOptions,
  bigRocks,
  currentDesignerId,
  currentDesignerName,
  tab,
  onTab,
  onBack,
  onChange,
  onSetReviewers,
  onStatusChange,
  onArchiveToggle,
  onDelete,
  onDuplicate,
  onNotify,
  onMoveToWorkspace,
  onOpenSocialPost,
  onOpenCampaign,
}: Props) {
  const status: ProjectStatus = project.status ?? "active";
  const workspaceName =
    workspaces.find((w) => w.id === project.workspaceId)?.name ?? project.workspaceId;
  const assignees = project.assigneeIds
    .map((id) => designers.find((d) => d.id === id))
    .filter((d): d is Designer => !!d);
  const reviewerList = (project.reviewerIds ?? [])
    .map((id) => designers.find((d) => d.id === id))
    .filter((d): d is Designer => !!d);
  const review = reviewState(project);
  const contentTypes = projectContentTypes(project);
  const linkedCampaigns = campaigns
    .filter((c) => c.projectIds.includes(project.id))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const linkedPosts = socialPosts
    .filter((p) => p.projectId === project.id)
    .sort((a, b) => (b.date || "0000").localeCompare(a.date || "0000"));
  const projectRocks = rocksFor(project.bigRockIds, bigRocks);
  const confidential = !!project.confidential;
  // Shown on Comms projects, and on any project that's already confidential
  // (one moved off Comms keeps its lock until someone lifts it).
  const offerConfidential = confidential || project.workspaceId === CONFIDENTIAL_TEAM_ID;
  // Marking it needs you to be able to see it afterwards; Firestore refuses
  // otherwise, so say so before they try.
  const canMarkConfidential = isAdmin || project.assigneeIds.includes(currentDesignerId);
  // Basecamp: offered once it's connected, and kept on show for a project
  // that's switched on or was ever sent, so its state is never hidden.
  const basecamp = useBasecampStatus().status;
  const basecampLink = useBasecampLink(project.id);
  const basecampOn = !!project.syncToBasecamp;
  const offerBasecamp = basecamp?.connected === true || basecampOn || !!basecampLink?.basecampId;
  const basecampMissing = basecampOn ? (basecampLink?.peopleMissing ?? []) : [];
  const basecampHint = confidential
    ? "Confidential projects are never sent to Basecamp"
    : !basecampOn
      ? basecampLink?.basecampId
        ? project.source === "basecamp"
          ? "Created from a Basecamp project. Push to Basecamp to have its name, overview, due date and assignees follow this project there"
          : "No longer kept in step. The Basecamp project is still there"
        : "Creates this project in Basecamp, adds its assignees and keeps it in step"
      : basecampLink?.basecampId
        ? basecampLink.remote?.status === "missing"
          ? "Basecamp no longer has this project: it was trashed or deleted there"
          : "In Basecamp. Its name, overview, due date, archived state and assignees follow this project"
        : basecamp?.connected !== true
          ? "Waiting for Basecamp to be connected"
          : basecampLink?.state === "failed"
            ? "Couldn't be created in Basecamp yet. It's tried again every hour"
            : "Creating it in Basecamp…";

  const tasks = project.milestones;
  const tasksDone = tasks.filter((m) => m.done).length;
  const openTasks = tasks.filter((m) => !m.done);
  const today = todayIso();
  const taskLate = (m: Project["milestones"][number]) => !m.done && !!m.dueDate && m.dueDate < today;
  const taskOwner = (m: Project["milestones"][number]) =>
    m.assigneeId ? designers.find((d) => d.id === m.assigneeId) : undefined;
  // Anyone can take a task, not only the project's assignees.
  const people = designers.slice().sort((a, b) => a.name.localeCompare(b.name));
  const closed = status === "completed" || status === "cancelled";
  const days = closed ? null : daysUntil(project.dueDate || undefined);
  const overdue = days !== null && days < 0;
  const countdown =
    status === "cancelled"
      ? { value: "Off", label: "project cancelled" }
      : status === "completed"
      ? { value: "Done", label: "project completed" }
      : countdownFor(days, {
          none: "no due date",
          before: "days to due date",
          today: "due today",
          after: "days overdue",
        });

  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
  async function copyLink() {
    const ok = await copyText(projectShareUrl(project.id));
    setShareState(ok ? "copied" : "failed");
    window.setTimeout(() => setShareState("idle"), 2500);
  }

  // File links on the Links tab: a name (optional) and a web address.
  const files = project.files ?? [];
  const [fileName, setFileName] = useState("");
  const [fileAddress, setFileAddress] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  function addFile() {
    const url = fileUrl(fileAddress);
    if (!url) {
      setFileError("Enter the file's web address, like https://contoso.sharepoint.com/…");
      return;
    }
    if (files.some((f) => f.url === url)) {
      setFileError("That link is already on this project.");
      return;
    }
    const file: ProjectFile = {
      id: newFileId(),
      name: fileName.trim() || fileNameFrom(url),
      url,
      by: currentDesignerId,
      at: new Date().toISOString(),
    };
    onChange((p) => ({ ...p, files: [...(p.files ?? []), file] }));
    setFileName("");
    setFileAddress("");
    setFileError(null);
  }
  function removeFile(id: string) {
    onChange((p) => ({ ...p, files: (p.files ?? []).filter((f) => f.id !== id) }));
  }

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [newTask, setNewTask] = useState("");
  // The task being renamed in place, and its draft text.
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState("");

  function toggleTask(id: string) {
    onChange((p) => ({
      ...p,
      milestones: p.milestones.map((m) => (m.id === id ? { ...m, done: !m.done } : m)),
    }));
  }
  function addTask() {
    const label = newTask.trim();
    if (!label) return;
    onChange((p) => ({
      ...p,
      milestones: [...p.milestones, { id: newMilestoneId(), label, done: false }],
    }));
    setNewTask("");
  }
  function removeTask(id: string) {
    onChange((p) => ({ ...p, milestones: p.milestones.filter((m) => m.id !== id) }));
    if (editingTaskId === id) setEditingTaskId(null);
  }
  function startEditTask(id: string, label: string) {
    setEditingTaskId(id);
    setTaskDraft(label);
  }
  function saveEditTask() {
    const id = editingTaskId;
    if (!id) return;
    const label = taskDraft.trim();
    if (label) {
      onChange((p) => ({
        ...p,
        milestones: p.milestones.map((m) => (m.id === id ? { ...m, label } : m)),
      }));
    }
    setEditingTaskId(null);
  }
  // Assign a task (or clear it with ""). The new assignee is notified,
  // unless they assigned it to themselves.
  function setTaskAssignee(id: string, assigneeId: string) {
    const task = project.milestones.find((m) => m.id === id);
    if (!task || (task.assigneeId ?? "") === assigneeId) return;
    onChange((p) => ({
      ...p,
      milestones: p.milestones.map((m) => (m.id === id ? { ...m, assigneeId: assigneeId || undefined } : m)),
    }));
    if (assigneeId && assigneeId !== currentDesignerId) {
      onNotify([
        {
          id: `n-${Date.now()}-${assigneeId}`,
          workspaceId: project.workspaceId,
          recipientId: assigneeId,
          fromName: currentDesignerName,
          projectId: project.id,
          kind: "task",
          snippet: task.dueDate ? `${task.label} (due ${formatShort(task.dueDate)})` : task.label,
          createdAt: new Date().toISOString(),
          read: false,
        },
      ]);
    }
  }
  function setTaskDue(id: string, dueDate: string) {
    onChange((p) => ({
      ...p,
      milestones: p.milestones.map((m) => (m.id === id ? { ...m, dueDate: dueDate || undefined } : m)),
    }));
  }
  // Drag to reorder. Only the grip starts a drag (the row holds inputs);
  // the row under the pointer shows a line where the task will land.
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [taskDrop, setTaskDrop] = useState<{ id: string; position: "before" | "after" } | null>(null);
  function endTaskDrag() {
    setDraggingTaskId(null);
    setTaskDrop(null);
  }
  function dropTask(fromId: string, toId: string, position: "before" | "after") {
    onChange((p) => {
      const ids = reorderIds(p.milestones.map((m) => m.id), fromId, toId, position);
      const byId = new Map(p.milestones.map((m) => [m.id, m]));
      return { ...p, milestones: ids.map((id) => byId.get(id)!) };
    });
  }
  // Completed tasks can be hidden on the Tasks tab. They stay on the
  // project, and still count in "x of y".
  const [hideDone, setHideDoneState] = useState(() => {
    try {
      return localStorage.getItem(HIDE_DONE_KEY) === "1";
    } catch {
      return false;
    }
  });
  function setHideDone(next: boolean) {
    setHideDoneState(next);
    try {
      localStorage.setItem(HIDE_DONE_KEY, next ? "1" : "0");
    } catch {
      // per-browser preference only
    }
  }
  const visibleTasks = hideDone ? openTasks : tasks;
  // One step up or down among the tasks on screen, so with completed tasks
  // hidden a move never appears to do nothing.
  function moveTask(id: string, dir: -1 | 1) {
    const i = visibleTasks.findIndex((m) => m.id === id);
    const neighbour = visibleTasks[i + dir];
    if (i < 0 || !neighbour) return;
    dropTask(id, neighbour.id, dir < 0 ? "before" : "after");
  }

  const reqs: [string, boolean][] = [
    ["Brief linked", !!project.briefUrl.trim()],
    ["Someone assigned", project.assigneeIds.length > 0],
    ["Due date set", !!project.dueDate],
    ["Content type tagged", contentTypes.length > 0],
    ["Every task done", tasks.length > 0 && tasksDone === tasks.length],
    // Only once a review has been asked for.
    ...(review === "none" ? [] : ([["Review approved", review === "approved"]] as [string, boolean][])),
  ];

  // The lifecycle as the stage strip: click a stage to move the project.
  const strip: StripCell[] = PROJECT_STATUSES.map((s, i) => {
    const idx = PROJECT_STATUSES.findIndex((x) => x.value === status);
    const state = i < idx ? "done" : i === idx ? "current" : "open";
    return {
      key: s.value,
      n: String(i + 1).padStart(2, "0"),
      label: s.label,
      detail:
        s.value === status
          ? "Now"
          : s.value === "completed" && project.dueDate
            ? `Due ${formatShort(project.dueDate)}`
            : undefined,
      state,
      active: s.value === status,
      title: `Move to ${s.label}`,
      onClick: () => onStatusChange(s.value),
    };
  });

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "details", label: "Details" },
    { id: "tasks", label: "Tasks", count: openTasks.length },
    { id: "comments", label: "Comments", count: project.comments.length },
    { id: "links", label: "Links", count: files.length + linkedCampaigns.length + linkedPosts.length },
  ];

  // The full editor is the Details tab; the same component, narrowed to
  // its comment thread, is the Comments tab.
  const editorProps = {
    project,
    designers,
    reviewers,
    workspaces,
    currentDesignerId,
    currentDesignerName,
    contentTypeOptions,
    bigRocks,
    onClose: onBack,
    onChange,
    onSetReviewers,
    onStatusChange,
    onArchiveToggle,
    onDelete,
    onNotify,
    onMoveToWorkspace,
    onOpenSocialPost,
    onOpenCampaign,
  };

  const facts = [
    { label: "Due", value: project.dueDate ? <b className="mono">{formatShort(project.dueDate)}</b> : "Not set" },
    { label: "Tasks", value: <b className="mono">{tasksDone}/{tasks.length}</b> },
    {
      label: "Assigned",
      value: assignees.length ? (
        <span className="item-people">
          {assignees.map((d) => (
            <Avatar key={d.id} designer={d} size={20} />
          ))}
          <span>{assignees.map((d) => d.name).join(", ")}</span>
        </span>
      ) : (
        "Nobody yet"
      ),
    },
    { label: "Team", value: workspaceName },
    {
      label: "Source",
      value:
        project.source === "outlook"
          ? "Outlook"
          : project.source === "teams"
            ? "Teams"
            : project.source === "workflow"
              ? `Workflow${project.workflow?.workflowName ? `: ${project.workflow.workflowName}` : ""}`
              : "Manual",
    },
    ...(project.status === "cancelled" && project.cancelReason
      ? [{ label: "Cancelled because", value: project.cancelReason }]
      : []),
  ];

  return (
    <ItemPage
      kind="project"
      crumbs={[
        { label: workspaceName, onClick: onBack },
        { label: project.title || "Untitled project", onClick: tab === "overview" ? undefined : () => onTab("overview") },
        ...(tab === "overview" ? [] : [{ label: tabs.find((t) => t.id === tab)?.label ?? tab }]),
      ]}
      eyebrow={[confidential ? "Confidential project" : "", workspaceName, project.brand, project.client]
        .filter(Boolean)
        .join(" · ")}
      notice={
        confidential ? (
          <div className="item-band-notice confidential" role="note">
            <Icon name="lock" size={16} />
            Confidential project
            <small>Only its assignees and admins can see it</small>
          </div>
        ) : undefined
      }
      title={project.title || "Untitled project"}
      subtitle={contentTypes.length ? contentTypes.join(" · ") : undefined}
      countdown={countdown}
      chips={
        <>
          {confidential && (
            <span className="item-chip confidential">
              <Icon name="lock" size={12} /> Confidential
            </span>
          )}
          <StatusChip status={STATUS_CHIP[status]}>{projectStatusLabel(status)}</StatusChip>
          <span className={`item-chip priority-${project.priority.toLowerCase()}`}>{project.priority}</span>
          {review !== "none" && (
            <StatusChip status={review === "approved" ? "complete" : review === "changes" ? "blocked" : "review"}>
              {reviewStateLabel(review)}
            </StatusChip>
          )}
          {overdue && <StatusChip status="blocked">Overdue</StatusChip>}
          {project.archived && <span className="item-chip">Archived</span>}
          <BigRockChips rocks={bigRocks} ids={project.bigRockIds} />
        </>
      }
      facts={facts}
      actions={
        <>
          {project.briefUrl.trim() && (
            <a className="btn btn-ghost btn-sm" href={project.briefUrl} target="_blank" rel="noopener noreferrer">
              <Icon name="file" size={14} /> Open brief
            </a>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={copyLink}>
            <Icon name="link" size={14} />
            {shareState === "copied" ? "Link copied" : shareState === "failed" ? "Copy failed" : "Copy link"}
          </button>
        </>
      }
      tabs={tabs}
      tab={tab}
      onTab={onTab}
      strip={strip}
      stripLabel="Project lifecycle"
    >
      {tab === "details" ? (
        <ProjectDetailModal inline {...editorProps} />
      ) : tab === "comments" ? (
        <ItemGrid
          main={
            <SideCard title="Comments" aside={<span className="item-hint">Mention a teammate with @ to notify them</span>}>
              <ProjectDetailModal inline section="comments" {...editorProps} />
            </SideCard>
          }
          sideTop={
            <SideCard title="Thread">
              <KeyValues
                rows={[
                  { label: "Comments", value: <b className="mono">{project.comments.filter((c) => !c.parentId).length}</b> },
                  { label: "Replies", value: <b className="mono">{project.comments.filter((c) => !!c.parentId).length}</b> },
                  {
                    label: "Latest",
                    value: project.comments.length
                      ? timeAgo(project.comments.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0].createdAt)
                      : "—",
                  },
                ]}
              />
            </SideCard>
          }
        />
      ) : tab === "tasks" ? (
        <ItemGrid
          main={
            <SideCard
              title="Tasks"
              aside={
                <span className="item-card-actions">
                  {tasksDone > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-pressed={hideDone}
                      title={hideDone ? "Show the completed tasks again" : "Hide the completed tasks. They stay on the project"}
                      onClick={() => setHideDone(!hideDone)}
                    >
                      {hideDone ? `Show completed (${tasksDone})` : "Hide completed"}
                    </button>
                  )}
                  <span className="item-counter">{tasksDone} of {tasks.length}</span>
                </span>
              }
            >
              {tasks.length === 0 ? (
                <EmptyNote>No tasks yet. Add the steps this project goes through.</EmptyNote>
              ) : visibleTasks.length === 0 ? (
                <EmptyNote>
                  {tasksDone === 1 ? "The one task is completed and hidden." : `All ${tasksDone} tasks are completed and hidden.`}
                </EmptyNote>
              ) : (
                <ul className="item-tasks">
                  {visibleTasks.map((m) => {
                    const owner = taskOwner(m);
                    const dropHere =
                      draggingTaskId && draggingTaskId !== m.id && taskDrop?.id === m.id ? taskDrop.position : null;
                    return (
                    <li
                      key={m.id}
                      className={[
                        m.done ? "done" : taskLate(m) ? "late" : "",
                        draggingTaskId === m.id ? "dragging" : "",
                        dropHere ? `drop-${dropHere}` : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onDragOver={(e) => {
                        if (!draggingTaskId || draggingTaskId === m.id) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        const position = dropPosition(e);
                        setTaskDrop((cur) => (cur?.id === m.id && cur.position === position ? cur : { id: m.id, position }));
                      }}
                      onDragLeave={(e) => {
                        const next = e.relatedTarget as Node | null;
                        if (next && e.currentTarget.contains(next)) return;
                        setTaskDrop((cur) => (cur?.id === m.id ? null : cur));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggingTaskId && taskDrop?.id === m.id) dropTask(draggingTaskId, m.id, taskDrop.position);
                        endTaskDrag();
                      }}
                    >
                      <button
                        type="button"
                        className="item-task-grip"
                        draggable
                        data-task-grip={m.id}
                        title="Drag to reorder"
                        aria-label={`Reorder ${m.label}. Use the up and down arrow keys to move it.`}
                        onDragStart={(e) => {
                          setDraggingTaskId(m.id);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", m.id);
                          // Drag the whole row, not just the grip.
                          const row = e.currentTarget.closest("li");
                          if (row) e.dataTransfer.setDragImage(row, 16, row.offsetHeight / 2);
                        }}
                        onDragEnd={endTaskDrag}
                        onKeyDown={(e) => {
                          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                          e.preventDefault();
                          moveTask(m.id, e.key === "ArrowUp" ? -1 : 1);
                          // The row moves in the DOM; keep the keyboard on its grip.
                          requestAnimationFrame(() =>
                            document.querySelector<HTMLElement>(`[data-task-grip="${m.id}"]`)?.focus(),
                          );
                        }}
                      >
                        <GripDots />
                      </button>
                      <button
                        type="button"
                        className="item-tick"
                        aria-pressed={m.done}
                        aria-label={`${m.label}: ${m.done ? "done" : "not done"}`}
                        onClick={() => toggleTask(m.id)}
                      >
                        {m.done && <Icon name="checkmark" size={12} />}
                      </button>
                      {editingTaskId === m.id ? (
                        <input
                          className="item-task-edit"
                          autoFocus
                          value={taskDraft}
                          aria-label="Task"
                          onChange={(e) => setTaskDraft(e.target.value)}
                          onBlur={saveEditTask}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              saveEditTask();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingTaskId(null);
                            }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="item-task-label item-task-edit-btn"
                          title="Click to edit"
                          onClick={() => startEditTask(m.id, m.label)}
                        >
                          {m.label}
                        </button>
                      )}
                      <span className="item-task-meta">
                        <span className="item-task-who">
                          {owner && <Avatar designer={owner} size={20} />}
                          <select
                            className={`item-task-select${m.assigneeId ? "" : " is-empty"}`}
                            value={m.assigneeId ?? ""}
                            aria-label={`Assign ${m.label}`}
                            onChange={(e) => setTaskAssignee(m.id, e.target.value)}
                          >
                            <option value="">Unassigned</option>
                            {m.assigneeId && !owner && <option value={m.assigneeId}>No longer a member</option>}
                            {people.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </span>
                        <input
                          type="date"
                          className={`item-task-date${m.dueDate ? "" : " is-empty"}`}
                          value={m.dueDate ?? ""}
                          aria-label={`Due date for ${m.label}`}
                          title={taskLate(m) ? "Overdue" : undefined}
                          onChange={(e) => setTaskDue(m.id, e.target.value)}
                        />
                      </span>
                      <span className="item-task-tools">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => startEditTask(m.id, m.label)}
                          aria-label={`Edit ${m.label}`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => removeTask(m.id)}
                          aria-label={`Remove ${m.label}`}
                        >
                          Remove
                        </button>
                      </span>
                    </li>
                    );
                  })}
                </ul>
              )}
              <form
                className="item-addrow"
                onSubmit={(e) => {
                  e.preventDefault();
                  addTask();
                }}
              >
                <input
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  placeholder="Add a task"
                  aria-label="New task"
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!newTask.trim()}>
                  Add task
                </button>
              </form>
              <p className="item-hint">
                Drag a task by its handle to reorder. Click a task to rename it; Enter saves, Escape cancels. Whoever
                you assign a task to is notified and sees it on My Desk.
              </p>
            </SideCard>
          }
          sideTop={
            <SideCard title="Ready when" aside={<ReadyCount reqs={reqs} />}>
              <ReadyWhen reqs={reqs} action={completeAction()} />
            </SideCard>
          }
        />
      ) : tab === "links" ? (
        <ItemGrid
          main={
            <>
              <SideCard title="Files" aside={<span className="item-hint">Links to this project's files</span>}>
                {files.length === 0 ? (
                  <EmptyNote>No files linked yet. Add a link to a brief, artwork, a deck or a folder.</EmptyNote>
                ) : (
                  <ul className="item-files">
                    {files.map((f) => {
                      const by = f.by ? designers.find((d) => d.id === f.by) : undefined;
                      return (
                        <li key={f.id}>
                          <a className="item-file-link" href={f.url} target="_blank" rel="noopener noreferrer">
                            <Icon name="file" size={16} />
                            <span className="item-link-main">
                              <b>{f.name}</b>
                              <span className="item-hint">
                                {fileHost(f.url)}
                                {by ? ` · ${by.name}` : ""} · {timeAgo(f.at)}
                              </span>
                            </span>
                            <Icon name="external-link" size={14} />
                          </a>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => removeFile(f.id)}
                            aria-label={`Remove ${f.name}`}
                          >
                            Remove
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <form
                  className="item-addrow item-file-add"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    addFile();
                  }}
                >
                  <input
                    className="item-file-name"
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    placeholder="Name, e.g. Final artwork"
                    aria-label="File name"
                    autoComplete="off"
                    maxLength={120}
                  />
                  <input
                    value={fileAddress}
                    onChange={(e) => {
                      setFileAddress(e.target.value);
                      setFileError(null);
                    }}
                    type="url"
                    inputMode="url"
                    placeholder="Paste the file's link"
                    aria-label="File link"
                    aria-invalid={!!fileError}
                    aria-describedby={fileError ? "project-file-error" : undefined}
                    autoComplete="off"
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={!fileAddress.trim()}>
                    Add file
                  </button>
                </form>
                {fileError && (
                  <p className="item-hint item-file-error" id="project-file-error" role="alert">
                    {fileError}
                  </p>
                )}
                <p className="item-hint">
                  Files stay where they are: paste a SharePoint, OneDrive, Frame.io or Figma link. Whoever opens it still
                  needs access there. Leave the name blank to use the file's own.
                </p>
              </SideCard>
              <SideCard title="Campaigns" aside={<span className="item-hint">This project contributes to</span>}>
                {linkedCampaigns.length === 0 ? (
                  <EmptyNote>Not part of a campaign. Link it from the campaign's Details tab.</EmptyNote>
                ) : (
                  <ul className="item-links">
                    {linkedCampaigns.map((c) => (
                      <li key={c.id}>
                        <button type="button" className="item-link-row" onClick={() => onOpenCampaign(c.id)}>
                          <span className="item-swatch" style={{ background: c.color || brandColor(c.brand) }} />
                          <span className="item-link-main">
                            <b>{c.name}</b>
                            <span className="item-hint">
                              {c.evergreen ? `From ${formatShort(c.startDate)} · evergreen` : `${formatShort(c.startDate)} – ${formatShort(c.endDate)}`}
                              {c.brand ? ` · ${c.brand}` : ""}
                            </span>
                          </span>
                          <Icon name="chevron-right" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </SideCard>
              <SideCard title="Social posts" aside={<span className="item-hint">Posts that promote this work</span>}>
                {linkedPosts.length === 0 ? (
                  <EmptyNote>No posts link here yet. Link one from the post's editor on the Social calendar.</EmptyNote>
                ) : (
                  <ul className="item-links">
                    {linkedPosts.map((p) => {
                      const meta = socialStatusMeta(p.status);
                      return (
                        <li key={p.id}>
                          <button type="button" className="item-link-row" onClick={() => onOpenSocialPost(p.id)}>
                            <span className="item-swatch" style={{ background: meta.color }} />
                            <span className="item-link-main">
                              <b>{socialPostTitle(p)}</b>
                              <span className="item-hint">
                                {p.date ? formatShort(p.date) : "Unscheduled"} · {p.channel} · {meta.label}
                              </span>
                            </span>
                            <Icon name="chevron-right" size={16} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SideCard>
            </>
          }
          sideTop={
            <SideCard title="Share">
              <p className="item-hint">A link to this project. Whoever opens it still signs in.</p>
              <code className="item-code">{projectShareUrl(project.id)}</code>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyLink}>
                {shareState === "copied" ? "Link copied" : shareState === "failed" ? "Copy failed" : "Copy link"}
              </button>
            </SideCard>
          }
        />
      ) : (
        <ItemGrid
          main={
            <>
              <ReviewPanel
                project={project}
                designers={designers}
                currentDesignerId={currentDesignerId}
                currentDesignerName={currentDesignerName}
                onChange={onChange}
                onNotify={onNotify}
                onEditReviewers={() => onTab("details")}
              />
              <SideCard title="Up next" aside={<span className="item-hint">{openTasks.length} open</span>}>
                {openTasks.length === 0 ? (
                  <EmptyNote>{tasks.length ? "Every task is done." : "No tasks yet. Add them on the Tasks tab."}</EmptyNote>
                ) : (
                  <ul className="item-tasks">
                    {openTasks.slice(0, 5).map((m) => {
                      const owner = taskOwner(m);
                      return (
                        <li key={m.id} className={taskLate(m) ? "late" : ""}>
                          <button
                            type="button"
                            className="item-tick"
                            aria-pressed={false}
                            aria-label={`${m.label}: not done`}
                            onClick={() => toggleTask(m.id)}
                          />
                          <span className="item-task-label">{m.label}</span>
                          {m.dueDate && (
                            <span className="item-task-due mono">
                              {taskLate(m) ? "Overdue · " : ""}
                              {formatShort(m.dueDate)}
                            </span>
                          )}
                          {owner && <Avatar designer={owner} size={20} title={owner.name} />}
                        </li>
                      );
                    })}
                    {openTasks.length > 5 && (
                      <li className="item-more">
                        <button type="button" className="link-btn" onClick={() => onTab("tasks")}>
                          {openTasks.length - 5} more on the Tasks tab
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </SideCard>
              <SideCard
                title="Brief"
                aside={
                  <button type="button" className="link-btn" onClick={() => onTab("details")}>
                    Edit
                  </button>
                }
              >
                {project.overview.trim() ? (
                  <div className="item-prose">
                    <LinkifiedText text={project.overview} designers={designers} />
                  </div>
                ) : (
                  <EmptyNote>No overview yet. Write what this project is on the Details tab.</EmptyNote>
                )}
                {project.briefUrl.trim() && (
                  <a className="btn btn-secondary btn-sm" href={project.briefUrl} target="_blank" rel="noopener noreferrer">
                    <Icon name="external-link" size={14} /> Open the brief
                  </a>
                )}
              </SideCard>
              <SideCard
                title="Recent comments"
                aside={
                  <button type="button" className="link-btn" onClick={() => onTab("comments")}>
                    All comments
                  </button>
                }
              >
                {project.comments.length === 0 ? (
                  <EmptyNote>No comments yet.</EmptyNote>
                ) : (
                  <ul className="item-activity">
                    {project.comments
                      .slice()
                      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                      .slice(0, 4)
                      .map((c) => {
                        const author = designers.find((d) => d.name === c.author);
                        return (
                          <li key={c.id}>
                            {author ? (
                              <Avatar designer={author} size={24} />
                            ) : (
                              <span className="dot-avatar" style={{ width: 24, height: 24, fontSize: 10 }}>
                                {c.author.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <span className="item-activity-body">
                              <b>{c.author}</b>
                              <span className="item-prose">
                                <LinkifiedText text={c.text} designers={designers} />
                              </span>
                            </span>
                            <span className="item-activity-when">{timeAgo(c.createdAt)}</span>
                          </li>
                        );
                      })}
                  </ul>
                )}
              </SideCard>
            </>
          }
          sideTop={
            <>
              <SideCard title="Status & schedule">
                <KeyValues
                  rows={[
                    {
                      label: "Status",
                      value: (
                        <select
                          value={status}
                          onChange={(e) => onStatusChange(e.target.value as ProjectStatus)}
                          aria-label="Project status"
                        >
                          {PROJECT_STATUSES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      ),
                    },
                    {
                      label: "Due",
                      value: (
                        <span className="item-stack">
                          <input
                            type="date"
                            value={project.dueDate}
                            onChange={(e) => onChange((p) => ({ ...p, dueDate: e.target.value }))}
                            aria-label="Due date"
                          />
                          {overdue && <StatusChip status="blocked">Overdue by {-days!} day{-days! === 1 ? "" : "s"}</StatusChip>}
                          {!overdue && days !== null && days <= 7 && !closed && (
                            <StatusChip status="scheduled">{days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}`}</StatusChip>
                          )}
                        </span>
                      ),
                    },
                    {
                      label: "Priority",
                      value: (
                        <select
                          value={project.priority}
                          onChange={(e) => onChange((p) => ({ ...p, priority: e.target.value as Priority }))}
                          aria-label="Priority"
                        >
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      ),
                    },
                    {
                      label: "Owner",
                      value: assignees.length ? (
                        <span className="item-stack">
                          {assignees.map((d) => (
                            <span key={d.id} className="item-person">
                              <Avatar designer={d} size={20} /> {d.name}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="item-hint">Nobody yet</span>
                      ),
                    },
                    {
                      label: "Reviewers",
                      value: reviewerList.length ? (
                        <span className="item-stack">
                          {reviewerList.map((d) => {
                            const r = reviewBy(project, d.id);
                            return (
                              <span key={d.id} className="item-person">
                                <Avatar designer={d} size={20} /> {d.name}
                                <span className="item-hint">
                                  {r ? reviewDecisionLabel(r.decision) : "Awaiting"}
                                </span>
                              </span>
                            );
                          })}
                        </span>
                      ) : (
                        <span className="item-hint">None requested</span>
                      ),
                    },
                    {
                      label: "Team",
                      value: (
                        <select
                          value={project.workspaceId}
                          onChange={(e) => onMoveToWorkspace(e.target.value)}
                          aria-label="Team"
                        >
                          {workspaces.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      ),
                    },
                    ...(offerConfidential
                      ? [
                          {
                            label: "Confidential",
                            value: (
                              <label className="item-confidential-toggle">
                                <input
                                  type="checkbox"
                                  checked={confidential}
                                  disabled={!confidential && !canMarkConfidential}
                                  onChange={(e) =>
                                    onChange((p) => ({
                                      ...p,
                                      confidential: e.target.checked || undefined,
                                      // A confidential project is never sent to Basecamp.
                                      syncToBasecamp: e.target.checked ? undefined : p.syncToBasecamp,
                                    }))
                                  }
                                />
                                <span className="item-hint">
                                  {confidential
                                    ? "Only its assignees and admins can see it"
                                    : canMarkConfidential
                                      ? "Hide it from everyone not assigned"
                                      : "Assign yourself first to make it confidential"}
                                </span>
                              </label>
                            ),
                          },
                        ]
                      : []),
                    ...(offerBasecamp
                      ? [
                          {
                            label: "Basecamp",
                            value: (
                              <div className="item-basecamp">
                                <span className="item-hint">{basecampHint}</span>
                                {basecampMissing.length > 0 && (
                                  <span className="item-hint">
                                    Not added to the Basecamp project: {basecampMissing.join("; ")}
                                  </span>
                                )}
                                <div className="item-basecamp-actions">
                                  {!basecampOn && (
                                    <button
                                      type="button"
                                      className="btn-mini primary"
                                      disabled={confidential}
                                      onClick={() => onChange((p) => ({ ...p, syncToBasecamp: true }))}
                                    >
                                      Push to Basecamp
                                    </button>
                                  )}
                                  {basecampLink?.appUrl && (
                                    <a
                                      className="bc-open"
                                      href={basecampLink.appUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      Open in Basecamp
                                      <Icon name="external-link" size={13} />
                                    </a>
                                  )}
                                  {basecampOn && (
                                    <button
                                      type="button"
                                      className="link-btn"
                                      onClick={() => onChange((p) => ({ ...p, syncToBasecamp: undefined }))}
                                    >
                                      Stop syncing
                                    </button>
                                  )}
                                </div>
                                {basecampOn && basecampLink?.error && (
                                  <span className="field-hint warn">{basecampLink.error}</span>
                                )}
                              </div>
                            ),
                          },
                        ]
                      : []),
                    {
                      label: "Big Rocks",
                      value: projectRocks.length ? (
                        <span className="item-chips">
                          <BigRockChips rocks={bigRocks} ids={project.bigRockIds} />
                        </span>
                      ) : (
                        <span className="item-hint">None tagged</span>
                      ),
                    },
                  ]}
                />
                <button type="button" className="link-btn" onClick={() => onTab("details")}>
                  Change assignees, reviewers and Big Rocks on Details
                </button>
              </SideCard>
              <SideCard title="Ready when" aside={<ReadyCount reqs={reqs} />}>
                <ReadyWhen reqs={reqs} action={completeAction()} />
              </SideCard>
            </>
          }
          sideBottom={
            <>
              <SideCard title="Links">
                <ul className="item-flist">
                  {project.briefUrl.trim() && (
                    <li>
                      <Icon name="file" size={16} />
                      <a href={project.briefUrl} target="_blank" rel="noopener noreferrer">
                        Brief
                      </a>
                    </li>
                  )}
                  {files.slice(0, 4).map((f) => (
                    <li key={f.id}>
                      <Icon name="file" size={16} />
                      <a href={f.url} target="_blank" rel="noopener noreferrer">
                        {f.name}
                      </a>
                    </li>
                  ))}
                  {linkedCampaigns.map((c) => (
                    <li key={c.id}>
                      <Icon name="target" size={16} />
                      <button type="button" className="link-btn" onClick={() => onOpenCampaign(c.id)}>
                        {c.name}
                      </button>
                    </li>
                  ))}
                  {linkedPosts.slice(0, 4).map((p) => (
                    <li key={p.id}>
                      <Icon name="message-chat" size={16} />
                      <button type="button" className="link-btn" onClick={() => onOpenSocialPost(p.id)}>
                        {socialPostTitle(p)}
                      </button>
                    </li>
                  ))}
                  {!project.briefUrl.trim() && files.length === 0 && linkedCampaigns.length === 0 && linkedPosts.length === 0 && (
                    <li className="item-hint">Nothing linked yet.</li>
                  )}
                </ul>
                <button type="button" className="link-btn" onClick={() => onTab("links")}>
                  {files.length + linkedCampaigns.length + linkedPosts.length > 0 ? "Everything linked" : "Add a file link"}
                </button>
              </SideCard>
              <SideCard title="Manage">
                <div className="item-manage">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    title='A copy of this project, with "(copy)" after its title'
                    onClick={onDuplicate}
                  >
                    Duplicate project
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    title={project.archived ? undefined : "Also removes this project's social posts that haven't been published"}
                    onClick={() => onArchiveToggle(!project.archived)}
                  >
                    {project.archived ? "Unarchive" : "Archive project"}
                  </button>
                  {confirmingDelete ? (
                    <>
                      <span className="item-hint">Delete this project? It can't be undone.</span>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmingDelete(false)}>
                        Keep
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={onDelete}>
                        Yes, delete
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setConfirmingDelete(true)}>
                      Delete project
                    </button>
                  )}
                </div>
              </SideCard>
            </>
          }
        />
      )}
    </ItemPage>
  );

  function completeAction() {
    if (closed) return null;
    return (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => onStatusChange("completed")}>
        <Icon name="checkmark" size={14} /> Mark completed
      </button>
    );
  }
}
