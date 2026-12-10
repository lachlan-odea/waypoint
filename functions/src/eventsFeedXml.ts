// The events feed as XML: what the public website picks up to list the
// events we are at. One <event> per event whose Website tab has "Show on
// website" switched on (src/components/pages/EventWebsiteTab.tsx), carrying
// only what that tab holds plus the event's name, place and dates. Nothing
// else on the event (people, spend, results, the workflow) is ever read
// here, so none of it can reach the feed.
//
// Pure: no Firebase, so it can be run on its own. The function that serves
// it is in eventsFeed.ts.

// Keep in step with EventWebListing in src/types.ts.
export type FeedPanel = { title?: string; date?: string; time?: string; description?: string; panellists?: string };
export type FeedSpeaker = { name?: string; title?: string; session?: string; bio?: string; image?: string };
export type FeedListing = {
  publish?: boolean;
  time?: string;
  heading?: string;
  description?: string;
  image?: string;
  booth?: string;
  panels?: FeedPanel[];
  speakers?: FeedSpeaker[];
};

export type FeedEventDoc = {
  id?: string;
  name?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  tbcMonth?: string;
  location?: string;
  website?: FeedListing;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

// Text safe inside an element or an attribute. Characters XML 1.0 does not
// allow at all (most control characters) are dropped, not escaped: a
// parser rejects the whole document over one of them.
export function xmlEscape(s: string): string {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Only a web address goes out as an image: anything else (a file name, a
// javascript: link) is left off.
function webUrl(v: unknown): string {
  const s = text(v);
  return /^https?:\/\/\S+$/i.test(s) ? s : "";
}

function day(iso: string): { y: number; m: number; d: number } | null {
  const m = ISO_DAY.exec(iso);
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}

// "10 Feb 2027", "10–12 Feb 2027", "28 Feb – 2 Mar 2027", "30 Dec 2026 – 2 Jan 2027".
export function formatDateRange(startIso: string, endIso: string): string {
  const s = day(startIso);
  if (!s) return "";
  const e = day(endIso) ?? s;
  const one = (x: { y: number; m: number; d: number }) => `${x.d} ${MONTHS[x.m - 1]} ${x.y}`;
  if (s.y === e.y && s.m === e.m && s.d === e.d) return one(s);
  if (s.y === e.y && s.m === e.m) return `${s.d}–${e.d} ${MONTHS[s.m - 1]} ${s.y}`;
  if (s.y === e.y) return `${s.d} ${MONTHS[s.m - 1]} – ${one(e)}`;
  return `${one(s)} – ${one(e)}`;
}

// The <date> element: machine-readable days as attributes, the wording a
// page can print as its text. An event whose dates are not set yet says so.
function dateElement(e: FeedEventDoc): string {
  const start = text(e.startDate);
  const end = text(e.endDate) || start;
  const range = formatDateRange(start, end);
  if (range) return `<date start="${xmlEscape(start)}" end="${xmlEscape(end)}">${xmlEscape(range)}</date>`;
  const month = /^(\d{4})-(\d{2})$/.exec(text(e.tbcMonth));
  if (month) {
    return `<date month="${month[0]}" tbc="true">${MONTHS[Number(month[2]) - 1]} ${month[1]} (TBC)</date>`;
  }
  return `<date tbc="true">Dates TBC</date>`;
}

// <tag>value</tag>, or <tag/> when there is nothing to say: every event
// carries the same elements, so whatever reads the feed never has to check
// whether one is there.
function el(tag: string, value: string, indent: string): string {
  return value ? `${indent}<${tag}>${xmlEscape(value)}</${tag}>` : `${indent}<${tag}/>`;
}

function panelXml(p: FeedPanel): string | null {
  const title = text(p.title);
  if (!title) return null;
  const d = text(p.date);
  return [
    "      <panel>",
    el("title", title, "        "),
    day(d)
      ? `        <date start="${d}" end="${d}">${xmlEscape(formatDateRange(d, d))}</date>`
      : "        <date/>",
    el("time", text(p.time), "        "),
    el("description", text(p.description), "        "),
    el("panellists", text(p.panellists), "        "),
    "      </panel>",
  ].join("\n");
}

function speakerXml(s: FeedSpeaker): string | null {
  const name = text(s.name);
  if (!name) return null;
  return [
    "      <speaker>",
    el("name", name, "        "),
    el("title", text(s.title), "        "),
    el("session", text(s.session), "        "),
    el("bio", text(s.bio), "        "),
    el("image", webUrl(s.image), "        "),
    "      </speaker>",
  ].join("\n");
}

function group(tag: string, rows: (string | null)[]): string {
  const kept = rows.filter((r): r is string => !!r);
  return kept.length ? `    <${tag}>\n${kept.join("\n")}\n    </${tag}>` : `    <${tag}/>`;
}

export function eventXml(e: FeedEventDoc): string {
  const w = e.website ?? {};
  return [
    `  <event id="${xmlEscape(text(e.id))}">`,
    el("name", text(e.name), "    "),
    `    ${dateElement(e)}`,
    el("time", text(w.time), "    "),
    el("location", text(e.location), "    "),
    el("agendaHeading", text(w.heading), "    "),
    el("description", text(w.description), "    "),
    group("panels", (Array.isArray(w.panels) ? w.panels : []).map(panelXml)),
    group("speakers", (Array.isArray(w.speakers) ? w.speakers : []).map(speakerXml)),
    el("image", webUrl(w.image), "    "),
    el("booth", text(w.booth), "    "),
    "  </event>",
  ].join("\n");
}

// Which events go out, and in what order. Only those switched on for the
// website, never a cancelled one, and (unless asked for) not one that has
// finished. An event with no dates yet is still to come, so it stays, after
// the dated ones.
export function feedEvents(events: FeedEventDoc[], today: string, includePast = false): FeedEventDoc[] {
  const sortKey = (e: FeedEventDoc) => text(e.startDate) || (text(e.tbcMonth) ? `${text(e.tbcMonth)}-99` : "9999");
  return events
    .filter((e) => e.website?.publish === true && e.status !== "cancelled")
    .filter((e) => {
      if (includePast) return true;
      const last = text(e.endDate) || text(e.startDate);
      return !last || last >= today;
    })
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || text(a.name).localeCompare(text(b.name)));
}

export function eventsFeedXml(events: FeedEventDoc[], generatedAt: string): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<events generated="${xmlEscape(generatedAt)}" count="${events.length}">`,
    ...events.map(eventXml),
    `</events>`,
    "",
  ].join("\n");
}
