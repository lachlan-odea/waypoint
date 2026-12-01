import type {
  Designer,
  MilestoneType,
  Project,
  Workflow,
  WorkflowAssignee,
  WorkflowCreateProject,
  WorkflowRun,
  WorkflowTask,
  Workspace,
} from "./types";

// The editor's half of workflows: making a blank one, checking and tidying
// one before it is saved, and saying in a sentence what one does. Running
// them is the Cloud Function's job (functions/src/workflowEngine.ts), whose
// rule logic in functions/src/workflows.ts this file's fillTemplate has to
// stay in step with.

// What a title, overview, client or task name can pull from the campaign
// and the milestone that set the workflow off.
export const WORKFLOW_TOKENS: { token: string; means: string }[] = [
  { token: "{campaign.name}", means: "the campaign's name" },
  { token: "{campaign.brand}", means: "its brand" },
  { token: "{campaign.category}", means: "its type" },
  { token: "{campaign.owner}", means: "its owner's name" },
  { token: "{milestone.type}", means: "the milestone's type" },
  { token: "{milestone.date}", means: "the milestone's date" },
  { token: "{milestone.description}", means: "the milestone's description" },
];

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function newWorkflowTask(): WorkflowTask {
  return { id: newId("wt"), label: "" };
}

export function newWorkflow(workspaceId: string): Workflow {
  return {
    id: newId("wf"),
    name: "",
    enabled: true,
    trigger: { kind: "milestoneAdded", milestoneTypeId: "", milestoneTypeLabel: "" },
    actions: [
      {
        kind: "createProject",
        workspaceId,
        title: "{campaign.name} – {milestone.type}",
        overview: "",
        client: "",
        brand: "",
        priority: "Normal",
        contentTypes: [],
        dueOffsetDays: 0,
        assignees: [{ kind: "campaignOwner" }],
        tasks: [],
        linkToCampaign: true,
      },
    ],
    createdAt: new Date().toISOString(),
  };
}

// The editor works on a workflow's first "create a project" action.
export function projectAction(w: Workflow): WorkflowCreateProject | undefined {
  return w.actions.find((a) => a.kind === "createProject");
}

// An example of what a templated field will say, for the preview under it.
export function fillTemplate(text: string, values: Record<string, string>): string {
  return text.replace(/\{\s*([a-z]+\.[a-z]+)\s*\}/gi, (whole, key: string) => {
    const v = values[key.toLowerCase()];
    return v === undefined ? whole : v;
  });
}

// Tokens someone typed that the engine won't recognise, so the editor can
// say so before the first project turns up with "{campain.name}" in it.
export function unknownTokens(text: string): string[] {
  const known = new Set(WORKFLOW_TOKENS.map((t) => t.token.toLowerCase()));
  return [...new Set(text.match(/\{\s*[a-z]+\.[a-z]+\s*\}/gi) ?? [])].filter(
    (t) => !known.has(t.replace(/\s/g, "").toLowerCase()),
  );
}

// "3 days before", "on the day", "1 day after".
export function offsetLabel(days: number): string {
  if (days === 0) return "on the day";
  const n = Math.abs(days);
  return `${n} day${n === 1 ? "" : "s"} ${days < 0 ? "before" : "after"}`;
}

export function assigneeLabel(a: WorkflowAssignee, designers: Designer[]): string {
  if (a.kind === "campaignOwner") return "The campaign's owner";
  if (a.kind === "triggeredBy") return "Whoever adds the milestone";
  return designers.find((d) => d.id === a.id)?.name ?? "Someone no longer on Waypoint";
}

// The type a workflow waits for, by its current name.
export function triggerTypeLabel(w: Workflow, types: MilestoneType[]): string {
  return types.find((t) => t.id === w.trigger.milestoneTypeId)?.label ?? w.trigger.milestoneTypeLabel;
}

// "When an EDM milestone is added to a CargoWise campaign, create a project
// on Design with 3 tasks."
export function describeWorkflow(w: Workflow, types: MilestoneType[], workspaces: Workspace[]): string {
  const type = triggerTypeLabel(w, types) || "…";
  const c = w.conditions;
  const narrowed = [
    c?.brands?.length ? c.brands.join(" or ") : "",
    c?.categories?.length ? c.categories.join(" or ") : "",
  ].filter(Boolean);
  const where = narrowed.length ? `a ${narrowed.join(", ")} campaign` : "a campaign";
  const owners = c?.ownerIds?.length ? ` owned by ${c.ownerIds.length === 1 ? "one person" : `one of ${c.ownerIds.length} people`}` : "";
  const a = projectAction(w);
  const team = workspaces.find((x) => x.id === a?.workspaceId)?.name ?? "a team's board";
  const tasks = a?.tasks.length ? ` with ${a.tasks.length} task${a.tasks.length === 1 ? "" : "s"}` : "";
  return `When ${/^[aeiou]/i.test(type) ? "an" : "a"} ${type} milestone is added to ${where}${owners}, create a project on ${team}${tasks}.`;
}

