// Workflows: rules a super user or admin writes in Settings ("when a milestone of
// type X is added to a campaign, create a project, assign it and give it
// these tasks"). This file is the pure half: which milestones a campaign
// save added, which workflows they match, the project a workflow builds and
// how one moves when its milestone's date does. workflowEngine.ts holds the
// trigger that reads and writes Firestore around these.
//
// Keep the shapes in step with Workflow and friends in src/types.ts.

export type WorkflowAssigneeDoc = {
  // "designer": the person in `id`. "campaignOwner": whoever owns the
  // campaign. "triggeredBy": whoever saved the campaign.
  kind?: string;
  id?: string;
};

export type WorkflowTaskDoc = {
  label?: string;
  assignee?: WorkflowAssigneeDoc;
  // Days from the milestone's date; negative is before it. Missing means
  // the task has no due date.
  dueOffsetDays?: number;
};

export type WorkflowActionDoc = {
  kind?: string;
  workspaceId?: string;
  title?: string;
  overview?: string;
  client?: string;
  brand?: string;
  priority?: string;
  contentTypes?: string[];
  dueOffsetDays?: number;
  assignees?: WorkflowAssigneeDoc[];
  tasks?: WorkflowTaskDoc[];
  linkToCampaign?: boolean;
};

export type WorkflowDoc = {
  id?: string;
  name?: string;
  enabled?: boolean;
  trigger?: { kind?: string; milestoneTypeId?: string; milestoneTypeLabel?: string };
  conditions?: { categories?: string[]; brands?: string[]; ownerIds?: string[] };
  actions?: WorkflowActionDoc[];
};

export type MilestoneTypeDoc = { id?: string; label?: string };

export type WfMilestone = {
  id?: string;
  date?: string;
  label?: string;
  description?: string;
};

export type WfCampaign = {
  name?: string;
  brand?: string;
  category?: string;
  owner?: string;
  ownerId?: string;
  milestones?: WfMilestone[];
  // Open milestones a suspended campaign is holding (CampaignSuspension).
  suspended?: { milestones?: WfMilestone[] };
  // Set on a duplicate by duplicateCampaign in src/campaigns.ts.
  copiedFrom?: string;
  updatedBy?: string;
};

