import { useEffect, useState } from "react";
import type { Designer, SocialConfig, Workflow, Workspace } from "../types";
import { subscribeWorkflows } from "../firestore";
import { ManageWorkflowsModal } from "./ManageWorkflowsModal";

type Props = {
  designers: Designer[];
  workspaces: Workspace[];
  socialConfig: SocialConfig;
};

// The Workflows card in Settings → Workspace admin, and the editor it
// opens. Keeps its own subscription: nothing else in the app reads the
// workflows, which are run by a Cloud Function, not here.
export function WorkflowsSettingsSection({ designers, workspaces, socialConfig }: Props) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(
    () => subscribeWorkflows(setWorkflows, (err) => console.warn("Couldn't load workflows", err)),
    [],
  );

  const on = workflows.filter((w) => w.enabled).length;

  return (
    <section className="modal-section">
      <h3>Workflows</h3>
      <p className="muted small">
        Rules that do the set-up for you: when a campaign gets a milestone of a
        given type, create its project, assign it and add its tasks. Opens in
        a dedicated window.
      </p>
      <ul className="types-summary">
        <li>
          <strong>{workflows.length}</strong> {workflows.length === 1 ? "workflow" : "workflows"}
        </li>
        <li>
          <strong>{on}</strong> switched on
        </li>
      </ul>
      <div className="section-actions">
        <button className="primary" onClick={() => setOpen(true)}>
          Manage workflows →
        </button>
      </div>
      {open && (
        <ManageWorkflowsModal
          workflows={workflows}
          designers={designers}
          workspaces={workspaces}
          milestoneTypes={socialConfig.milestoneTypes ?? []}
          categories={socialConfig.categories.map((c) => c.label)}
          contentTypes={socialConfig.contentTypes ?? []}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}
