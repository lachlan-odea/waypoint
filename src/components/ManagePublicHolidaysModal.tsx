import { useEffect, useMemo, useState } from "react";
import type { Designer, Hub, PublicHoliday } from "../types";
import { countryName, countryOptions } from "../countries";
import { formatLong, todayIso } from "../dates";
import { holidayPeople, holidayWhere } from "../publicHolidays";
import { Icon } from "./Icon";
import { HolidayImportPanel } from "./HolidayImportPanel";

export type PublicHolidayDraft = {
  date: string;
  name: string;
  countryCode: string;
  // Empty means every location in the country.
  hubIds: string[];
};

type Props = {
  holidays: PublicHoliday[];
  hubs: Hub[];
  designers: Designer[];
  onAdd: (draft: PublicHolidayDraft) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Settings → Public holidays, for super users: the days off that apply
// where people are. A holiday is a date, a name and a country, optionally
// narrowed to some of that country's locations (a state holiday). People
// in a location it covers show as away that day, on the Executive
// calendar and the team boards.
export function ManagePublicHolidaysModal({ holidays, hubs, designers, onAdd, onDelete, onClose }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const today = todayIso();
  const [year, setYear] = useState(today.slice(0, 4));
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [hubIds, setHubIds] = useState<string[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Countries the team has a location in come first: they're the ones a
  // holiday can give anyone the day off in.
  const usedCodes = useMemo(
    () => [...new Set(hubs.map((h) => h.countryCode).filter((c): c is string => Boolean(c)))],
    [hubs],
  );
  const usedCountries = useMemo(
    () => usedCodes.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)),
    [usedCodes],
  );
  const otherCountries = useMemo(() => countryOptions().filter((c) => !usedCodes.includes(c.code)), [usedCodes]);
  const countryHubs = hubs.filter((h) => h.countryCode === countryCode).sort((a, b) => a.name.localeCompare(b.name));
  const noCountryHubs = hubs.filter((h) => !h.countryCode);

  const years = useMemo(() => {
    const set = new Set(holidays.map((h) => h.date.slice(0, 4)).filter(Boolean));
    const now = Number(today.slice(0, 4));
    [now - 1, now, now + 1].forEach((y) => set.add(String(y)));
    return [...set].sort();
  }, [holidays, today]);

  const shown = useMemo(
    () =>
      holidays
        .filter((h) => h.date.startsWith(year))
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            countryName(a.countryCode).localeCompare(countryName(b.countryCode)) ||
            a.name.localeCompare(b.name),
        ),
    [holidays, year],
  );

  const cleanName = name.trim().replace(/\s+/g, " ");
  const valid = ISO.test(date) && Boolean(cleanName) && Boolean(countryCode);
  const narrowed = hubIds.filter((id) => countryHubs.some((h) => h.id === id));
  const duplicate =
    valid &&
    holidays.some(
      (h) =>
        h.date === date &&
        h.countryCode === countryCode &&
        h.name.trim().toLowerCase() === cleanName.toLowerCase() &&
        [...(h.hubIds ?? [])].sort().join() === [...narrowed].sort().join(),
    );

  async function run(key: string, op: () => Promise<void>) {
    setBusyKey(key);
    setError(null);
    try {
      await op();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  }

  function add() {
    if (!valid || duplicate || busyKey) return;
    void run("add", async () => {
      await onAdd({ date, name: cleanName, countryCode, hubIds: narrowed });
      // Show it in the list, and keep the date and name: the same holiday
      // is often added again for the next country.
      setYear(date.slice(0, 4));
      setCountryCode("");
      setHubIds([]);
    });
  }

  function remove(h: PublicHoliday) {
    const ok = window.confirm(
      `Remove ${h.name} (${formatLong(h.date)} ${h.date.slice(0, 4)}, ${holidayWhere(h, hubs)})?`,
    );
    if (!ok) return;
    void run(`delete:${h.id}`, () => onDelete(h.id));
  }

  return (
    <div className="modal-overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="holidays-title">
        <header className="modal-head">
          <h2 className="modal-title-static" id="holidays-title">
            Public holidays
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="modal-body">
          <p className="muted small" style={{ marginTop: 0 }}>
            A public holiday applies to a country, or to some of its locations for a state or regional
            holiday. Everyone whose location it covers shows as away that day on the Executive calendar
            and their team board, unless they already have leave over it.
          </p>
          {noCountryHubs.length > 0 && (
            <p className="field-hint warn">
              {noCountryHubs.map((h) => h.name).join(", ")} {noCountryHubs.length === 1 ? "has" : "have"} no
              country set, so no holiday can reach the people there. Set it in Locations &amp; time zones.
            </p>
          )}

          <div className="holiday-add">
            <label className="field">
              <span>Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={busyKey === "add"} />
            </label>
            <label className="field holiday-add-name">
              <span>Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && add()}
                placeholder="e.g. Australia Day"
                maxLength={80}
                disabled={busyKey === "add"}
              />
            </label>
            <label className="field">
              <span>Country</span>
              <select
                value={countryCode}
                onChange={(e) => {
                  setCountryCode(e.target.value);
                  setHubIds([]);
                }}
                disabled={busyKey === "add"}
              >
                <option value="">Choose a country</option>
                {usedCountries.length > 0 && (
                  <optgroup label="Where the team has a location">
                    {usedCountries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={usedCountries.length > 0 ? "Other countries" : "Countries"}>
                  {otherCountries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          </div>

          {countryCode && countryHubs.length > 1 && (
            <div className="holiday-add-where" role="group" aria-label="Which locations observe it">
              <span className="manage-user-chip-label">Observed in</span>
              <button
                type="button"
                className={`assignee-chip ${narrowed.length === 0 ? "active" : ""}`}
                aria-pressed={narrowed.length === 0}
                onClick={() => setHubIds([])}
              >
                All of {countryName(countryCode)}
              </button>
              {countryHubs.map((h) => {
                const on = narrowed.includes(h.id);
                return (
                  <button
                    key={h.id}
                    type="button"
                    className={`assignee-chip ${on ? "active" : ""}`}
                    aria-pressed={on}
                    onClick={() => setHubIds(on ? narrowed.filter((id) => id !== h.id) : [...narrowed, h.id])}
                    title={`Only ${h.name}${on ? "" : " (and any others picked)"}`}
                  >
                    {h.name}
                  </button>
                );
              })}
            </div>
          )}
          {countryCode && countryHubs.length === 0 && (
            <p className="muted small">
              The team has no location in {countryName(countryCode)} yet, so this won't give anyone the day
              off until someone sets their location there.
            </p>
          )}
          {duplicate && <p className="field-hint warn">That holiday is already in the list.</p>}

          <div className="section-actions holiday-add-actions">
            <button type="button" className="btn btn-secondary" aria-expanded={importOpen} onClick={() => setImportOpen((open) => !open)}>
              {importOpen ? "Close import" : "Import a country's year…"}
            </button>
            <button className="primary" onClick={add} disabled={!valid || duplicate || busyKey === "add"}>
              {busyKey === "add" ? "Adding…" : "Add holiday"}
            </button>
          </div>

          {importOpen && (
            <HolidayImportPanel
              holidays={holidays}
              hubs={hubs}
              usedCountries={usedCountries}
              otherCountries={otherCountries}
              onAdd={onAdd}
              onImported={setYear}
            />
          )}

          <div className="holiday-list-head">
            <h3>
              {shown.length} in {year}
            </h3>
            <div className="team-cal-who" role="group" aria-label="Year">
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  className="team-cal-person"
                  aria-pressed={y === year}
                  onClick={() => setYear(y)}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="muted small">No public holidays for {year} yet.</p>
          ) : (
            <ul className="holiday-list">
              {shown.map((h) => {
                const people = holidayPeople(h, designers, hubs);
                return (
                  <li key={h.id} className={`holiday-row ${h.date < today ? "past" : ""}`}>
                    <span className="holiday-row-date mono">{formatLong(h.date)}</span>
                    <span className="holiday-row-name">
                      <strong>{h.name}</strong>
                      <span className="muted small">
                        {holidayWhere(h, hubs)} ·{" "}
                        <span title={people.map((d) => d.name).join(", ") || undefined}>
                          {people.length} {people.length === 1 ? "person" : "people"}
                        </span>
                      </span>
                    </span>
                    <button
                      type="button"
                      className="manage-user-delete"
                      onClick={() => remove(h)}
                      disabled={busyKey === `delete:${h.id}`}
                      title={`Remove ${h.name}`}
                    >
                      {busyKey === `delete:${h.id}` ? "Removing…" : "Remove"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {error && <p className="login-error">{error}</p>}
        </div>
        <footer className="modal-foot">
          <button onClick={onClose}>Done</button>
        </footer>
      </div>
    </div>
  );
}
