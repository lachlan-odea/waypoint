import { useState } from "react";
import {
  saveWebsiteSites,
  siteId,
  useWebsiteAnalytics,
  websiteErrorMessage,
  websiteSyncNow,
  type WebsiteSiteConfig,
} from "../googleAnalytics";

// Settings → Google Analytics, for super users: which GA4 property each
// website's numbers come from, and reading them now rather than waiting
// for tonight. There's no sign-in: the functions read as their own service
// account, which needs the Viewer role on each property.
export function GoogleAnalyticsSettingsSection() {
  const { status, config, error } = useWebsiteAnalytics();
  // The list being edited, or null while it matches what's saved.
  const [draft, setDraft] = useState<WebsiteSiteConfig[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  const rows = draft ?? config;
  const anyProperty = config.some((c) => c.propertyId);
  const valid = rows.every((r) => r.name.trim() && (!r.propertyId || /^\d+$/.test(r.propertyId)));

  function change(index: number, patch: Partial<WebsiteSiteConfig>) {
    setDraft(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  async function run(key: string, op: () => Promise<string | void>) {
    setBusy(key);
    setNote(null);
    try {
      const text = await op();
      if (text) setNote({ text, bad: false });
    } catch (err) {
      setNote({ text: websiteErrorMessage(err), bad: true });
    } finally {
      setBusy(null);
    }
  }

  function save() {
    void run("save", async () => {
      // A site keeps its id once it has one, so renaming it doesn't orphan
      // the numbers already read.
      await saveWebsiteSites(rows.map((r) => ({ ...r, id: r.id || siteId(r.name) })));
      setDraft(null);
      return "Saved. The numbers are read overnight, or now with Read now.";
    });
  }

  return (
    <section className="modal-section li-settings">
      <h3>Google Analytics</h3>
      <p className="muted small">
        Brings each website's last 30 days (visitors, sessions, page views, top pages and where visits came from) onto the
        Comms and Executive dashboards every night.
      </p>

      {error ? (
        <p className="field-hint warn">
          The Google Analytics status couldn't be read ({error}). The Firestore rules for it probably haven't been deployed
          yet.
        </p>
      ) : (
        <>
          <p className="muted small">
            To set it up: switch on the Google Analytics Data API for the Firebase project in the Google Cloud console, then
            in Google Analytics give the functions' service account the Viewer role on each property, under Admin →
            Property access management.{" "}
            {status?.serviceAccount
              ? "The account to add:"
              : "Its address shows here after the first Read now, which will also say if it has been refused."}
            {status?.serviceAccount && <code className="li-redirect">{status.serviceAccount}</code>}
          </p>

          <h4 className="li-subhead">Websites and properties</h4>
          {rows.map((r, i) => (
            <div className="li-add ga-site" key={i}>
              <input
                value={r.name}
                onChange={(e) => change(i, { name: e.target.value })}
                placeholder="Website, e.g. CargoWise"
                aria-label="Website name"
              />
              <input
                value={r.propertyId}
                onChange={(e) => change(i, { propertyId: e.target.value.replace(/\D/g, "") })}
                placeholder="GA4 property ID"
                inputMode="numeric"
                aria-label={`${r.name || "Website"}: GA4 property ID`}
              />
              <input
                value={r.hostName ?? ""}
                onChange={(e) => change(i, { hostName: e.target.value.trim() })}
                placeholder="Hostname (optional)"
                aria-label={`${r.name || "Website"}: hostname to count, optional`}
              />
              <button
                type="button"
                className="link-btn"
                onClick={() => setDraft(rows.filter((_, j) => j !== i))}
                disabled={busy !== null}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="link-btn"
            onClick={() => setDraft([...rows, { id: "", name: "", propertyId: "" }])}
            disabled={busy !== null}
          >
            Add a website
          </button>
          <p className="field-hint">
            The property ID is the number under Admin → Property details in Google Analytics, not the G- measurement ID.
            Fill in a hostname (www.cargowise.com) only when one property covers more than one site.
          </p>

          {status?.lastSyncAt && (
            <p className="muted small">
              Last read{" "}
              {new Date(status.lastSyncAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              {status.lastSyncSites !== undefined ? `, ${status.lastSyncSites} website${status.lastSyncSites === 1 ? "" : "s"}` : ""}.
            </p>
          )}
          {status?.lastSyncError && <p className="field-hint warn">{status.lastSyncError}</p>}
        </>
      )}

      {note && (
        <p className={note.bad ? "soc-publish-error" : "soc-publish-note"} role={note.bad ? "alert" : "status"}>
          {note.text}
        </p>
      )}

      {!error && (
        <div className="section-actions">
          <button
            className="btn btn-secondary"
            disabled={busy !== null || draft !== null || !anyProperty}
            title={draft !== null ? "Save the changes first" : !anyProperty ? "Add a property ID and save first" : undefined}
            onClick={() =>
              void run("sync", async () => {
                const r = await websiteSyncNow();
                return [`Read ${r.sites} website${r.sites === 1 ? "" : "s"}.`, ...r.warnings].join(" ");
              })
            }
          >
            {busy === "sync" ? "Reading Google Analytics…" : "Read now"}
          </button>
          <button className="primary" disabled={busy !== null || draft === null || !valid} onClick={save}>
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </section>
  );
}
