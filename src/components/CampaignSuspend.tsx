import { useEffect, useState } from "react";
import type { Campaign } from "../types";
import { formatShort, shiftIso } from "../dates";
import { milestonesToDate, type ResumeDates } from "../suspension";
import { Icon } from "./Icon";

// Suspending and resuming a campaign or webinar, as its page shows it: the
// strip across the top of a suspended one, the button in its Manage card,
// and the dialog that asks for new dates on resume. See src/suspension.ts
// for what suspending does to the campaign.

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function daysApart(from: string, to: string): number {
  return Math.round((new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) / 86400000);
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

// The strip across the top of a suspended campaign's page.
export function SuspendedNotice({ campaign, onResume }: { campaign: Campaign; onResume: () => void }) {
  const s = campaign.suspended;
  if (!s) return null;
  const held = [
    s.milestones.length ? plural(s.milestones.length, "milestone") : "",
    s.posts.length ? plural(s.posts.length, "social post") : "",
  ].filter(Boolean);
  return (
    <div className="item-band-notice suspended" role="note">
      <Icon name="clock" size={16} />
      Suspended {formatShort(s.at.slice(0, 10))}
      <small>
        {held.length ? `${held.join(" and ")} held off the calendars until it is resumed` : "Nothing was open when it was suspended"}
      </small>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onResume}>
        Resume
      </button>
    </div>
  );
}

// The Manage card's button: Suspend, with a confirm step, or Resume.
export function SuspendButton({
  campaign,
  noun,
  onSuspend,
  onResume,
}: {
  campaign: Campaign;
  noun: "campaign" | "webinar";
  onSuspend: () => void;
  onResume: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  if (campaign.suspended) {
    return (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onResume}>
        Resume {noun}
      </button>
    );
  }
  if (!confirming) {
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        title="Take everything not yet done off the calendars, and keep it to pick up later on new dates"
        onClick={() => setConfirming(true)}
      >
        Suspend {noun}
      </button>
    );
  }
  return (
    <>
      <span className="item-hint">
        Suspend? Milestones not yet done and their unpublished social posts come off the calendars. They're kept, and come
        back on new dates when you resume.
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)}>
        Keep going
      </button>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => {
          setConfirming(false);
          onSuspend();
        }}
      >
        Yes, suspend
      </button>
    </>
  );
}

// Resume: every held milestone needs a new date, and a webinar a new
// go-live. The posts the milestones drafted go back on the Social calendar
// on their milestone's new date.
export function ResumeCampaignModal({
  campaign,
  onResume,
  onClose,
}: {
  campaign: Campaign;
  onResume: (dates: ResumeDates) => void;
  onClose: () => void;
}) {
  const s = campaign.suspended!;
  const kit = campaign.webinar;
  const rows = milestonesToDate(campaign);
  const postIds = new Set(s.posts.map((p) => p.id));
  const needsRecord = kit?.delivery === "prerecorded";

  const [dates, setDates] = useState<Record<string, string>>({});
  const [goLive, setGoLive] = useState(kit?.goLive ?? "");
  const [recordDate, setRecordDate] = useState(kit?.recordDate ?? "");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // How far the plan has moved, read off the first date that's been given:
  // the go-live for a webinar, else the first milestone with a new date.
  const anchor =
    kit && s.goLive && ISO.test(goLive)
      ? { was: s.goLive, now: goLive }
      : rows.filter((m) => ISO.test(dates[m.id] ?? "") && ISO.test(m.date)).map((m) => ({ was: m.date, now: dates[m.id] }))[0];
  const blank = rows.filter((m) => !ISO.test(dates[m.id] ?? ""));
  const canFill = !!anchor && blank.some((m) => ISO.test(m.date));

  function fillRest() {
    if (!anchor) return;
    const shift = daysApart(anchor.was, anchor.now);
    setDates((d) => {
      const next = { ...d };
      blank.forEach((m) => {
        if (ISO.test(m.date)) next[m.id] = shiftIso(m.date, shift);
      });
      return next;
    });
  }

  const valid =
    blank.length === 0 && (!kit || ISO.test(goLive)) && (!needsRecord || ISO.test(recordDate));

  function resume() {
    if (!valid) return;
    onResume({
      milestones: dates,
      goLive: kit ? goLive : undefined,
      recordDate: needsRecord ? recordDate : undefined,
    });
    onClose();
  }

  const noun = kit ? "webinar" : "campaign";

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal resume-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static" id="resume-title">
              Resume {campaign.name || `this ${noun}`}
            </h2>
            <div className="modal-sub">
              {rows.length || kit
                ? `Everything held comes back as it was, on the dates you give it here.${s.posts.length ? " Social posts go on the Social calendar on their milestone's new date." : ""}`
                : `Nothing was open when this ${noun} was suspended, so there are no dates to set.`}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="modal-body">
          {kit && (
            <div className="resume-kit">
              <label className="field">
                <span>New go-live{s.goLive ? ` (was ${formatShort(s.goLive)})` : ""}</span>
                <input type="date" value={goLive} onChange={(e) => setGoLive(e.target.value)} />
              </label>
              {needsRecord && (
                <label className="field">
                  <span>New recording date{s.recordDate ? ` (was ${formatShort(s.recordDate)})` : ""}</span>
                  <input type="date" value={recordDate} max={goLive || undefined} onChange={(e) => setRecordDate(e.target.value)} />
                </label>
              )}
              <p className="field-hint">The kit's sections are scheduled back from these, as they were before.</p>
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="resume-head">
                <span className="eyebrow">Milestones</span>
                <button type="button" className="link-btn" disabled={!canFill} onClick={fillRest} title="Move the milestones still blank by as many days as the first date you set has moved">
                  Fill the rest, keeping the spacing
                </button>
              </div>
              <ul className="resume-rows">
                {rows.map((m) => (
                  <li key={m.id}>
                    <label htmlFor={`resume-${m.id}`}>
                      <b>{m.label}</b>
                      <small>
                        was {formatShort(m.date)}
                        {m.socialPostId && postIds.has(m.socialPostId) ? " · social post held" : ""}
                        {m.description ? ` · ${m.description}` : ""}
                      </small>
                    </label>
                    <input
                      id={`resume-${m.id}`}
                      type="date"
                      value={dates[m.id] ?? ""}
                      onChange={(e) => setDates((d) => ({ ...d, [m.id]: e.target.value }))}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <footer className="modal-foot resume-foot">
          <span className="field-hint">{valid ? "" : "Every date needs filling in before it can resume."}</span>
          <div className="resume-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Stay suspended
            </button>
            <button type="button" className="btn btn-primary" onClick={resume} disabled={!valid}>
              Resume {noun}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
