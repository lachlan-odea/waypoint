import { useEffect, useMemo, useState } from "react";
import type {
  Designer,
  MilestoneType,
  Priority,
  Workflow,
  WorkflowAssignee,
  WorkflowConditions,
  WorkflowCreateProject,
  WorkflowRun,
  WorkflowTask,
  Workspace,
} from "../types";
import { BRANDS } from "../constants";
import { formatShort } from "../dates";
import { deleteWorkflow, setWorkflow, subscribeWorkflowRuns } from "../firestore";
import {
  WORKFLOW_TOKENS,
  assigneeLabel,
  cleanWorkflow,
  describeWorkflow,
  fillTemplate,
  newWorkflow,
  newWorkflowTask,
  offsetLabel,
  projectAction,
  triggerTypeLabel,
  unknownTokens,
  workflowActivity,
} from "../workflows";
import { Icon } from "./Icon";
import "../workflows.css";

type Props = {
  workflows: Workflow[];
  designers: Designer[];
  workspaces: Workspace[];
  milestoneTypes: MilestoneType[];
  // Campaign type names (the Social calendar's categories) and content
  // types, from Settings → Types & tags.
  categories: string[];
  contentTypes: string[];
  onClose: () => void;
};

const PRIORITIES: Priority[] = ["Urgent", "High", "Normal", "Low"];

// A WorkflowAssignee as a <select> value and back.
const encode = (a: WorkflowAssignee | undefined): string =>
  !a ? "" : a.kind === "designer" ? `d:${a.id}` : a.kind;
function decode(v: string): WorkflowAssignee | undefined {
  if (v === "campaignOwner" || v === "triggeredBy") return { kind: v };
  return v.startsWith("d:") ? { kind: "designer", id: v.slice(2) } : undefined;
}

function AssigneeOptions({ designers }: { designers: Designer[] }) {
  return (
    <>
      <optgroup label="Decided when it runs">
        <option value="campaignOwner">The campaign's owner</option>
        <option value="triggeredBy">Whoever adds the milestone</option>
      </optgroup>
      <optgroup label="People">
        {designers.map((d) => (
          <option key={d.id} value={`d:${d.id}`}>
            {d.name}
          </option>
        ))}
      </optgroup>
    </>
  );
}

// A date as days before or after the milestone. `optional` adds "no due
// date" (undefined).
function OffsetField({
  value,
  onChange,
  optional = false,
  label,
}: {
  value: number | undefined;
  onChange: (days: number | undefined) => void;
  optional?: boolean;
  label: string;
}) {
  // Which side of the milestone, kept apart from the number so that 0 days
  // doesn't forget it.
  const [side, setSide] = useState<"before" | "after">(value !== undefined && value > 0 ? "after" : "before");
  const days = Math.abs(value ?? 0);
  const mode = value === undefined ? "none" : side;
  return (
    <span className="wf-offset">
      {value !== undefined && (
        <input
          type="number"
          min={0}
          max={730}
          value={days}
          aria-label={`${label}: days`}
          onChange={(e) => {
            const n = Math.max(0, Math.round(Number(e.target.value) || 0));
            onChange(side === "before" ? -n : n);
          }}
        />
      )}
      <select
        value={mode}
        aria-label={`${label}: before or after the milestone`}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "none") return onChange(undefined);
          setSide(v as "before" | "after");
          onChange(v === "before" ? -days : days);
        }}
      >
        {optional && <option value="none">No due date</option>}
        <option value="before">days before the milestone</option>
        <option value="after">days after the milestone</option>
      </select>
    </span>
  );
}

// Pick any of a list; none picked means "any".
function AnyOf({
  options,
  selected,
  onChange,
  labelOf = (x) => x,
}: {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  labelOf?: (value: string) => string;
}) {
  return (
    <div className="wf-chips">
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <button
            key={o}
            type="button"
            className={`wf-chip ${on ? "on" : ""}`}
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((x) => x !== o) : [...selected, o])}
          >
            {labelOf(o)}
          </button>
        );
      })}
    </div>
  );
}

