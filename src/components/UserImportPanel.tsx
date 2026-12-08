import { useMemo, useState } from "react";
import type { CreateUserResult } from "./SettingsPage";
import { planUserImport, type UserDirectory, type UserImportRow } from "../userImportExport";

type Props = {
  // The CSV as picked.
  text: string;
  directory: UserDirectory;
  onCreateDesigner: (name: string, email?: string, password?: string) => Promise<CreateUserResult>;
  onUpdateDesignerRoles: (
    designerId: string,
    roles: { isAdmin: boolean; isSuperUser: boolean },
  ) => Promise<void>;
  onUpdateDesignerReviewer: (designerId: string, isReviewer: boolean) => Promise<void>;
  onUpdateDesignerHub: (designerId: string, hubId: string) => Promise<void>;
  onUpdateWorkspaceMembers: (workspaceId: string, memberIds: string[]) => Promise<void>;
  onClose: () => void;
};

type Outcome = {
  added: number;
  updated: number;
  // Welcome emails that didn't send, by address.
  notEmailed: string[];
  // Rows that failed, with the reason.
  failures: string[];
};

const ACTION_LABEL: Record<UserImportRow["action"], string> = {
  account: "New account",
  profile: "New profile",
  update: "Update",
  unchanged: "No change",
  skip: "Skipped",
};

function people(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Manage users → Import: what a picked CSV would do, row by row, and the
// button that does it. Nothing is saved until Import is pressed.
export function UserImportPanel({
  text,
  directory,
  onCreateDesigner,
  onUpdateDesignerRoles,
  onUpdateDesignerReviewer,
  onUpdateDesignerHub,
  onUpdateWorkspaceMembers,
  onClose,
}: Props) {
  // Worked out once, against the users as they were when the file was
  // picked: the list changes underneath as the import saves.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planUserImport(text, directory), [text]);
  const [progress, setProgress] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const todo = plan.rows.filter((r) => r.action === "account" || r.action === "profile" || r.action === "update");
  const adding = todo.filter((r) => r.action !== "update").length;
  const accounts = todo.filter((r) => r.action === "account").length;
  const updating = todo.length - adding;
  const skipped = plan.rows.filter((r) => r.action === "skip").length;
  const unchanged = plan.rows.filter((r) => r.action === "unchanged").length;
  // Rows worth showing: everything except the people the file leaves alone.
  const shown = plan.rows.filter((r) => r.action !== "unchanged" || r.warnings.length > 0);

  async function apply() {
    const result: Outcome = { added: 0, updated: 0, notEmailed: [], failures: [] };
    // Team lists are saved whole, so the changes are gathered here and each
    // team is written once at the end.
    const members = new Map(directory.workspaces.map((w) => [w.id, new Set(w.memberIds ?? [])]));
    const touched = new Set<string>();

    for (const [i, row] of todo.entries()) {
      setProgress(`Saving ${i + 1} of ${todo.length}: ${row.name}`);
      try {
        let id = row.existingId;
        if (!id) {
          const made = await onCreateDesigner(row.name, row.email || undefined, row.password);
          id = made.id;
          result.added++;
          if (made.account && !made.emailed) result.notEmailed.push(row.email);
        } else {
          result.updated++;
        }
        if (row.roles) await onUpdateDesignerRoles(id, row.roles);
        if (row.reviewer !== undefined) await onUpdateDesignerReviewer(id, row.reviewer);
        if (row.hubId !== undefined) await onUpdateDesignerHub(id, row.hubId);
        for (const t of row.addTeamIds) {
          members.get(t)?.add(id);
          touched.add(t);
        }
        for (const t of row.removeTeamIds) {
          members.get(t)?.delete(id);
          touched.add(t);
        }
      } catch (err) {
        result.failures.push(`${row.name} (line ${row.line}): ${message(err)}`);
      }
    }

    for (const t of touched) {
      const team = directory.workspaces.find((w) => w.id === t);
      setProgress(`Saving the ${team?.name ?? t} team`);
      try {
        await onUpdateWorkspaceMembers(t, [...(members.get(t) ?? [])]);
      } catch (err) {
        result.failures.push(`The ${team?.name ?? t} team: ${message(err)}`);
      }
    }

    setProgress(null);
    setOutcome(result);
  }

  if (plan.error) {
    return (
      <div className="user-import" role="alert">
        <p className="login-error">{plan.error}</p>
        <div className="section-actions">
          <button className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    );
  }

  if (outcome) {
    return (
      <div className="user-import" role="status">
        <p className="small">
          <strong>Import finished.</strong> {people(outcome.added)} added, {people(outcome.updated)} updated
          {outcome.failures.length > 0 ? `, ${outcome.failures.length} not saved` : ""}.
        </p>
        {outcome.notEmailed.length > 0 && (
          <p className="field-hint warn">
            The welcome email didn't send to {outcome.notEmailed.join(", ")}. Pass on the starting password
            from the file by hand.
          </p>
        )}
        {outcome.failures.length > 0 && (
          <ul className="user-import-rows">
            {outcome.failures.map((f) => (
              <li key={f} className="field-hint warn">
                {f}
              </li>
            ))}
          </ul>
        )}
        <div className="section-actions">
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="user-import">
      <p className="small">
        <strong>This file would</strong> add {people(adding)}
        {accounts > 0 ? ` (${accounts} with an account, emailed their starting password)` : ""} and update{" "}
        {people(updating)}.
        {unchanged > 0 ? ` ${people(unchanged)} already match.` : ""}
        {skipped > 0 ? ` ${skipped} ${skipped === 1 ? "row is" : "rows are"} skipped.` : ""} Nobody is ever
        removed by an import.
      </p>
      {shown.length > 0 && (
        <ul className="user-import-rows">
          {shown.map((r) => (
            <li key={r.line}>
              <span className={`manage-user-tag user-import-${r.action}`}>{ACTION_LABEL[r.action]}</span>
              <span className="user-import-who">
                <strong>{r.name || `Line ${r.line}`}</strong>
                {r.email && <span className="muted"> {r.email}</span>}
              </span>
              <span className="user-import-what">
                {r.action === "skip" ? r.reason : r.changes.join(" · ")}
                {r.warnings.map((w) => (
                  <span key={w} className="field-hint warn">
                    {w}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {progress && (
        <p className="muted small" role="status">
          {progress}
        </p>
      )}
      <div className="section-actions">
        <button className="btn btn-secondary" onClick={onClose} disabled={progress !== null}>
          Cancel
        </button>
        <button className="primary" onClick={() => void apply()} disabled={progress !== null || todo.length === 0}>
          {progress !== null
            ? "Importing…"
            : todo.length === 0
              ? "Nothing to import"
              : `Import ${people(todo.length)}`}
        </button>
      </div>
    </div>
  );
}
