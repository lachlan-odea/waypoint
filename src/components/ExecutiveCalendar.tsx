import { useEffect, useMemo, useState } from "react";
import type { Campaign, Designer, Hub, MarketingEvent, PublicHoliday, TeamLeave } from "../types";
import { groupHolidays, groupPeople, groupWhere, type HolidayGroup } from "../publicHolidays";
import { leaveOf } from "../teamLeave";
import { formatLong, formatShort, shiftIso, todayIso } from "../dates";
import { formatEventDates } from "../events";
import { kitOf, kitName } from "../webinarKit";
import { Avatar } from "./Avatar";
import { CalendarRows } from "./calendarRows";
import { Icon } from "./Icon";
import { TeamLeaveModal, type TeamLeaveDraft } from "./TeamLeaveModal";

type Props = {
  campaigns: Campaign[];
  events: MarketingEvent[];
  leave: TeamLeave[];
  // Set when the leave couldn't be read (the rule isn't deployed yet).
  leaveError: string;
  // Public holidays, and the locations that decide who observes each.
  holidays: PublicHoliday[];
  hubs: Hub[];
  designers: Designer[];
  onOpenCampaign: (id: string) => void;
  onOpenEvent: (id: string) => void;
  onSaveLeave: (draft: TeamLeaveDraft) => Promise<void>;
  onDeleteLeave: (id: string) => Promise<void>;
};

type Layer = "events" | "campaigns" | "leave" | "holidays";
const LAYERS: { key: Layer; label: string }[] = [
  { key: "events", label: "Events" },
  { key: "campaigns", label: "Campaign dates" },
  { key: "leave", label: "Leave" },
  { key: "holidays", label: "Public holidays" },
];
const LAYERS_KEY = "waypoint.execCalendar.layers";
const ALL_ON: Record<Layer, boolean> = { events: true, campaigns: true, leave: true, holidays: true };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

