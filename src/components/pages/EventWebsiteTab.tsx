import { useState } from "react";
import type { EventWebListing, EventWebPanel, EventWebSpeaker, MarketingEvent } from "../../types";
import {
  EVENTS_FEED_URL,
  cleanWebListing,
  emptyWebPanel,
  emptyWebSpeaker,
  isWebUrl,
  webListingHeldBack,
  webListingOf,
  webListingReqs,
} from "../../eventsFeed";
import { formatEventDates } from "../../events";
import { todayIso } from "../../dates";
import { Icon } from "../Icon";
import { EmptyNote, ItemGrid, KeyValues, ReadyWhen, SideCard } from "./ItemPage";

// An event's Website tab: what the public website shows for the event, and
// the switch that puts it in the events feed (src/eventsFeed.ts). The name,
// place and dates are the event's own, shown here as the feed sends them;
// everything else is written for the website and goes nowhere else.
//
// Worked on as a draft and saved in one go, so a half-written listing never
// reaches the feed. The parent keys this by event id.

type Props = {
  event: MarketingEvent;
  onSave: (event: MarketingEvent) => void;
};

export function EventWebsiteTab({ event, onSave }: Props) {
  const [draft, setDraft] = useState<EventWebListing>(() => webListingOf(event));
  const [copied, setCopied] = useState(false);

  const saved = event.website;
  const dirty = JSON.stringify(cleanWebListing(draft)) !== JSON.stringify(cleanWebListing(webListingOf(event)));
  const live = !!saved?.publish;
  const heldBack = live ? webListingHeldBack(event, todayIso()) : null;

  const set = <K extends keyof EventWebListing>(key: K, value: EventWebListing[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setPanel = (id: string, patch: Partial<EventWebPanel>) =>
    setDraft((d) => ({ ...d, panels: d.panels.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const setSpeaker = (id: string, patch: Partial<EventWebSpeaker>) =>
    setDraft((d) => ({ ...d, speakers: d.speakers.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  function save() {
    const website = { ...cleanWebListing(draft), updatedAt: new Date().toISOString() };
    setDraft(website);
    onSave({ ...event, website });
  }

  function copyFeed() {
    void navigator.clipboard?.writeText(EVENTS_FEED_URL).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  }

  return (
    <ItemGrid
      main={
        <>
          <SideCard title="Website listing">
            <label className="soc-check web-publish">
              <input type="checkbox" checked={draft.publish} onChange={(e) => set("publish", e.target.checked)} />
              <span>
                Show on website
                <span className="soc-check-hint">
                  Puts this listing in the events feed the website reads. Everything on this tab becomes public; nothing else about the event does.
                </span>
              </span>
            </label>

            <label className="field">
              <span>Agenda heading</span>
              <input
                value={draft.heading}
                onChange={(e) => set("heading", e.target.value)}
                placeholder="e.g. Meet the CargoWise team at Multimodal 2027"
              />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea
                rows={4}
                value={draft.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="What the event is and why to come and see us there."
              />
            </label>
            <div className="modal-grid">
              <label className="field">
                <span>Time</span>
                <input value={draft.time} onChange={(e) => set("time", e.target.value)} placeholder="e.g. 09:00–17:00 CET daily" />
                <span className="field-hint">As it should read on the page, with the time zone.</span>
              </label>
              <label className="field">
                <span>Booth</span>
                <input value={draft.booth} onChange={(e) => set("booth", e.target.value)} placeholder="e.g. Hall 4, Stand B12" />
              </label>
            </div>
            <label className="field">
              <span>Image (link)</span>
              <input
                type="url"
                value={draft.image}
                onChange={(e) => set("image", e.target.value)}
                placeholder="https://…"
              />
              {draft.image.trim() && !isWebUrl(draft.image) ? (
                <span className="field-hint warn">This is not a web address, so the feed will leave it out.</span>
              ) : (
                <span className="field-hint">
                  A link the website can open without signing in. A SharePoint link will not work there.
                </span>
              )}
            </label>
          </SideCard>

          <SideCard
            title="Panels"
            aside={
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => set("panels", [...draft.panels, emptyWebPanel()])}>
                <Icon name="add-plus" size={14} /> Add panel
              </button>
            }
          >
            {draft.panels.length === 0 && <EmptyNote>No panels listed. Add each panel discussion our people are on.</EmptyNote>}
            {draft.panels.map((p, i) => (
              <div className="web-row" key={p.id} role="group" aria-label={`Panel ${i + 1}`}>
                <div className="web-row-head">
                  <span className="mono">Panel {i + 1}</span>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => set("panels", draft.panels.filter((x) => x.id !== p.id))}
                  >
                    <Icon name="trash" size={14} /> Remove
                  </button>
                </div>
                <label className="field">
                  <span>Title</span>
                  <input value={p.title} onChange={(e) => setPanel(p.id, { title: e.target.value })} placeholder="The panel's title, as on the agenda" />
                </label>
                <div className="modal-grid">
                  <label className="field">
                    <span>Date</span>
                    <input
                      type="date"
                      value={p.date}
                      min={event.startDate || undefined}
                      max={event.endDate || event.startDate || undefined}
                      onChange={(e) => setPanel(p.id, { date: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>Time</span>
                    <input value={p.time} onChange={(e) => setPanel(p.id, { time: e.target.value })} placeholder="e.g. 14:00–14:45 CET" />
                  </label>
                </div>
                <label className="field">
                  <span>Panellists</span>
                  <input
                    value={p.panellists}
                    onChange={(e) => setPanel(p.id, { panellists: e.target.value })}
                    placeholder="Names and organisations, separated by commas"
                  />
                </label>
                <label className="field">
                  <span>Description</span>
                  <textarea rows={2} value={p.description} onChange={(e) => setPanel(p.id, { description: e.target.value })} />
                </label>
              </div>
            ))}
          </SideCard>

          <SideCard
            title="Speakers"
            aside={
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => set("speakers", [...draft.speakers, emptyWebSpeaker()])}>
                <Icon name="add-plus" size={14} /> Add speaker
              </button>
            }
          >
            {draft.speakers.length === 0 && <EmptyNote>No speakers listed. Add each of our people speaking at the event.</EmptyNote>}
            {draft.speakers.map((s, i) => (
              <div className="web-row" key={s.id} role="group" aria-label={`Speaker ${i + 1}`}>
                <div className="web-row-head">
                  <span className="mono">Speaker {i + 1}</span>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => set("speakers", draft.speakers.filter((x) => x.id !== s.id))}
                  >
                    <Icon name="trash" size={14} /> Remove
                  </button>
                </div>
                <div className="modal-grid">
                  <label className="field">
                    <span>Name</span>
                    <input value={s.name} onChange={(e) => setSpeaker(s.id, { name: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Title and organisation</span>
                    <input value={s.title} onChange={(e) => setSpeaker(s.id, { title: e.target.value })} />
                  </label>
                </div>
                <label className="field">
                  <span>Session</span>
                  <input
                    value={s.session}
                    onChange={(e) => setSpeaker(s.id, { session: e.target.value })}
                    placeholder="What they are speaking on, and when"
                  />
                </label>
                <label className="field">
                  <span>Bio</span>
                  <textarea rows={2} value={s.bio} onChange={(e) => setSpeaker(s.id, { bio: e.target.value })} />
                </label>
                <label className="field">
                  <span>Headshot (link)</span>
                  <input type="url" value={s.image} onChange={(e) => setSpeaker(s.id, { image: e.target.value })} placeholder="https://…" />
                  {s.image.trim() && !isWebUrl(s.image) && (
                    <span className="field-hint warn">This is not a web address, so the feed will leave it out.</span>
                  )}
                </label>
              </div>
            ))}
          </SideCard>

          <div className="web-save">
            <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty}>
              Save listing
            </button>
            {dirty && (
              <button type="button" className="btn btn-secondary" onClick={() => setDraft(webListingOf(event))}>
                Discard changes
              </button>
            )}
            <span className="item-hint" role="status">
              {dirty
                ? "Unsaved changes. The website only gets what is saved."
                : saved?.updatedAt
                  ? `Saved ${new Date(saved.updatedAt).toLocaleString()}`
                  : ""}
            </span>
          </div>
        </>
      }
      sideTop={
        <>
          <SideCard title="On the website">
            <p className={`web-state ${live && !heldBack ? "on" : ""}`}>
              {live ? (heldBack ? "Switched on, but not in the feed" : "In the events feed") : "Not in the events feed"}
            </p>
            {heldBack && <p className="item-hint">{heldBack}</p>}
            <KeyValues
              rows={[
                { label: "Name", value: event.name || "—" },
                { label: "Dates", value: formatEventDates(event) },
                { label: "Where", value: event.location?.trim() || <span className="item-hint">Not set</span> },
              ]}
            />
            <p className="item-hint">These three come from the event itself. Change them on the Details tab.</p>
            <ReadyWhen reqs={webListingReqs(event, draft)} />
          </SideCard>
          <SideCard title="Events feed">
            <p className="item-hint">
              One XML page of every event switched on for the website. The website reads it from this address; a saved change shows there within five minutes.
            </p>
            <code className="web-feed-url">{EVENTS_FEED_URL}</code>
            <div className="item-manage">
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyFeed}>
                <Icon name="link" size={14} /> {copied ? "Copied" : "Copy address"}
              </button>
              <a className="btn btn-ghost btn-sm" href={EVENTS_FEED_URL} target="_blank" rel="noopener noreferrer">
                <Icon name="external-link" size={14} /> Open the feed
              </a>
            </div>
          </SideCard>
        </>
      }
    />
  );
}