// Trims a workflow for saving and drops what Firestore wouldn't take
// (undefined) or the engine wouldn't use (blank tasks, empty conditions),
// or says what still needs filling in.
export function cleanWorkflow(
  w: Workflow,
  types: MilestoneType[],
  workspaces: Workspace[],
  designers: Designer[],
): { ok: true; workflow: Workflow } | { ok: false; error: string } {
  const name = w.name.trim();
  if (!name) return { ok: false, error: "Give the workflow a name." };
  const type = types.find((t) => t.id === w.trigger.milestoneTypeId);
  if (!type && !w.trigger.milestoneTypeLabel) return { ok: false, error: "Choose the milestone type that sets it off." };
  const a = projectAction(w);
  if (!a) return { ok: false, error: "The workflow has nothing to do." };
  if (!workspaces.some((x) => x.id === a.workspaceId)) return { ok: false, error: "Choose the team whose board the project goes on." };
  if (!a.title.trim()) return { ok: false, error: "Give the project a title." };
  const known = (x: WorkflowAssignee) => x.kind !== "designer" || designers.some((d) => d.id === x.id);
  const key = (x: WorkflowAssignee) => (x.kind === "designer" ? `d:${x.id}` : x.kind);
  const assignees = a.assignees.filter(known).filter((x, i, all) => all.findIndex((y) => key(y) === key(x)) === i);
  const tasks: WorkflowTask[] = a.tasks
    .filter((t) => t.label.trim())
    .map((t) => ({
      id: t.id,
      label: t.label.trim(),
      ...(t.assignee && known(t.assignee) ? { assignee: t.assignee } : {}),
      ...(typeof t.dueOffsetDays === "number" && Number.isFinite(t.dueOffsetDays) ? { dueOffsetDays: Math.round(t.dueOffsetDays) } : {}),
    }));
  const lists = {
    categories: (w.conditions?.categories ?? []).filter(Boolean),
    brands: (w.conditions?.brands ?? []).filter(Boolean),
    ownerIds: (w.conditions?.ownerIds ?? []).filter((id) => designers.some((d) => d.id === id)),
  };
  const conditions = Object.fromEntries(Object.entries(lists).filter(([, v]) => v.length > 0));
  const action: WorkflowCreateProject = {
    kind: "createProject",
    workspaceId: a.workspaceId,
    title: a.title.trim(),
    overview: a.overview.trim(),
    client: a.client.trim(),
    brand: a.brand,
    priority: a.priority,
    contentTypes: a.contentTypes,
    dueOffsetDays: Number.isFinite(a.dueOffsetDays) ? Math.round(a.dueOffsetDays) : 0,
    assignees,
    tasks,
    linkToCampaign: a.linkToCampaign,
  };
  const workflow: Workflow = {
    id: w.id,
    name,
    enabled: w.enabled,
    trigger: {
      kind: "milestoneAdded",
      milestoneTypeId: w.trigger.milestoneTypeId,
      milestoneTypeLabel: type?.label ?? w.trigger.milestoneTypeLabel,
    },
    ...(Object.keys(conditions).length > 0 ? { conditions } : {}),
    actions: w.actions.map((x) => (x === a ? action : x)),
    createdAt: w.createdAt,
  };
  return { ok: true, workflow };
}

// The projects a workflow created for this milestone that are still
// going: what removing the milestone asks about. Finished, cancelled and
// archived ones have nothing left to cancel.
export function workflowProjectsFor(milestoneId: string, projects: Project[]): Project[] {
  return projects.filter(
    (p) => p.workflow?.milestoneId === milestoneId && !p.archived && p.status !== "cancelled" && p.status !== "completed",
  );
}

export type WorkflowActivity = {
  // Times it has created projects, and how many.
  fired: number;
  projects: number;
  lastFiredAt?: string;
  // The most recent failure, if nothing has succeeded since.
  lastError?: WorkflowRun;
};

export function workflowActivity(runs: WorkflowRun[]): Map<string, WorkflowActivity> {
  const out = new Map<string, WorkflowActivity>();
  // Oldest first, so a later success clears an earlier error.
  [...runs]
    .sort((a, b) => a.at.localeCompare(b.at))
    .forEach((r) => {
      const a = out.get(r.workflowId) ?? { fired: 0, projects: 0 };
      if (r.status === "done") {
        a.fired += 1;
        a.projects += r.projectIds.length;
        a.lastFiredAt = r.at;
        delete a.lastError;
      } else {
        a.lastError = r;
      }
      out.set(r.workflowId, a);
    });
  return out;
}