// The month as whole weeks, Monday first; null pads the edges.
function monthCells(ym: string): (string | null)[] {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const leading = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = [];
  for (let i = 0; i < leading; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(`${ym}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

function readLayers(): Record<Layer, boolean> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LAYERS_KEY) ?? "null") as Partial<Record<Layer, boolean>> | null;
    return saved ? { ...ALL_ON, ...saved } : ALL_ON;
  } catch {
    return ALL_ON;
  }
}

// One campaign date worth an executive's eye: a launch, an end or a
// webinar's go-live. Milestones are left to the Campaigns calendar.
type CampaignMark = {
  key: string;
  campaignId: string;
  date: string;
  kind: "launch" | "end" | "live";
  label: string;
  title: string;
  // The campaign is suspended: the date stays on the calendar, marked as
  // off for now, so nobody plans around it.
  suspended?: boolean;
};

function campaignMarks(campaigns: Campaign[]): CampaignMark[] {
  const out: CampaignMark[] = [];
  for (const c of campaigns) {
    const kit = kitOf(c);
    if (kit && (kit.archived || kit.stage === "cancelled")) continue;
    const name = (kit ? kitName(c) : c.name) || "Untitled campaign";
    if (c.suspended) {
      // A suspended webinar has no go-live, so it sits on the one it had;
      // a campaign keeps its launch and end. All are marked Suspended.
      const was = kit ? c.suspended.goLive || kit.goLive : "";
      const dates: [CampaignMark["kind"], string, string][] = kit
        ? was
          ? [["live", was, "was to go live"]]
          : []
        : [
            ...(c.startDate ? [["launch", c.startDate, "launch"] as [CampaignMark["kind"], string, string]] : []),
            ...(!c.evergreen && c.endDate && c.endDate !== c.startDate ? [["end", c.endDate, "end"] as [CampaignMark["kind"], string, string]] : []),
          ];
      for (const [kind, date, what] of dates) {
        out.push({ key: `${c.id}:${kind}`, campaignId: c.id, date, kind, label: name, title: `Suspended (${what}): ${name}`, suspended: true });
      }
      continue;
    }
    if (kit?.goLive) {
      // A webinar is its go-live; its campaign dates only frame the kit.
      out.push({ key: `${c.id}:live`, campaignId: c.id, date: kit.goLive, kind: "live", label: name, title: `Webinar goes live: ${name}` });
    } else {
      if (c.startDate) {
        out.push({ key: `${c.id}:launch`, campaignId: c.id, date: c.startDate, kind: "launch", label: name, title: `Campaign launches: ${name}` });
      }
      if (!c.evergreen && c.endDate && c.endDate !== c.startDate) {
        out.push({ key: `${c.id}:end`, campaignId: c.id, date: c.endDate, kind: "end", label: name, title: `Campaign ends: ${name}` });
      }
    }
  }
  return out;
}

const MARK_PREFIX: Record<CampaignMark["kind"], string> = {
  launch: "Launch",
  end: "Ends",
  live: "Live",
};

function leaveRange(l: TeamLeave): string {
  return l.start === l.end ? formatShort(l.start) : `${formatShort(l.start)} – ${formatShort(l.end)}`;
}

// The Executive calendar: one month of the dates leadership plans around
// (events, campaign launches and ends, webinar go-lives)
// with the team's leave and the public holidays where people are laid
// over it, so a clash between a launch and the people needed for it shows
// before it happens.
export function ExecutiveCalendar({
  campaigns,
  events,
  leave,
  leaveError,
  holidays,
  hubs,
  designers,
  onOpenCampaign,
  onOpenEvent,
  onSaveLeave,
  onDeleteLeave,
}: Props) {
  const today = todayIso();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [layers, setLayers] = useState(readLayers);
  // The leave editor: an existing entry, or a day to add one on.
  const [editing, setEditing] = useState<{ leave: TeamLeave | null; date: string } | null>(null);
  const cells = useMemo(() => monthCells(month), [month]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYERS_KEY, JSON.stringify(layers));
    } catch {
      // Private mode: the choice just doesn't stick.
    }
  }, [layers]);

  const designerById = useMemo(() => new Map(designers.map((d) => [d.id, d])), [designers]);

  const liveEvents = useMemo(
    () =>
      events
        .filter((e) => e.status !== "cancelled" && e.startDate && e.endDate)
        .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name)),
    [events],
  );
  const marks = useMemo(() => campaignMarks(campaigns), [campaigns]);
  const marksByDate = useMemo(() => {
    const map = new Map<string, CampaignMark[]>();
    for (const m of marks) {
      const list = map.get(m.date) ?? [];
      list.push(m);
      map.set(m.date, list);
    }
    return map;
  }, [marks]);
  const sortedLeave = useMemo(
    () => [...leave].filter((l) => l.start && l.end).sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name)),
    [leave],
  );

  // Who's away now, and who goes in the next fortnight.
  const awayNow = sortedLeave.filter((l) => l.start <= today && today <= l.end);
  const horizon = shiftIso(today, 14);
  const awaySoon = sortedLeave.filter((l) => l.start > today && l.start <= horizon);

  // Public holidays, one line per day and name however many countries
  // share it, each with the people it gives the day off.
  const holidayGroups = useMemo(
    () =>
      groupHolidays(holidays).map((g) => ({
        group: g,
        people: groupPeople(g, designers, hubs),
        where: groupWhere(g, hubs),
      })),
    [holidays, designers, hubs],
  );
  const holidaysByDate = useMemo(() => {
    const map = new Map<string, typeof holidayGroups>();
    for (const h of holidayGroups) {
      const list = map.get(h.group.date) ?? [];
      list.push(h);
      map.set(h.group.date, list);
    }
    return map;
  }, [holidayGroups]);
  // Off today for a public holiday, and not already on leave.
  const holidayAwayNow = (holidaysByDate.get(today) ?? []).flatMap((h) =>
    h.people
      .filter((d) => !leaveOf(awayNow, d).length)
      .map((d) => ({ designer: d, holiday: h.group.name })),
  );
  const holidaysSoon = holidayGroups.filter((h) => h.group.date > today && h.group.date <= horizon);

  function holidayTitle(h: { group: HolidayGroup; people: Designer[]; where: string }): string {
    const who =
      h.people.length === 0
        ? "nobody on the team is there"
        : `${h.people.length} away: ${h.people.map((d) => d.name).join(", ")}`;
    return `Public holiday: ${h.group.name} · ${h.where} · ${who}`;
  }

  const monthStart = `${month}-01`;
  const monthEnd = `${month}-31`;
  const tbcEvents = events.filter((e) => e.status !== "cancelled" && !e.startDate && e.tbcMonth === month);
  const counts = {
    events: liveEvents.filter((e) => e.startDate <= monthEnd && e.endDate >= monthStart).length,
    campaigns: marks.filter((m) => m.date.slice(0, 7) === month).length,
    leave: sortedLeave.filter((l) => l.start <= monthEnd && l.end >= monthStart).length,
    holidays: holidayGroups.filter((h) => h.group.date.slice(0, 7) === month).length,
  };
  const showLeaveStrip = layers.leave && (awayNow.length > 0 || awaySoon.length > 0);
  const showHolidayStrip = layers.holidays && (holidayAwayNow.length > 0 || holidaysSoon.length > 0);

  function face(l: TeamLeave, size: number) {
    const d = l.designerId ? designerById.get(l.designerId) : undefined;
    return d ? <Avatar designer={d} size={size} /> : null;
  }

  return (
    <div className="exc">
      {(showLeaveStrip || showHolidayStrip) && (
        <div className="exc-away">
          <div className="exc-away-group">
            <span className="eyebrow">Away today</span>
            {(layers.leave ? awayNow.length : 0) + (layers.holidays ? holidayAwayNow.length : 0) === 0 && (
              <span className="muted small">Nobody</span>
            )}
            {layers.holidays &&
              holidayAwayNow.map(({ designer, holiday }) => (
                <span key={`h-${designer.id}`} className="exc-away-pill holiday" title={`Public holiday: ${holiday}`}>
                  <Avatar designer={designer} size={18} />
                  <strong>{designer.name}</strong>
                  <span className="muted">{holiday}</span>
                </span>
              ))}
            {!layers.leave ? null : (
              awayNow.map((l) => (
                <button key={l.id} type="button" className="exc-away-pill" onClick={() => setEditing({ leave: l, date: l.start })} title={l.note || undefined}>
                  {face(l, 18)}
                  <strong>{l.name}</strong>
                  <span className="muted">until {formatShort(l.end)}</span>
                </button>
              ))
            )}
          </div>
          {((layers.leave && awaySoon.length > 0) || (layers.holidays && holidaysSoon.length > 0)) && (
            <div className="exc-away-group">
              <span className="eyebrow">Next 14 days</span>
              {layers.holidays &&
                holidaysSoon.map((h) => (
                  <span key={h.group.key} className="exc-away-pill holiday" title={holidayTitle(h)}>
                    <strong>{h.group.name}</strong>
                    <span className="muted">
                      {h.group.countryCodes.join(", ")} · {formatShort(h.group.date)} · {h.people.length} away
                    </span>
                  </span>
                ))}
              {layers.leave && awaySoon.map((l) => (
                <button key={l.id} type="button" className="exc-away-pill" onClick={() => setEditing({ leave: l, date: l.start })} title={l.note || undefined}>
                  {face(l, 18)}
                  <strong>{l.name}</strong>
                  <span className="muted">{leaveRange(l)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="ler-cal exc-cal">
        <div className="ler-cal-head">
          <div className="ler-cal-nav">
            <button type="button" className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
              ‹
            </button>
            <h3>{monthLabel(month)}</h3>
            <button type="button" className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">
              ›
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth(thisMonth)} disabled={month === thisMonth}>
              Today
            </button>
          </div>
          <div className="ler-cal-tools">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setEditing({ leave: null, date: month === thisMonth ? today : monthStart })}
            >
              <Icon name="add-plus" size={13} /> Add leave
            </button>
          </div>
        </div>

        <div className="team-cal-who exc-layers" role="group" aria-label="What the calendar shows">
          {LAYERS.map((l) => (
            <button
              key={l.key}
              type="button"
              className="team-cal-person exc-layer"
              aria-pressed={layers[l.key]}
              onClick={() => setLayers((cur) => ({ ...cur, [l.key]: !cur[l.key] }))}
              title={`${layers[l.key] ? "Hide" : "Show"} ${l.label.toLowerCase()}`}
            >
              <span className={`exc-key k-${l.key}`} aria-hidden />
              {l.label}
              <span className="exc-layer-n mono">{counts[l.key]}</span>
            </button>
          ))}
        </div>

        {leaveError && layers.leave && (
          <p className="field-hint warn exc-leave-error">
            Leave couldn't be loaded ({leaveError}). The rest of the calendar is unaffected.
          </p>
        )}

        <div className="ler-cal-grid" role="table" aria-label={`Key dates and leave in ${monthLabel(month)}`}>
          <div role="row" className="cal-row">
            {WEEKDAYS.map((d) => (
              <div key={d} className="ler-cal-wd" role="columnheader">
                {d}
              </div>
            ))}
          </div>
          <CalendarRows
            cells={cells.map((iso, i) => {
              if (!iso) return <div key={`pad-${i}`} className="ler-cal-cell empty" role="cell" />;
              const weekend = isWeekend(iso);
              const dayEvents = layers.events ? liveEvents.filter((e) => e.startDate <= iso && iso <= e.endDate) : [];
              const dayMarks = layers.campaigns ? (marksByDate.get(iso) ?? []) : [];
              // Leave is drawn on working days only: a fortnight off
              // shouldn't paint the weekends inside it.
              const dayLeave = layers.leave && !weekend ? sortedLeave.filter((l) => l.start <= iso && iso <= l.end) : [];
              const dayHolidays = layers.holidays ? (holidaysByDate.get(iso) ?? []) : [];
              const empty = dayEvents.length + dayMarks.length + dayLeave.length + dayHolidays.length === 0;
              return (
                <div
                  key={iso}
                  role="cell"
                  className={`ler-cal-cell exc-cell ${weekend ? "weekend" : ""} ${iso < today && empty ? "past" : ""} ${iso === today ? "today" : ""}`}
                >
                  <div className="ler-cal-daybar">
                    <span className="ler-cal-daynum">{Number(iso.slice(8))}</span>
                    <button
                      type="button"
                      className="ler-cal-add"
                      onClick={() => setEditing({ leave: null, date: iso })}
                      aria-label={`Add leave starting ${formatLong(iso)}`}
                      title="Add leave"
                    >
                      +
                    </button>
                  </div>
                  {dayHolidays.map((h) => (
                    <div key={h.group.key} className="exc-item holiday" title={holidayTitle(h)}>
                      <span className="exc-item-tag">{h.group.countryCodes.join(" ")}</span>
                      <span className="exc-item-label">{h.group.name}</span>
                    </div>
                  ))}
                  {dayEvents.map((e) => {
                    const starts = e.startDate === iso;
                    const ends = e.endDate === iso;
                    // Name the run where it starts, and again where a week
                    // or the month picks it up.
                    const dow = new Date(`${iso}T00:00:00`).getDay();
                    const named = starts || iso.endsWith("-01") || dow === 1;
                    // The bar stops at the edge of the week's row.
                    const edge = `${dow === 1 ? "row-start" : ""} ${dow === 0 ? "row-end" : ""}`;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        className={`exc-item event ${e.status === "prospect" ? "prospect" : ""} ${starts ? "starts" : ""} ${ends ? "ends" : ""} ${edge}`}
                        title={`Event: ${e.name} · ${formatEventDates(e)}${e.location ? ` · ${e.location}` : ""}${e.status === "prospect" ? " · prospect, not confirmed" : ""}`}
                        onClick={() => onOpenEvent(e.id)}
                      >
                        <span className="exc-item-label">{named ? e.name : " "}</span>
                      </button>
                    );
                  })}
                  {dayMarks.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      className={`exc-item mark ${m.kind}${m.suspended ? " suspended" : ""}`}
                      title={`${m.title} · ${formatLong(m.date)}`}
                      onClick={() => onOpenCampaign(m.campaignId)}
                    >
                      <span className="exc-item-tag">{m.suspended ? "Suspended" : MARK_PREFIX[m.kind]}</span>
                      <span className="exc-item-label">{m.label}</span>
                    </button>
                  ))}
                  {dayLeave.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      className="exc-item leave"
                      title={`${l.name} is away ${leaveRange(l)}${l.note ? ` · ${l.note}` : ""}${l.source === "planner" ? " · from the Teams leave plan" : ""}`}
                      onClick={() => setEditing({ leave: l, date: l.start })}
                    >
                      {face(l, 16)}
                      <span className="exc-item-label">{l.name}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          />
        </div>

        <p className="muted small ler-cal-foot">
          {counts.events + counts.campaigns + counts.leave + counts.holidays === 0
            ? `Nothing on the calendar for ${monthLabel(month)}.`
            : `${monthLabel(month)}: ${counts.events} event${counts.events === 1 ? "" : "s"}, ${counts.campaigns} campaign date${counts.campaigns === 1 ? "" : "s"}, ${counts.leave} stretch${counts.leave === 1 ? "" : "es"} of leave and ${counts.holidays} public holiday${counts.holidays === 1 ? "" : "s"}.`}
          {tbcEvents.length > 0 &&
            ` ${tbcEvents.length} event${tbcEvents.length === 1 ? " is" : "s are"} pencilled in for this month without dates: ${tbcEvents.map((e) => e.name).join(", ")}.`}
          {" Click an event or campaign date to open it; leave from the Teams plan is changed in Teams. Hover a public holiday for where it is and who has the day off; super users manage them in Settings."}
        </p>
      </div>

      {editing && (
        <TeamLeaveModal
          leave={editing.leave}
          initialDate={editing.date}
          designers={designers}
          onSave={onSaveLeave}
          onDelete={onDeleteLeave}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
