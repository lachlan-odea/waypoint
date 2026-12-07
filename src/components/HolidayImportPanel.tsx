import { useState } from "react";
import type { Hub, PublicHoliday } from "../types";
import { countryName } from "../countries";
import { formatLong, todayIso } from "../dates";
import { holidayLookupErrorMessage, lookupPublicHolidays, type LookupHoliday } from "../holidayLookup";
import type { PublicHolidayDraft } from "./ManagePublicHolidaysModal";

type Country = { code: string; name: string };

type Props = {
  holidays: PublicHoliday[];
  hubs: Hub[];
  // Countries the team has a location in, then the rest.
  usedCountries: Country[];
  otherCountries: Country[];
  onAdd: (draft: PublicHolidayDraft) => Promise<void>;
  // The year that was just imported into, so the list can show it.
  onImported: (year: string) => void;
};

type Found = { countryCode: string; year: number; holidays: LookupHoliday[] };

const keyOf = (h: LookupHoliday) => `${h.date}|${h.name.toLowerCase()}`;

// Settings → Public holidays → Import: look a country's year up on
// Calendarific and pick which holidays to add. Nationwide ones are ticked
// to start with. A state or regional one names its states, which Waypoint
// can't match to a location by itself, so the super user says which
// locations observe it; one with no location chosen isn't imported.
export function HolidayImportPanel({ holidays, hubs, usedCountries, otherCountries, onAdd, onImported }: Props) {
  const thisYear = Number(todayIso().slice(0, 4));
  const [countryCode, setCountryCode] = useState(usedCountries[0]?.code ?? "");
  const [year, setYear] = useState(thisYear);
  const [found, setFound] = useState<Found | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [regionHubs, setRegionHubs] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState<"lookup" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const foundHubs = found
    ? hubs.filter((h) => h.countryCode === found.countryCode).sort((a, b) => a.name.localeCompare(b.name))
    : [];

  // Already in Waypoint for this country, wherever it applies.
  function exists(h: LookupHoliday, cc: string): boolean {
    return holidays.some(
      (x) => x.date === h.date && x.countryCode === cc && x.name.trim().toLowerCase() === h.name.toLowerCase(),
    );
  }

  async function lookUp() {
    if (!countryCode || busy) return;
    setBusy("lookup");
    setError(null);
    setDone(null);
    try {
      const list = await lookupPublicHolidays(countryCode, year);
      setFound({ countryCode, year, holidays: list });
      setPicked(new Set(list.filter((h) => h.regions.length === 0 && !exists(h, countryCode)).map(keyOf)));
      setRegionHubs({});
    } catch (err) {
      console.error(err);
      setFound(null);
      setError(holidayLookupErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  // What would be written: nationwide ones that are ticked, and regional
  // ones with a location chosen.
  const drafts: PublicHolidayDraft[] = found
    ? found.holidays.flatMap((h) => {
        if (exists(h, found.countryCode)) return [];
        if (h.regions.length === 0) {
          return picked.has(keyOf(h)) ? [{ date: h.date, name: h.name, countryCode: found.countryCode, hubIds: [] }] : [];
        }
        const ids = (regionHubs[keyOf(h)] ?? []).filter((id) => foundHubs.some((hub) => hub.id === id));
        return ids.length > 0 ? [{ date: h.date, name: h.name, countryCode: found.countryCode, hubIds: ids }] : [];
      })
    : [];

  async function runImport() {
    if (!found || drafts.length === 0 || busy) return;
    setBusy("import");
    setError(null);
    setDone(null);
    let added = 0;
    try {
      for (const draft of drafts) {
        await onAdd(draft);
        added += 1;
      }
      setDone(`Added ${added} ${added === 1 ? "holiday" : "holidays"} for ${countryName(found.countryCode)} ${found.year}.`);
      setPicked(new Set());
      setRegionHubs({});
      onImported(String(found.year));
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : String(err);
      setError(added > 0 ? `Added ${added} of ${drafts.length}, then stopped: ${message}` : message);
    } finally {
      setBusy(null);
    }
  }

  function togglePick(key: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleHub(key: string, hubId: string) {
    setRegionHubs((prev) => {
      const now = prev[key] ?? [];
      return { ...prev, [key]: now.includes(hubId) ? now.filter((id) => id !== hubId) : [...now, hubId] };
    });
  }

  const nationwide = found ? found.holidays.filter((h) => h.regions.length === 0) : [];
  const regional = found ? found.holidays.filter((h) => h.regions.length > 0) : [];
  const pickable = found ? nationwide.filter((h) => !exists(h, found.countryCode)) : [];
  const allPicked = pickable.length > 0 && pickable.every((h) => picked.has(keyOf(h)));

  return (
    <div className="holiday-import">
      <div className="holiday-import-bar">
        <label className="field">
          <span>Country</span>
          <select value={countryCode} onChange={(e) => setCountryCode(e.target.value)} disabled={busy !== null}>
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
        <label className="field">
          <span>Year</span>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} disabled={busy !== null}>
            {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-secondary" onClick={() => void lookUp()} disabled={!countryCode || busy !== null}>
          {busy === "lookup" ? "Looking up…" : "Look up holidays"}
        </button>
      </div>

      {error && <p className="login-error">{error}</p>}
      {done && <p className="muted small">{done}</p>}

      {found && found.holidays.length === 0 && (
        <p className="muted small">
          Calendarific lists no public holidays for {countryName(found.countryCode)} in {found.year}. A year this far
          out may not be available on the account's plan.
        </p>
      )}

      {found && nationwide.length > 0 && (
        <>
          <div className="holiday-import-head">
            <h4>
              All of {countryName(found.countryCode)}, {found.year}
            </h4>
            {pickable.length > 0 && (
              <button
                type="button"
                className="link-btn"
                onClick={() => setPicked(allPicked ? new Set() : new Set(pickable.map(keyOf)))}
              >
                {allPicked ? "Untick all" : "Tick all"}
              </button>
            )}
          </div>
          <ul className="holiday-list">
            {nationwide.map((h) => {
              const key = keyOf(h);
              const have = exists(h, found.countryCode);
              return (
                <li key={key} className={`holiday-row holiday-import-row ${have ? "past" : ""}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={have || picked.has(key)}
                      disabled={have || busy !== null}
                      onChange={() => togglePick(key)}
                    />
                    <span className="holiday-row-date mono">{formatLong(h.date)}</span>
                    <span className="holiday-row-name">
                      <strong>{h.name}</strong>
                      <span className="muted small">{have ? "Already added" : h.kind}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {found && regional.length > 0 && (
        <>
          <div className="holiday-import-head">
            <h4>Some states or regions only</h4>
          </div>
          <p className="muted small" style={{ marginTop: 0 }}>
            {foundHubs.length > 0
              ? "Choose the locations that observe each one. Any left with no location aren't imported."
              : `The team has no location in ${countryName(found.countryCode)}, so these can't be imported yet.`}
          </p>
          <ul className="holiday-list">
            {regional.map((h) => {
              const key = keyOf(h);
              const have = exists(h, found.countryCode);
              const chosen = regionHubs[key] ?? [];
              return (
                <li key={key} className={`holiday-row holiday-import-row regional ${have ? "past" : ""}`}>
                  <span className="holiday-row-date mono">{formatLong(h.date)}</span>
                  <span className="holiday-row-name">
                    <strong>{h.name}</strong>
                    <span className="muted small">
                      {have ? "Already added · " : ""}
                      {h.regions.map((r) => r.name).join(", ")}
                    </span>
                  </span>
                  {!have && foundHubs.length > 0 && (
                    <span className="holiday-import-hubs" role="group" aria-label={`Locations observing ${h.name}`}>
                      {foundHubs.map((hub) => {
                        const on = chosen.includes(hub.id);
                        return (
                          <button
                            key={hub.id}
                            type="button"
                            className={`assignee-chip ${on ? "active" : ""}`}
                            aria-pressed={on}
                            disabled={busy !== null}
                            onClick={() => toggleHub(key, hub.id)}
                          >
                            {hub.name}
                          </button>
                        );
                      })}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {found && found.holidays.length > 0 && (
        <div className="section-actions holiday-import-actions">
          <button className="primary" onClick={() => void runImport()} disabled={drafts.length === 0 || busy !== null}>
            {busy === "import"
              ? "Importing…"
              : `Import ${drafts.length} ${drafts.length === 1 ? "holiday" : "holidays"}`}
          </button>
        </div>
      )}

      <p className="muted small holiday-import-credit">
        Holiday data from{" "}
        <a href="https://calendarific.com" target="_blank" rel="noreferrer">
          Calendarific
        </a>
        . Check the list against the dates your offices actually close.
      </p>
    </div>
  );
}
