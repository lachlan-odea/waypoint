import type { EventChecklist, KitCore, KitValue, MarketingEvent, TradeEventKit } from "./types";
import { EVENT_STATUSES, emptyChecklist } from "./events";
import { EVENT_ROOT_KEYS, emptyMajorKit, setEventRootValue } from "./majorEvent";
import {
  kitState,
  setKitRoot,
  type Ctx,
  type FieldSpec,
  type KeyDate,
  type KindSpec,
  type KitDef,
  type KitState,
  type SectionSpec,
} from "./webinarKit";

// The Trade Events Workflow, as a workspace on an event. Every event that
// is not a WiseTech Global Major Event (a trade show, conference or
// industry meeting the team exhibits at, sponsors, speaks at or visits) is
// worked through its nine sections: from the go/no-go decision a year out,
// through the contract, the team, the booth, materials and attendee
// enablement, to the event itself, the two weeks after and close-out.
//
// The engine is the webinar kit's (webinarKit.ts), as for a major event.
// This file is the outline (roles, the nine sections and when each is due)
// and the helpers that tie the kit to its event. What is inside each
// section (its tasks, the emails and contacts that go with them, and its
// fields) is in tradeEventKit.ts, which only the event's own page loads.
// No React.

// ── Roles ───────────────────────────────────────────────────────────────

const ROLES: KitDef["roles"] = {
  eventLead: { label: "Event Marketing Lead", short: "Event Lead", hint: "Runs the event end to end: organizer, suppliers, attendees and results" },
  rsm: { label: "Regional Sales Manager", short: "RSM", hint: "Makes the go/no-go decision and confirms who attends" },
  bde: { label: "Business Development", short: "BDE", hint: "Checks the opportunity and represents CargoWise at the event" },
  marketingHead: { label: "Head of Marketing", short: "Head of Mktg", hint: "Signs the contract once the RSM has approved" },
  finance: { label: "Accounts & Procurement", short: "Finance", hint: "Purchase orders, supplier onboarding, invoices and payments" },
  design: { label: "Design", short: "Design", hint: "Booth design, business cards, email signature and print" },
  digital: { label: "Digital & Web", short: "Digital", hint: "Events webpage, landing page, Booking with Me and EDMs" },
  social: { label: "Social", short: "Social", hint: "Social posts, DSMN8 and CargoWise LinkedIn" },
  video: { label: "Video", short: "Video", hint: "Booth videos and community content" },
  comms: { label: "Comms", short: "Comms", hint: "Speeches, biographies and blogs" },
};

// ── The nine sections ───────────────────────────────────────────────────
// Who owns each and when it is due, counted from the event's first day
// ("live") or its last ("end"). The titles and lead times are the
// workflow's own; where it gives a range, the section starts at the far
// end of it and is due at the near end.

export type TradeSectionOutline = Omit<SectionSpec, "fields" | "reqs">;