// Super-user editor for workflows: the list, and one workflow's When / Only
// if / Then form. Each workflow saves on its own (setWorkflow); the Cloud
// Function picks the change up on the next campaign save.
export function ManageWorkflowsModal({
  workflows,
  designers,
  workspaces,
  milestoneTypes,
  categories,
  contentTypes,
  onClose,
}: Props) {
  const [draft, setDraft] = useState<Workflow | null>(null);
  // The draft as it was opened, to tell whether anything changed.
  const [opened, setOpened] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<WorkflowRun[]>([]);

  useEffect(
    () =>
      subscribeWorkflowRuns(setRuns, (err) => {
        // Reading runs needs the stored Super user or Admin flag; the editor works
        // without the history.
        console.warn("Couldn't load workflow history", err);
      }),
    [],
  );

  const dirty = !!draft && JSON.stringify(draft) !== opened;

  function leaveDraft() {
    if (dirty && !window.confirm("Discard the changes to this workflow?")) return;
    setDraft(null);
    setError(null);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || busy) return;
      if (draft) leaveDraft();
      else onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const activity = useMemo(() => workflowActivity(runs), [runs]);
  const sortedDesigners = useMemo(() => [...designers].sort((a, b) => a.name.localeCompare(b.name)), [designers]);

  function open(w: Workflow) {
    const copy: Workflow = JSON.parse(JSON.stringify(w));
    setDraft(copy);
    setOpened(JSON.stringify(copy));
    setError(null);
  }

  async function run(job: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await job();
      return true;
    } catch (err) {
      console.error(err);
      const denied = !!err && typeof err === "object" && "code" in err && (err as { code: string }).code === "permission-denied";
      setError(
        denied
          ? "Changing workflows needs the Super user or Admin flag on your own profile. An admin turns it on in Manage users."
          : err instanceof Error
            ? err.message
            : String(err),
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!draft) return;
    const result = cleanWorkflow(draft, milestoneTypes, workspaces, designers);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (await run(() => setWorkflow(result.workflow))) setDraft(null);
  }

  function remove(w: Workflow) {
    const made = activity.get(w.id)?.projects ?? 0;
    const kept = made
      ? `\n\nThe ${made} project${made === 1 ? "" : "s"} it created stay${made === 1 ? "s" : ""} on the board, and still follow${made === 1 ? "s" : ""} the milestone's date.`
      : "";
    if (!window.confirm(`Delete the workflow “${w.name}”?${kept}`)) return;
    void run(() => deleteWorkflow(w.id));
  }

  // ── The form ───────────────────────────────────────────────────────────
  const action = draft ? projectAction(draft) : undefined;

  function patchAction(p: Partial<WorkflowCreateProject>) {
    setDraft((cur) => (cur ? { ...cur, actions: cur.actions.map((a) => (a.kind === "createProject" ? { ...a, ...p } : a)) } : cur));
  }
  function patchTask(id: string, p: Partial<WorkflowTask>) {
    if (action) patchAction({ tasks: action.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  }
  function moveTask(id: string, delta: -1 | 1) {
    if (!action) return;
    const i = action.tasks.findIndex((t) => t.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= action.tasks.length) return;
    const tasks = action.tasks.slice();
    [tasks[i], tasks[j]] = [tasks[j], tasks[i]];
    patchAction({ tasks });
  }
  function patchConditions(p: Partial<WorkflowConditions>) {
    setDraft((cur) => (cur ? { ...cur, conditions: { ...cur.conditions, ...p } } : cur));
  }

  const typeLabel = draft ? triggerTypeLabel(draft, milestoneTypes) : "";
  const example = {
    "campaign.name": "Spring launch",
    "campaign.brand": draft?.conditions?.brands?.[0] ?? BRANDS[0],
    "campaign.category": draft?.conditions?.categories?.[0] ?? categories[0] ?? "Product",
    "campaign.owner": "Alex Chen",
    "milestone.type": typeLabel || "EDM",
    "milestone.date": "2027-03-01",
    "milestone.description": "Launch email to the APAC list",
  };
  const badTokens = action
    ? unknownTokens([action.title, action.overview, action.client, ...action.tasks.map((t) => t.label)].join(" "))
    : [];
  // A workflow whose type has since been removed from the list keeps it.
  const typeMissing = !!draft?.trigger.milestoneTypeId && !milestoneTypes.some((t) => t.id === draft.trigger.milestoneTypeId);

  return (
    <div className="modal-overlay">
      <div className="modal wf-modal">
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static">
              {draft ? (workflows.some((w) => w.id === draft.id) ? "Edit workflow" : "New workflow") : "Workflows"}
            </h2>
            <div className="modal-sub">
              {draft
                ? "When a milestone is added to a campaign, create the project that delivers it"
                : "Rules that create a project, assign it and add its tasks when a campaign gets a milestone"}
            </div>
          </div>
          <button className="icon-btn" onClick={draft ? leaveDraft : onClose} aria-label="Close" disabled={busy}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {!draft ? (
          <div className="modal-body">
            <p className="muted small" style={{ marginTop: 0 }}>
              A workflow runs when someone adds a milestone of its type to a campaign and saves. It runs once
              for each milestone. Milestones already on campaigns, and the ones on a duplicated campaign, don't
              set it off. If the milestone's date moves, the project's dates move with it.
            </p>

            <div className="wf-list">
              {workflows.map((w) => {
                const a = activity.get(w.id);
                return (
                  <div key={w.id} className={`wf-item ${w.enabled ? "" : "off"}`}>
                    <label className="wf-switch" title={w.enabled ? "On: turn off to stop it running" : "Off: turn on to let it run"}>
                      <input
                        type="checkbox"
                        checked={w.enabled}
                        disabled={busy}
                        onChange={(e) => void run(() => setWorkflow({ ...w, enabled: e.target.checked }))}
                      />
                      <span>{w.enabled ? "On" : "Off"}</span>
                    </label>
                    <div className="wf-item-main">
                      <strong>{w.name}</strong>
                      <span className="muted small">{describeWorkflow(w, milestoneTypes, workspaces)}</span>
                      <span className="muted small">
                        {a?.fired
                          ? `Run ${a.fired} time${a.fired === 1 ? "" : "s"}, last on ${formatShort((a.lastFiredAt ?? "").slice(0, 10))}`
                          : "Hasn't run yet"}
                      </span>
                      {a?.lastError && (
                        <span className="wf-error small">
                          Couldn't run on {formatShort(a.lastError.at.slice(0, 10))}: {a.lastError.error}
                        </span>
                      )}
                    </div>
                    <span className="wf-item-actions">
                      <button className="btn-mini" onClick={() => open(w)} disabled={busy}>
                        Edit
                      </button>
                      <button className="link-btn" onClick={() => remove(w)} disabled={busy}>
                        Delete
                      </button>
                    </span>
                  </div>
                );
              })}
              {workflows.length === 0 && <p className="muted small">No workflows yet. Add the first one below.</p>}
            </div>
            <div className="section-actions" style={{ justifyContent: "flex-start" }}>
              <button className="btn-mini" onClick={() => open(newWorkflow(workspaces[0]?.id ?? ""))} disabled={busy}>
                + New workflow
              </button>
            </div>
            {error && <p className="login-error">{error}</p>}
          </div>
        ) : (
          action && (
            <div className="modal-body">
              <label className="field">
                <span>Workflow name</span>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. EDM build"
                  autoFocus
                />
              </label>

              <section className="wf-step">
                <h3>
                  <span className="wf-step-tag">When</span> a milestone of this type is added to a campaign
                </h3>
                <label className="field">
                  <span>Milestone type</span>
                  <select
                    value={draft.trigger.milestoneTypeId}
                    onChange={(e) => {
                      const t = milestoneTypes.find((x) => x.id === e.target.value);
                      setDraft({
                        ...draft,
                        trigger: { kind: "milestoneAdded", milestoneTypeId: e.target.value, milestoneTypeLabel: t?.label ?? "" },
                      });
                    }}
                  >
                    <option value="" disabled>
                      Choose a type…
                    </option>
                    {milestoneTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                    {typeMissing && (
                      <option value={draft.trigger.milestoneTypeId}>{draft.trigger.milestoneTypeLabel} (removed)</option>
                    )}
                  </select>
                  <span className="field-hint">
                    Also runs when an existing milestone is changed to this type. Types are managed in Types &amp; tags.
                  </span>
                </label>
              </section>

              <section className="wf-step">
                <h3>
                  <span className="wf-step-tag">Only if</span> the campaign matches <span className="muted">(optional)</span>
                </h3>
                <p className="muted small wf-step-sub">Pick none in a row to allow any.</p>
                <div className="wf-cond">
                  <span className="wf-cond-label">Brand</span>
                  <AnyOf options={[...BRANDS]} selected={draft.conditions?.brands ?? []} onChange={(brands) => patchConditions({ brands })} />
                </div>
                <div className="wf-cond">
                  <span className="wf-cond-label">Campaign type</span>
                  <AnyOf
                    options={[...new Set([...categories, ...(draft.conditions?.categories ?? [])])]}
                    selected={draft.conditions?.categories ?? []}
                    onChange={(c) => patchConditions({ categories: c })}
                  />
                </div>
                <div className="wf-cond">
                  <span className="wf-cond-label">Owner</span>
                  <AnyOf
                    options={sortedDesigners.map((d) => d.id)}
                    selected={draft.conditions?.ownerIds ?? []}
                    onChange={(ownerIds) => patchConditions({ ownerIds })}
                    labelOf={(id) => designers.find((d) => d.id === id)?.name ?? id}
                  />
                </div>
              </section>

              <section className="wf-step">
                <h3>
                  <span className="wf-step-tag">Then</span> create a project
                </h3>
                <div className="modal-grid">
                  <label className="field">
                    <span>Team</span>
                    <select value={action.workspaceId} onChange={(e) => patchAction({ workspaceId: e.target.value })}>
                      <option value="" disabled>
                        Choose a team…
                      </option>
                      {workspaces.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Priority</span>
                    <select value={action.priority} onChange={(e) => patchAction({ priority: e.target.value as Priority })}>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span>Project title</span>
                  <input value={action.title} onChange={(e) => patchAction({ title: e.target.value })} />
                  <span className="field-hint">Example: {fillTemplate(action.title, example) || "…"}</span>
                </label>
                <label className="field">
                  <span>Overview</span>
                  <textarea
                    rows={3}
                    value={action.overview}
                    onChange={(e) => patchAction({ overview: e.target.value })}
                    placeholder="What the project is for (optional)"
                  />
                </label>
                <p className="field-hint wf-tokens">
                  Titles, the overview, the client and task names can use:{" "}
                  {WORKFLOW_TOKENS.map((t, i) => (
                    <span key={t.token}>
                      {i > 0 && ", "}
                      <code title={t.means}>{t.token}</code>
                    </span>
                  ))}
                  .
                </p>
                {badTokens.length > 0 && (
                  <p className="field-hint warn">
                    {badTokens.join(", ")} {badTokens.length === 1 ? "isn't" : "aren't"} recognised and will appear as typed.
                  </p>
                )}
                <div className="modal-grid">
                  <label className="field">
                    <span>Client</span>
                    <input value={action.client} onChange={(e) => patchAction({ client: e.target.value })} placeholder="Optional" />
                  </label>
                  <label className="field">
                    <span>Brand</span>
                    <select value={action.brand} onChange={(e) => patchAction({ brand: e.target.value })}>
                      <option value="">The campaign's brand</option>
                      {BRANDS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {contentTypes.length > 0 && (
                  <div className="wf-cond">
                    <span className="wf-cond-label">Content types</span>
                    <AnyOf
                      options={[...new Set([...contentTypes, ...action.contentTypes])]}
                      selected={action.contentTypes}
                      onChange={(c) => patchAction({ contentTypes: c })}
                    />
                  </div>
                )}
                <div className="field">
                  <span>Project due</span>
                  <OffsetField label="Project due" value={action.dueOffsetDays} onChange={(d) => patchAction({ dueOffsetDays: d ?? 0 })} />
                  <span className="field-hint">The project is due {offsetLabel(action.dueOffsetDays)}.</span>
                </div>

                <div className="field">
                  <span>Assign the project to</span>
                  <div className="wf-chips">
                    {action.assignees.map((a) => (
                      <span key={encode(a)} className="wf-chip on wf-person">
                        {assigneeLabel(a, designers)}
                        <button
                          type="button"
                          aria-label={`Remove ${assigneeLabel(a, designers)}`}
                          onClick={() => patchAction({ assignees: action.assignees.filter((x) => encode(x) !== encode(a)) })}
                        >
                          <Icon name="close" size={12} />
                        </button>
                      </span>
                    ))}
                    <select
                      className="wf-add-person"
                      value=""
                      aria-label="Add an assignee"
                      onChange={(e) => {
                        const a = decode(e.target.value);
                        if (a && !action.assignees.some((x) => encode(x) === encode(a))) {
                          patchAction({ assignees: [...action.assignees, a] });
                        }
                      }}
                    >
                      <option value="">Add someone…</option>
                      <AssigneeOptions designers={sortedDesigners} />
                    </select>
                  </div>
                  {action.assignees.length === 0 && <span className="field-hint">Nobody: the project lands unassigned.</span>}
                </div>

                <label className="soc-check">
                  <input
                    type="checkbox"
                    checked={action.linkToCampaign}
                    onChange={(e) => patchAction({ linkToCampaign: e.target.checked })}
                  />
                  <span>
                    Add it to the campaign's projects
                    <span className="soc-check-hint">The project shows on the campaign, and the campaign on the project.</span>
                  </span>
                </label>
              </section>

              <section className="wf-step">
                <h3>
                  <span className="wf-step-tag">And</span> give it these tasks
                </h3>
                {action.tasks.length === 0 ? (
                  <p className="muted small">No tasks. The project is created without any.</p>
                ) : (
                  <div className="wf-tasks">
                    {action.tasks.map((t, i) => (
                      <div key={t.id} className="wf-task">
                        <input
                          value={t.label}
                          placeholder="Task, e.g. Design the email"
                          aria-label={`Task ${i + 1}`}
                          onChange={(e) => patchTask(t.id, { label: e.target.value })}
                        />
                        <select
                          value={encode(t.assignee)}
                          aria-label={`Who does task ${i + 1}`}
                          onChange={(e) => patchTask(t.id, { assignee: decode(e.target.value) })}
                        >
                          <option value="">Unassigned</option>
                          <AssigneeOptions designers={sortedDesigners} />
                        </select>
                        <OffsetField
                          label={`Task ${i + 1} due`}
                          optional
                          value={t.dueOffsetDays}
                          onChange={(d) => patchTask(t.id, { dueOffsetDays: d })}
                        />
                        <span className="wf-task-actions">
                          <button className="icon-btn" onClick={() => moveTask(t.id, -1)} disabled={i === 0} aria-label="Move up" title="Move up">
                            ↑
                          </button>
                          <button
                            className="icon-btn"
                            onClick={() => moveTask(t.id, 1)}
                            disabled={i === action.tasks.length - 1}
                            aria-label="Move down"
                            title="Move down"
                          >
                            ↓
                          </button>
                          <button className="link-btn" onClick={() => patchAction({ tasks: action.tasks.filter((x) => x.id !== t.id) })}>
                            Remove
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="section-actions" style={{ justifyContent: "flex-start" }}>
                  <button className="btn-mini" onClick={() => patchAction({ tasks: [...action.tasks, newWorkflowTask()] })}>
                    + Add task
                  </button>
                </div>
              </section>

              {error && <p className="login-error">{error}</p>}
            </div>
          )
        )}

        <footer className="modal-foot">
          {draft ? (
            <>
              <label className="wf-switch" style={{ marginRight: "auto" }}>
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  disabled={busy}
                  onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                />
                <span>{draft.enabled ? "On: runs once saved" : "Off: saved but won't run"}</span>
              </label>
              <button onClick={leaveDraft} disabled={busy}>
                {dirty ? "Cancel" : "Back"}
              </button>
              <button className="primary" onClick={save} disabled={busy || !dirty}>
                {busy ? "Saving…" : "Save workflow"}
              </button>
            </>
          ) : (
            <button onClick={onClose} disabled={busy}>
              Done
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
