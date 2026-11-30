import { useEffect, useMemo, useState } from "react";
import type { Project, Workspace } from "../types";
import {
  basecampErrorMessage,
  basecampImportProject,
  basecampSyncNow,
  formatSyncTime,
  syncSummaryText,
  useBasecampProjects,
  useBasecampStatus,
  type BasecampImportResult,
  type BasecampProject,
} from "../basecamp";
import { Icon } from "./Icon";
import "../basecamp.css";

type Props = {
  // Every Waypoint project this person can see, to name the one a Basecamp
  // project was created from.
  projects: Project[];
  // The boards a Basecamp project can be created on, and the one open now.
  workspaces: Workspace[];
  currentWorkspaceId: string;
  isSuperUser: boolean;
  onOpenProject: (projectId: string) => void;
  onOpenSettings: () => void;
};

type StatusFilter = "active" | "archived";

function day(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// The other team's Basecamp projects, read hourly. Each row opens in
// Basecamp; one that came from a Waypoint project also links back to it,
// and one that didn't can be created in Waypoint.
export function BasecampView({
  projects,
  workspaces,
  currentWorkspaceId,
  isSuperUser,
  onOpenProject,
  onOpenSettings,
}: Props) {
  const { status, error: statusError } = useBasecampStatus();
  const { projects: mirrored, error: projectsError } = useBasecampProjects();
  const [filter, setFilter] = useState<StatusFilter>("active");
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  // The Basecamp project being created in Waypoint, while its dialog is open.
  const [importing, setImporting] = useState<BasecampProject | null>(null);

  const all = useMemo(() => mirrored ?? [], [mirrored]);
  const counts = useMemo(
    () => ({
      active: all.filter((p) => p.status === "active").length,
      archived: all.filter((p) => p.status === "archived").length,
    }),
    [all],
  );
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all
      .filter((p) => p.status === filter)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  }, [all, filter, search]);
  const waypointTitles = useMemo(() => new Map(projects.map((p) => [p.id, p.title])), [projects]);

  async function syncNow() {
    setSyncing(true);
    setNote(null);
    try {
      setNote({ text: syncSummaryText(await basecampSyncNow()), bad: false });
    } catch (err) {
      setNote({ text: basecampErrorMessage(err), bad: true });
    } finally {
      setSyncing(false);
    }
  }

  const error = statusError ?? projectsError;
  const connected = status?.connected === true;

  return (
    <section className="workspace-section bc-section">
      <div className="section-head">
        <h2>Basecamp projects</h2>
        <span className="muted small">
          {connected
            ? `${status.accountName ?? "Basecamp"} · ${
                status.lastSyncAt ? `last read ${formatSyncTime(status.lastSyncAt)}` : "not read yet"
              } · refreshed every hour`
            : "Projects from the team's Basecamp account"}
        </span>
        {connected && isSuperUser && (
          <button className="btn-mini bc-sync" onClick={() => void syncNow()} disabled={syncing}>
            {syncing ? "Reading Basecamp…" : "Sync now"}
          </button>
        )}
      </div>

      {note && (
        <p className={note.bad ? "soc-publish-error" : "soc-publish-note"} role={note.bad ? "alert" : "status"}>
          {note.text}
        </p>
      )}
      {connected && status.lastSyncError && !note && <p className="field-hint warn">{status.lastSyncError}</p>}

      {error ? (
        <p className="field-hint warn">
          Basecamp's projects couldn't be read ({error}). The Firestore rules for the Basecamp collections
          probably haven't been deployed yet.
        </p>
      ) : status === null || mirrored === null ? (
        <p className="muted">Loading Basecamp…</p>
      ) : !connected && all.length === 0 ? (
        <div className="bc-empty">
          <p className="muted">
            Basecamp isn't connected yet. Once it is, every project in the team's Basecamp account shows
            here, and Waypoint projects with Sync to Basecamp switched on are created there.
          </p>
          {isSuperUser ? (
            <button className="primary" onClick={onOpenSettings}>
              Connect in Settings →
            </button>
          ) : (
            <p className="muted small">A super user connects it from Settings.</p>
          )}
        </div>
      ) : (
        <>
          {!connected && (
            <p className="field-hint warn">
              Basecamp is disconnected, so this list is as it was when last read.
            </p>
          )}
          <div className="bc-controls">
            <div className="filter-quick">
              <button className={filter === "active" ? "active" : ""} onClick={() => setFilter("active")}>
                Active ({counts.active})
              </button>
              <button className={filter === "archived" ? "active" : ""} onClick={() => setFilter("archived")}>
                Archived ({counts.archived})
              </button>
            </div>
            <input
              className="search"
              placeholder="Filter Basecamp projects…"
              aria-label="Filter Basecamp projects"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {rows.length === 0 ? (
            <p className="muted">
              {search.trim()
                ? `No ${filter} Basecamp project matches “${search.trim()}”.`
                : filter === "active"
                  ? "There are no active projects in Basecamp."
                  : "Nothing is archived in Basecamp."}
            </p>
          ) : (
            <div className="li-table-wrap">
              <table className="li-table bc-table">
                <thead>
                  <tr>
                    <th scope="col">Project</th>
                    <th scope="col">In Waypoint</th>
                    <th scope="col">Dates</th>
                    <th scope="col">Updated</th>
                    <th scope="col" aria-label="Open in Basecamp" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <BasecampRow
                      key={p.id}
                      project={p}
                      waypointTitle={p.waypointProjectId ? waypointTitles.get(p.waypointProjectId) : undefined}
                      onOpenProject={onOpenProject}
                      onCreate={connected && workspaces.length > 0 ? () => setImporting(p) : undefined}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {importing && (
        <CreateInWaypointModal
          project={importing}
          workspaces={workspaces}
          initialWorkspaceId={currentWorkspaceId}
          onOpenProject={onOpenProject}
          onClose={() => setImporting(null)}
        />
      )}
    </section>
  );
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

// Asks which board a Basecamp project should be created on, creates it
// there, then says what came across.
function CreateInWaypointModal({
  project,
  workspaces,
  initialWorkspaceId,
  onOpenProject,
  onClose,
}: {
  project: BasecampProject;
  workspaces: Workspace[];
  initialWorkspaceId: string;
  onOpenProject: (projectId: string) => void;
  onClose: () => void;
}) {
  const [workspaceId, setWorkspaceId] = useState(
    workspaces.some((w) => w.id === initialWorkspaceId) ? initialWorkspaceId : (workspaces[0]?.id ?? ""),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BasecampImportResult | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  const boardName = workspaces.find((w) => w.id === workspaceId)?.name ?? "chosen";

  async function create() {
    if (!workspaceId || busy) return;
    setBusy(true);
    setError("");
    try {
      setResult(await basecampImportProject(project.id, workspaceId));
    } catch (err) {
      setError(basecampErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={busy ? undefined : onClose}>
      <div
        className="modal bc-import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bc-import-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static" id="bc-import-title">
              Create in Waypoint
            </h2>
            <div className="modal-sub">{project.name}</div>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        {result ? (
          <>
            <div className="modal-body" role="status">
              {result.hidden ? (
                <p>
                  This Basecamp project is already in Waypoint as a confidential project, so nothing new was
                  created. Only its assignees and super users can open it.
                </p>
              ) : result.alreadyThere ? (
                <p>
                  This Basecamp project is already in Waypoint as “{result.title || "Untitled project"}”, so
                  nothing new was created.
                </p>
              ) : (
                <>
                  <p>
                    “{result.title}” is now on the {boardName} board.
                  </p>
                  <ul className="bc-import-list">
                    <li>
                      {result.people === 0
                        ? "Nobody is on the Basecamp project, so nobody is assigned."
                        : `${result.assigned} of the ${count(result.people, "person", "people")} on the Basecamp project ${
                            result.assigned === 1 ? "has a Waypoint account and was" : "have Waypoint accounts and were"
                          } assigned.`}
                    </li>
                    <li>
                      {result.tasks === 0
                        ? "No to-dos came across."
                        : `${count(result.tasks, "to-do")} came across as ${result.tasks === 1 ? "a task" : "tasks"}.`}
                    </li>
                    {result.notes.map((n) => (
                      <li key={n} className="bc-import-warn">
                        {n}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <footer className="modal-foot">
              <button onClick={onClose}>Done</button>
              {!result.hidden && (
                <button
                  className="primary"
                  onClick={() => {
                    onClose();
                    onOpenProject(result.projectId);
                  }}
                >
                  Open project
                </button>
              )}
            </footer>
          </>
        ) : (
          <>
            <div className="modal-body">
              <label className="field">
                <span>Board</span>
                <select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} disabled={busy} autoFocus>
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="muted small">
                Its name, description and end date come across. Everyone on the Basecamp project who has a
                Waypoint account is assigned, and its to-dos become tasks, with their due dates and who
                they're assigned to. To-dos are copied once: changes made to them in Basecamp afterwards
                don't follow.
              </p>
              {error && (
                <p className="field-hint warn" role="alert">
                  {error}
                </p>
              )}
            </div>
            <footer className="modal-foot">
              <button onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button className="primary" onClick={() => void create()} disabled={busy || !workspaceId}>
                {busy ? "Reading Basecamp…" : "Create project"}
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

function BasecampRow({
  project: p,
  waypointTitle,
  onOpenProject,
  onCreate,
}: {
  project: BasecampProject;
  waypointTitle: string | undefined;
  onOpenProject: (projectId: string) => void;
  // Missing when it can't be created in Waypoint right now.
  onCreate: (() => void) | undefined;
}) {
  const dates = [day(p.startDate), day(p.endDate)].filter(Boolean).join(" – ");
  return (
    <tr>
      <td>
        <span className="bc-name">{p.name}</span>
        {p.description && <span className="bc-desc">{p.description}</span>}
      </td>
      <td>
        {p.waypointProjectId && waypointTitle !== undefined ? (
          <button type="button" className="link-btn" onClick={() => onOpenProject(p.waypointProjectId as string)}>
            {waypointTitle || "Untitled project"}
          </button>
        ) : onCreate ? (
          // Never brought in, or the project it became has been deleted. (It
          // may instead be a confidential one this person can't see, which
          // the function checks for and creates nothing.)
          <button
            type="button"
            className="btn-mini bc-create"
            onClick={onCreate}
            title={p.waypointProjectId ? "The Waypoint project this was linked to is no longer there" : undefined}
          >
            {p.waypointProjectId ? "Create in Waypoint again" : "Create in Waypoint"}
          </button>
        ) : p.waypointProjectId ? (
          <span className="muted">Linked project</span>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className="bc-nowrap">{dates || <span className="muted">—</span>}</td>
      <td className="bc-nowrap">{day(p.updatedAt)}</td>
      <td className="bc-nowrap">
        <a className="bc-open" href={p.appUrl} target="_blank" rel="noopener noreferrer">
          Open in Basecamp
          <Icon name="external-link" size={13} />
        </a>
      </td>
    </tr>
  );
}