export const TRADE_SECTIONS: TradeSectionOutline[] = [
  {
    k: "decision", n: 1, title: "Decision", short: "Decision", owner: "eventLead", with: ["rsm", "bde", "marketingHead"],
    timing: "1 year before", start: { a: "live", w: -56 }, due: { a: "live", w: -52 },
    intro: "Find out what the organizer offers, check the opportunity with the BDE and the RSM, and agree whether to exhibit, visit or skip before anything is signed.",
  },
  {
    k: "contract", n: 2, title: "Contract & budget", short: "Contract", owner: "eventLead", with: ["finance", "digital"],
    timing: "Right after signing", start: { a: "live", w: -52 }, due: { a: "live", w: -48 },
    intro: "Get the signed contract to Procurement, the invoice paid and the supplier onboarded, then put the event everywhere it needs to be listed and log the organizer's deadlines.",
    filesHint: "The signed contract, the invoice, the purchase order and the exhibitor manual.",
  },
  {
    k: "team", n: 3, title: "Team & travel", short: "Team & travel", owner: "eventLead", with: ["rsm", "bde"],
    timing: "6–4 months before", start: { a: "live", w: -26 }, due: { a: "live", w: -17 },
    intro: "Confirm who is representing CargoWise, register them, create the campaign code and send everyone what they need to book.",
  },
  {
    k: "booth", n: 4, title: "Booth & logistics", short: "Booth", owner: "eventLead", with: ["design"],
    timing: "4–3 months before", start: { a: "live", w: -17 }, due: { a: "live", w: -13 },
    intro: "The booth itself and everything ordered for it: the design, lead scanning, catering, furniture and power, meeting rooms, shipping and install.",
    filesHint: "The booth design brief, the approved design and the supplier order forms.",
  },
  {
    k: "materials", n: 5, title: "Materials", short: "Materials", owner: "eventLead", with: ["design", "video", "comms"],
    timing: "3–2 months before", start: { a: "live", w: -13 }, due: { a: "live", w: -9 },
    intro: "What goes to the event with the team: brochures, business cards, giveaways, lanyards, branded clothing, booth videos and the presentation.",
    filesHint: "Print files, the event presentation, booth videos and speaker biographies.",
  },
  {
    k: "enablement", n: 6, title: "Attendee enablement", short: "Enablement", owner: "eventLead", with: ["digital", "social", "video"],
    timing: "From 2 months before", start: { a: "live", w: -9 }, due: { a: "live", w: -1 },
    intro: "Set the attendees up to make the most of it: the campaign code guide, the email signature, Booking with Me, EDMs, social posts, community content and the pre-event meeting.",
  },
  {
    k: "event", n: 7, title: "Event", short: "Event", owner: "eventLead", with: ["video", "social"],
    timing: "Event days", start: { a: "live", d: 0, exact: true }, due: { a: "end", d: 0, exact: true },
    intro: "While the event is on: get the community content to the Video team and the photos onto social.",
  },
  {
    k: "post", n: 8, title: "Post-event", short: "Post-event", owner: "eventLead", with: ["bde", "social", "comms"],
    timing: "First 2 weeks after", start: { a: "end", d: 1 }, due: { a: "end", d: 14 },
    intro: "Collect the feedback, debrief, log the comms and opps, analyse the results and tell the story of the event.",
    filesHint: "The feedback form responses, the attendee list and the event report.",
  },
  {
    k: "close", n: 9, title: "Close-out", short: "Close-out", owner: "eventLead", with: ["finance"],
    timing: "Within a month after", start: { a: "end", d: 15 }, due: { a: "end", d: 30 },
    intro: "Pay what is owed, record what it cost against the forecast, deal with the materials and decide about next year.",
    filesHint: "Supplier invoices and remittance advice.",
  },
];

// ── The checklist's ten items, as tasks ─────────────────────────────────
// Each of the ten things the Events list, the follow-up flag and the CSV
// read from an event's checklist is one of the workflow's tasks: [section,
// task key]. Ticking the task ticks the item, and the other way round.

export const CHECKLIST_TASKS: Record<keyof EventChecklist, [string, string]> = {
  budgetApproved: ["decision", "approval"],
  boothBooked: ["contract", "signed"],
  campaignCodeCreated: ["team", "code"],
  travelBooked: ["team", "info"],
  collateralReady: ["materials", "presentation"],
  bookWithMeLive: ["enablement", "booking"],
  leadScanningArranged: ["booth", "leadApp"],
  feedbackFormSent: ["post", "feedback"],
  reportFiled: ["post", "analyse"],
  resultsLogged: ["post", "numbers"],
};

const CHECKLIST_LINKS = Object.entries(CHECKLIST_TASKS) as [keyof EventChecklist, [string, string]][];

// The Event details card on the Overview. All project-level: the name,
// status, place and dates are the event's own; the links sit on the kit.
const OV_FIELDS: FieldSpec[] = [
  { k: "name", p: true, t: "text", label: "Event name" },
  { k: "status", p: true, t: "select", label: "Status", opts: EVENT_STATUSES.map((s): [string, string] => [s.value, s.label]), half: true },
  { k: "location", p: true, t: "text", label: "Location", ph: "Venue and city", half: true },
  { k: "startDate", p: true, t: "date", label: "First day", half: true, hint: "Every section's due date is counted from the event's dates." },
  { k: "endDate", p: true, t: "date", label: "Last day", half: true },
  { k: "folder", p: true, t: "url", label: "Event folder (SharePoint)" },
  { k: "tracker", p: true, t: "url", label: "Trade shows spreadsheet", hint: "Where the event's forecast, comms and opps are also recorded." },
];

const sv = (x: unknown) => (typeof x === "string" ? x : "");

