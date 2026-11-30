import { useEffect, useState } from "react";
import type { Designer, TeamLeave } from "../types";
import { formatLong } from "../dates";
import { Icon } from "./Icon";

export type TeamLeaveDraft = {
  id?: string;
  name: string;
  designerId?: string;
  start: string;
  end: string;
  note: string;
};

type Props = {
  // null when adding.
  leave: TeamLeave | null;
  // The day to start a new entry on.
  initialDate: string;
  designers: Designer[];
  onSave: (draft: TeamLeaveDraft) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SOMEONE_ELSE = "__other__";

// Add or change a stretch of leave on the Executive calendar. An entry
// that came from the Teams leave plan is shown but not editable: it is
// changed in Teams and the next sync brings the change across.
export function TeamLeaveModal({ leave, initialDate, designers, onSave, onDelete, onClose }: Props) {
  const fromPlanner = leave?.source === "planner";
  const [who, setWho] = useState(
    leave ? (leave.designerId && designers.some((d) => d.id === leave.designerId) ? leave.designerId : SOMEONE_ELSE) : "",
  );
  const [otherName, setOtherName] = useState(leave && !leave.designerId ? leave.name : "");
  const [start, setStart] = useState(leave?.start ?? initialDate);
  const [end, setEnd] = useState(leave?.end ?? initialDate);
  const [note, setNote] = useState(leave?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [armRemove, setArmRemove] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!armRemove) return;
    const t = setTimeout(() => setArmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [armRemove]);

  const designer = designers.find((d) => d.id === who);
  const name = who === SOMEONE_ELSE ? otherName.trim() : (designer?.name ?? "");
  const valid = Boolean(name) && ISO.test(start) && ISO.test(end) && end >= start;

  async function save() {
    if (!valid || fromPlanner) return;
    setBusy(true);
    setError("");
    try {
      await onSave({ id: leave?.id, name, designerId: designer?.id, start, end, note: note.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!leave) return;
    if (!armRemove) {
      setArmRemove(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onDelete(leave.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal ler-blackout-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="team-leave-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static" id="team-leave-title">
              {fromPlanner ? `${leave.name} is away` : leave ? "Edit leave" : "Add leave"}
            </h2>
            <div className="modal-sub">
              {fromPlanner
                ? "From the team's leave plan in Teams. Change it there and it updates here."
                : "Shows on the Executive calendar beside campaign dates and events."}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        {fromPlanner ? (
          <div className="modal-body">
            <p>
              {leave.start === leave.end
                ? formatLong(leave.start)
                : `${formatLong(leave.start)} to ${formatLong(leave.end)}`}
            </p>
            {leave.note && <p className="muted small">{leave.note}</p>}
          </div>
        ) : (
          <div className="modal-body">
            <label className="field">
              <span>Who</span>
              <select value={who} onChange={(e) => setWho(e.target.value)} autoFocus={!leave}>
                <option value="" disabled>
                  Choose a person
                </option>
                {[...designers]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                <option value={SOMEONE_ELSE}>Someone not on Waypoint…</option>
              </select>
            </label>
            {who === SOMEONE_ELSE && (
              <label className="field">
                <span>Their name</span>
                <input value={otherName} onChange={(e) => setOtherName(e.target.value)} maxLength={60} />
              </label>
            )}
            <div className="ler-form-grid">
              <label className="field">
                <span>First day away</span>
                <input
                  type="date"
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    if (end < e.target.value) setEnd(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                <span>Last day away</span>
                <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
                {ISO.test(start) && ISO.test(end) && end < start && (
                  <span className="field-hint warn">The last day is before the first.</span>
                )}
              </label>
            </div>
            <label className="field">
              <span>Note (optional)</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Covering: Sam"
                maxLength={80}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && valid && !busy) save();
                }}
              />
            </label>
            {error && <p className="field-hint warn">{error}</p>}
          </div>
        )}

        <footer className="modal-foot ler-modal-foot">
          <div>
            {leave && !fromPlanner && (
              <button
                type="button"
                className={`btn btn-sm ${armRemove ? "btn-danger" : "btn-ghost"}`}
                disabled={busy}
                onClick={remove}
              >
                <Icon name="trash" size={13} /> {armRemove ? "Click again to remove" : "Remove"}
              </button>
            )}
          </div>
          <div className="ler-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
              {fromPlanner ? "Close" : "Cancel"}
            </button>
            {!fromPlanner && (
              <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !valid}>
                {busy ? "Saving…" : leave ? "Save changes" : "Add leave"}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