// The record of one workflow firing for one milestone, at
// /workflowRuns/{runId(…)}. Its existence is what stops a second firing.
export type WorkflowRunDoc = {
  id: string;
  workflowId: string;
  workflowName: string;
  campaignId: string;
  milestoneId: string;
  // The milestone's date the projects' dates currently stand against.
  milestoneDate: string;
  projectIds: string[];
  status: "done" | "error";
  error?: string;
  triggeredBy?: string;
  at: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;

const same = (a: string | undefined, b: string | undefined): boolean =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

export function isIsoDate(s: unknown): s is string {
  return typeof s === "string" && ISO_DATE.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`));
}

export function addDays(iso: string, days: number): string {
  if (!isIsoDate(iso)) return iso;
  return new Date(Date.parse(`${iso}T00:00:00Z`) + Math.round(days) * DAY_MS).toISOString().slice(0, 10);
}

// Whole days from `from` to `to`; 0 if either isn't a date.
export function daysBetween(from: string, to: string): number {
  if (!isIsoDate(from) || !isIsoDate(to)) return 0;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// Every milestone the campaign has, including the ones a suspension is
// holding: suspending and resuming must not look like removing and adding.
export function allMilestones(c: WfCampaign | undefined): WfMilestone[] {
  return [...(c?.milestones ?? []), ...(c?.suspended?.milestones ?? [])].filter((m) => !!m.id);
}

// The milestones this save added: ones that weren't there before, and ones
// whose type was changed. A duplicated campaign arrives with milestones
// nobody added, so its first save adds none. Milestones that were already
// on a campaign when a workflow was written never count either, which is
// why this compares the two versions and doesn't ask the run ledger.
export function addedMilestones(before: WfCampaign | undefined, after: WfCampaign): WfMilestone[] {
  if (!before && after.copiedFrom) return [];
  const was = new Map(allMilestones(before).map((m) => [m.id, m]));
  return allMilestones(after).filter((m) => {
    const old = was.get(m.id);
    return !old || !same(old.label, m.label);
  });
}

// Did any milestone's date change in this save?
export function anyMilestoneMoved(before: WfCampaign | undefined, after: WfCampaign): boolean {
  if (!before) return false;
  const was = new Map(allMilestones(before).map((m) => [m.id, m.date]));
  return allMilestones(after).some((m) => was.has(m.id) && was.get(m.id) !== m.date);
}

// A campaign milestone stores its type's label, and a workflow its type's
// id, so a renamed type keeps its workflows. The label saved with the
// workflow covers a type that's no longer in the list.
export function triggerLabel(w: WorkflowDoc, types: MilestoneTypeDoc[]): string {
  const t = types.find((x) => x.id && x.id === w.trigger?.milestoneTypeId);
  return (t?.label ?? w.trigger?.milestoneTypeLabel ?? "").trim();
}

function allows(list: string[] | undefined, value: string | undefined): boolean {
  const wanted = (list ?? []).filter((x) => x.trim());
  return wanted.length === 0 || wanted.some((x) => same(x, value));
}

export function workflowMatches(
  w: WorkflowDoc,
  campaign: WfCampaign,
  milestone: WfMilestone,
  types: MilestoneTypeDoc[],
): boolean {
  if (!w.id || w.enabled !== true || w.trigger?.kind !== "milestoneAdded") return false;
  const label = triggerLabel(w, types);
  if (!label || !same(label, milestone.label)) return false;
  if (!isIsoDate(milestone.date)) return false;
  const c = w.conditions;
  return allows(c?.categories, campaign.category) && allows(c?.brands, campaign.brand) && allows(c?.ownerIds, campaign.ownerId);
}

// One run per workflow per milestone, so the id is the lock.
export function runId(workflowId: string, campaignId: string, milestoneId: string): string {
  return [workflowId, campaignId, milestoneId].map((s) => s.replace(/\//g, "_")).join("__");
}

// "{campaign.name} – {milestone.type}" → "Spring launch – EDM". An unknown
// token is left as typed, so a typo shows up in the project and not as a gap.
export function fillTemplate(text: string | undefined, campaign: WfCampaign, milestone: WfMilestone): string {
  const values: Record<string, string> = {
    "campaign.name": campaign.name ?? "",
    "campaign.brand": campaign.brand ?? "",
    "campaign.category": campaign.category ?? "",
    "campaign.owner": campaign.owner ?? "",
    "milestone.type": milestone.label ?? "",
    "milestone.date": milestone.date ?? "",
    "milestone.description": milestone.description ?? "",
  };
  return (text ?? "").replace(/\{\s*([a-z]+\.[a-z]+)\s*\}/gi, (whole, key: string) => {
    const v = values[key.toLowerCase()];
    return v === undefined ? whole : v;
  });
}

export type BuildContext = {
  workflow: WorkflowDoc;
  campaignId: string;
  campaign: WfCampaign;
  milestone: WfMilestone;
  // Who saved the campaign (Designer id), if known.
  triggeredBy?: string;
  // Designer ids that exist; anyone else is left off.
  isDesigner: (id: string) => boolean;
  projectId: string;
  now: string;
};

function resolveAssignee(a: WorkflowAssigneeDoc | undefined, ctx: BuildContext): string | undefined {
  const id =
    a?.kind === "designer" ? a.id : a?.kind === "campaignOwner" ? ctx.campaign.ownerId : a?.kind === "triggeredBy" ? ctx.triggeredBy : undefined;
  return id && ctx.isDesigner(id) ? id : undefined;
}

const PRIORITIES = ["Urgent", "High", "Normal", "Low"];

export type BuiltTask = { id: string; label: string; done: boolean; assigneeId?: string; dueDate?: string };

// The project a "create project" action makes, as it is stored in /projects
// (Project in src/types.ts).
export function buildProject(action: WorkflowActionDoc, ctx: BuildContext): Record<string, unknown> & { milestones: BuiltTask[]; assigneeIds: string[] } {
  const { campaign, milestone, workflow } = ctx;
  const date = milestone.date ?? "";
  const fill = (s: string | undefined) => fillTemplate(s, campaign, milestone).trim();
  const assigneeIds = [...new Set((action.assignees ?? []).map((a) => resolveAssignee(a, ctx)).filter((id): id is string => !!id))];
  const tasks: BuiltTask[] = (action.tasks ?? [])
    .map((t, i): BuiltTask | null => {
      const label = fill(t.label);
      if (!label) return null;
      const assigneeId = resolveAssignee(t.assignee, ctx);
      return {
        id: `m-${Date.parse(ctx.now)}-${i}`,
        label,
        done: false,
        ...(assigneeId ? { assigneeId } : {}),
        ...(typeof t.dueOffsetDays === "number" ? { dueDate: addDays(date, t.dueOffsetDays) } : {}),
      };
    })
    .filter((t): t is BuiltTask => t !== null);
  return {
    id: ctx.projectId,
    workspaceId: action.workspaceId ?? "",
    title: fill(action.title) || `${campaign.name ?? "Campaign"} – ${milestone.label ?? "milestone"}`,
    overview: fill(action.overview),
    client: fill(action.client),
    brand: (action.brand ?? "").trim() || campaign.brand || "",
    contentTypes: (action.contentTypes ?? []).filter((x) => x.trim()),
    briefUrl: "",
    dueDate: addDays(date, action.dueOffsetDays ?? 0),
    priority: PRIORITIES.includes(action.priority ?? "") ? action.priority : "Normal",
    assigneeIds,
    status: "active",
    milestones: tasks,
    comments: [],
    createdAt: ctx.now,
    source: "workflow",
    workflow: {
      workflowId: workflow.id ?? "",
      workflowName: workflow.name ?? "",
      campaignId: ctx.campaignId,
      milestoneId: milestone.id ?? "",
    },
    ...(ctx.triggeredBy ? { updatedBy: ctx.triggeredBy } : {}),
  };
}

export type ShiftableProject = {
  dueDate?: string;
  status?: string;
  archived?: boolean;
  milestones?: { done?: boolean; dueDate?: string }[];
};

// A project's dates moved along with its milestone: the due date and every
// open task's. Finished work stays where it was, and a project that's
// completed, cancelled or archived isn't touched (null).
export function shiftProject<P extends ShiftableProject>(
  p: P,
  days: number,
): { dueDate?: string; milestones: NonNullable<P["milestones"]> } | null {
  if (days === 0 || p.archived || p.status === "completed" || p.status === "cancelled") return null;
  const milestones = (p.milestones ?? []).map((t) =>
    !t.done && isIsoDate(t.dueDate) ? { ...t, dueDate: addDays(t.dueDate, days) } : t,
  ) as NonNullable<P["milestones"]>;
  return {
    ...(isIsoDate(p.dueDate) ? { dueDate: addDays(p.dueDate, days) } : {}),
    milestones,
  };
}

// One "task" notification per person a new project handed tasks to, worded
// like the ones the app writes when a task is assigned by hand.
export function taskNotifications(
  project: { id?: unknown; workspaceId?: unknown; milestones: BuiltTask[] },
  fromName: string,
  skip: string | undefined,
  now: string,
): Record<string, unknown>[] {
  const byPerson = new Map<string, BuiltTask[]>();
  for (const t of project.milestones) {
    if (!t.assigneeId || t.assigneeId === skip) continue;
    byPerson.set(t.assigneeId, [...(byPerson.get(t.assigneeId) ?? []), t]);
  }
  return [...byPerson].map(([recipientId, tasks]) => ({
    id: `n-${Date.parse(now)}-${String(project.id)}-${recipientId}`,
    workspaceId: project.workspaceId,
    recipientId,
    fromName,
    projectId: project.id,
    kind: "task",
    snippet: tasks.length > 1 ? `${tasks.length} tasks` : tasks[0].label,
    createdAt: now,
    read: false,
  }));
}
