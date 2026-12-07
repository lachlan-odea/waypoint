import { useMemo, useState } from "react";
import type { Designer, Hub } from "../types";
import { countryName, countryOptions, findHub, hubCity, hubIdFor, hubName, hubPlace } from "../countries";
import {
  DEFAULT_WORK_END_HOUR,
  DEFAULT_WORK_START_HOUR,
  hubClock,
  isValidTimeZone,
  localTimeZone,
  supportedTimeZones,
  timeZoneOffsetLabel,
} from "../timezones";

type Props = {
  currentDesigner: Designer;
  hubs: Hub[];
  onSaveHub: (hub: Hub) => Promise<void>;
  onUpdateDesignerHub: (designerId: string, hubId: string) => Promise<void>;
};

// Settings → Your account → Your location. Everyone sets where they are
// themselves: pick a location the team already has, or enter a city and
// country. A new place becomes a shared location that the next person
// there can pick; the same city entered twice lands on the one location.
// It gets no sidebar clock unless a super user gives it one. The country is stored as an ISO code,
// which is what public holidays will be looked up by.
export function MyLocationSection({ currentDesigner, hubs, onSaveHub, onUpdateDesignerHub }: Props) {
  const myHub = hubs.find((h) => h.id === currentDesigner.hubId);
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [timeZone, setTimeZone] = useState(() => localTimeZone());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const countries = useMemo(() => countryOptions(), []);
  const zones = useMemo(() => {
    const all = supportedTimeZones();
    const local = localTimeZone();
    return all.includes(local) ? all : [local, ...all];
  }, []);
  const sorted = useMemo(() => [...hubs].sort((a, b) => hubPlace(a).localeCompare(hubPlace(b))), [hubs]);

  const cityClean = city.trim().replace(/\s+/g, " ");
  const existing = cityClean && countryCode ? findHub(hubs, cityClean, countryCode) : undefined;
  const ready = Boolean(cityClean && countryCode);

  async function run(op: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await op();
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function pick(hub: Hub) {
    const clear = hub.id === currentDesigner.hubId;
    void run(() => onUpdateDesignerHub(currentDesigner.id, clear ? "" : hub.id));
  }

  function submit() {
    if (!ready || busy) return;
    void run(async () => {
      let hubId: string;
      if (existing) {
        hubId = existing.id;
        // A location from before countries were asked for: fill its in,
        // and name it the way new ones are.
        if (!existing.countryCode) {
          const existingCity = hubCity(existing);
          await onSaveHub({
            ...existing,
            name: hubName(existingCity, countryCode),
            city: existingCity,
            countryCode,
          });
        }
      } else {
        if (!isValidTimeZone(timeZone)) {
          throw new Error(`"${timeZone}" isn't a time zone this browser recognises.`);
        }
        let id = hubIdFor(cityClean, countryCode);
        if (hubs.some((h) => h.id === id)) id = `${id}-${Date.now().toString(36)}`;
        hubId = id;
        await onSaveHub({
          id,
          name: hubName(cityClean, countryCode),
          city: cityClean,
          countryCode,
          showInSidebar: false,
          timeZone,
          workStartHour: DEFAULT_WORK_START_HOUR,
          workEndHour: DEFAULT_WORK_END_HOUR,
        });
      }
      await onUpdateDesignerHub(currentDesigner.id, hubId);
      setCity("");
      setCountryCode("");
    });
  }

  return (
    <section className="modal-section my-location">
      <h3>Your location</h3>
      <p className="muted small">
        {myHub
          ? `You're in ${hubPlace(myHub)} (${myHub.timeZone}), where it's ${hubClock(myHub)}.`
          : "You haven't set a location yet, so teammates can't tell what time it is where you are."}
        {myHub && !myHub.countryCode && " It has no country yet: enter the city and country below to add it."}
      </p>

      {sorted.length > 0 && (
        <div className="my-location-picks" role="group" aria-label="Locations the team already has">
          {sorted.map((h) => {
            const active = h.id === currentDesigner.hubId;
            return (
              <button
                key={h.id}
                type="button"
                className={`assignee-chip ${active ? "active" : ""}`}
                aria-pressed={active}
                onClick={() => pick(h)}
                disabled={busy}
                title={
                  active
                    ? "Clear your location"
                    : `Set your location to ${hubCity(h)}${h.countryCode ? `, ${countryName(h.countryCode)}` : ""} (${h.timeZone})`
                }
              >
                {hubPlace(h)}
              </button>
            );
          })}
        </div>
      )}

      <p className="muted small my-location-or">
        {sorted.length > 0 ? "Somewhere else? Enter your city and country." : "Enter your city and country."}
      </p>
      <div className="my-location-form">
        <label className="field">
          <span>City</span>
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder="e.g. Pune"
            maxLength={60}
            autoComplete="address-level2"
            disabled={busy}
          />
        </label>
        <label className="field">
          <span>Country</span>
          <select
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            autoComplete="country"
            disabled={busy}
          >
            <option value="">Choose a country</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {!existing && (
          <label className="field">
            <span>Time zone</span>
            <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)} disabled={busy}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z} {timeZoneOffsetLabel(z)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {ready && !existing && (
        <p className="muted small">
          This adds {hubName(cityClean, countryCode)} as a location for the team.
        </p>
      )}
      {existing && (
        <p className="muted small">
          The team already has {hubName(hubCity(existing), countryCode)} ({existing.timeZone}); you'll be added to it.
        </p>
      )}
      {error && <p className="login-error">{error}</p>}
      <div className="section-actions">
        <button className="primary" onClick={submit} disabled={!ready || busy}>
          {busy ? "Saving…" : saved ? "Saved" : "Set my location"}
        </button>
      </div>
    </section>
  );
}