// A definition over the outline: the given sections (with or without
// their contents) and repeatable rows, and everything else the same.
export function tradeDef(sections: SectionSpec[], kinds: Record<string, KindSpec>): KitDef {
  return {
    id: "trade",
    sections,
    secByKey: Object.fromEntries(sections.map((s) => [s.k, s])),
    roles: ROLES,
    kinds,
    links: {},
    ovFields: OV_FIELDS,
    leadRole: "eventLead",
    anchors: (k) => {
      const kit = k as TradeEventKit;
      return { live: kit.goLive || "", end: kit.end || kit.goLive || "" };
    },
    // The workflow's lead times are used as written.
    scale: () => 1,
    keyDates: (k) => {
      const kit = k as TradeEventKit;
      const out: KeyDate[] = [];
      const meeting = sv(kit.values.enablement?.meetingDate);
      if (meeting) out.push({ d: meeting, label: "Pre-event meeting", cls: "rec" });
      const rebook = sv(kit.values.close?.rebookBy);
      if (rebook) out.push({ d: rebook, label: "Early-booking deadline", cls: "rec" });
      if (kit.goLive) out.push({ d: kit.goLive, label: kit.end && kit.end !== kit.goLive ? "First day" : "Event day", cls: "" });
      if (kit.end && kit.end !== kit.goLive) out.push({ d: kit.end, label: "Last day", cls: "" });
      return out;
    },
    legend: [
      { cls: "rec", label: "Meetings and deadlines" },
      { cls: "", label: "Event days" },
    ],
    noun: "event",
    anchorLabel: "event date",
  };
}

// The workflow without what is inside its sections: enough for the
// schedule, each section's status and progress across the nine.
export const TRADE_OUTLINE: KitDef = tradeDef(
  TRADE_SECTIONS.map((s) => ({ ...s, fields: [], reqs: () => [] })),
  {},
);

// ── The kit on its event ────────────────────────────────────────────────

// The kit as the page works with it. An event that has never saved one
// gets an empty kit (most were imported before the workflow existed). The
// event's dates are put on it, and its checklist's ten items onto their
// tasks: both are the event's to change (the Details tab edits them too),
// so the stored copies are never trusted on their own.
export function tradeKitOf(e: MarketingEvent): TradeEventKit | null {
  if (e.major) return null;
  const base = e.trade ?? emptyMajorKit({ createdAt: e.createdAt || new Date().toISOString(), updatedAt: e.createdAt || new Date().toISOString() });
  const values = { ...base.values };
  for (const [item, [sec, key]] of CHECKLIST_LINKS) {
    const cur = values[sec] ?? {};
    const on = !!e.checklist?.[item];
    if (!!cur[key] === on) continue;
    const next = { ...cur };
    if (on) next[key] = true;
    else delete next[key];
    values[sec] = next;
  }
  return { ...base, values, goLive: e.startDate || "", end: e.endDate || e.startDate || "" };
}

// The event with a new kit on it: the kit's dates brought into line, and
// the checklist's ten items read back off their tasks.
export function withTradeKit(e: MarketingEvent, kit: KitCore): MarketingEvent {
  const checklist: EventChecklist = { ...emptyChecklist(), ...(e.checklist ?? {}) };
  for (const [item, [sec, key]] of CHECKLIST_LINKS) checklist[item] = !!kit.values[sec]?.[key];
  return {
    ...e,
    checklist,
    trade: {
      ...(kit as TradeEventKit),
      goLive: e.startDate || "",
      end: e.endDate || e.startDate || "",
      updatedAt: new Date().toISOString(),
    },
  };
}

// An event as its editor (the Details tab) built it, with the kit it left
// off put back. The editor's own checklist stands: tradeKitOf reads it.
export function keepTradeKit(edited: MarketingEvent, before: MarketingEvent): MarketingEvent {
  if (!before.trade) return edited;
  return { ...edited, trade: { ...before.trade, goLive: edited.startDate || "", end: edited.endDate || edited.startDate || "" } };
}

// Where an event's workflow stands: sections done, overdue, next. Null
// for a major event, which has its own (majorState).
export function tradeState(e: MarketingEvent, today?: string): KitState | null {
  const kit = tradeKitOf(e);
  return kit ? kitState(kit, today, TRADE_OUTLINE) : null;
}

// A project-level value: the event's own for its name, status, place and
// dates, the kit's for the rest.
export function tradeRoot(e: MarketingEvent, kit: KitCore): Ctx["root"] {
  return (key) =>
    EVENT_ROOT_KEYS.has(key)
      ? (e as unknown as Record<string, KitValue | undefined>)[key]
      : (kit as unknown as Record<string, KitValue | undefined>)[key];
}

// Save a project-level value: onto the event or the kit, whichever owns it.
export function setTradeRoot(e: MarketingEvent, kit: KitCore, key: string, value: KitValue | undefined): MarketingEvent {
  if (!EVENT_ROOT_KEYS.has(key)) return withTradeKit(e, setKitRoot(kit, key, value));
  return withTradeKit(setEventRootValue(e, key, value), kit);
}
