import type { EventWebListing, EventWebPanel, EventWebSpeaker, MarketingEvent } from "./types";
import { firebaseConfig } from "./firebase";

// An event's listing on the public website, and the feed that carries it
// there. Each event has a Website tab (components/pages/EventWebsiteTab.tsx)
// holding what the website shows for it; the eventsFeed function
// (functions/src/eventsFeed.ts) serves every event switched on there as one
// XML page, which the website reads. No React.

// Where the website reads the feed from. Public: anyone with the address
// can open it, which is the point.
export const EVENTS_FEED_URL = `https://us-central1-${firebaseConfig.projectId}.cloudfunctions.net/eventsFeed`;

const rowId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function emptyWebPanel(): EventWebPanel {
  return { id: rowId(), title: "", date: "", time: "", description: "", panellists: "" };
}

export function emptyWebSpeaker(): EventWebSpeaker {
  return { id: rowId(), name: "", title: "", session: "", bio: "", image: "" };
}

// The listing as the tab opens it: the saved one, or a blank one that
// starts with the booth number the workflow's Booth section already has.
export function webListingOf(event: MarketingEvent): EventWebListing {
  const saved = event.website;
  if (saved) {
    return {
      publish: !!saved.publish,
      time: saved.time ?? "",
      heading: saved.heading ?? "",
      description: saved.description ?? "",
      image: saved.image ?? "",
      booth: saved.booth ?? "",
      panels: saved.panels ?? [],
      speakers: saved.speakers ?? [],
    };
  }
  const number = event.trade?.values.booth?.number;
  return {
    publish: false,
    time: "",
    heading: "",
    description: "",
    image: "",
    booth: typeof number === "string" && number.trim() ? `Booth ${number.trim()}` : "",
    panels: [],
    speakers: [],
  };
}

// The listing as it is saved: trimmed, and without rows nobody filled in
// (a panel needs a title and a speaker a name to be listed).
export function cleanWebListing(l: EventWebListing): EventWebListing {
  return {
    publish: l.publish,
    time: l.time.trim(),
    heading: l.heading.trim(),
    description: l.description.trim(),
    image: l.image.trim(),
    booth: l.booth.trim(),
    panels: l.panels
      .map((p) => ({ ...p, title: p.title.trim(), time: p.time.trim(), description: p.description.trim(), panellists: p.panellists.trim() }))
      .filter((p) => p.title),
    speakers: l.speakers
      .map((s) => ({ ...s, name: s.name.trim(), title: s.title.trim(), session: s.session.trim(), bio: s.bio.trim(), image: s.image.trim() }))
      .filter((s) => s.name),
  };
}

// The feed only sends a web address as an image.
export const isWebUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

// What a listing should have before it goes on the website. None of it is
// enforced: the feed sends an empty element for whatever is missing.
export function webListingReqs(event: MarketingEvent, l: EventWebListing): [string, boolean][] {
  return [
    ["Dates set", !!event.startDate],
    ["Time", !!l.time.trim()],
    ["Agenda heading", !!l.heading.trim()],
    ["Description", !!l.description.trim()],
    ["Image", isWebUrl(l.image)],
    ["Booth", !!l.booth.trim()],
  ];
}

// Why the feed is leaving a switched-on event out, if it is.
export function webListingHeldBack(event: MarketingEvent, today: string): string | null {
  if (event.status === "cancelled") return "The event is cancelled, so the feed leaves it out.";
  const last = event.endDate || event.startDate;
  if (last && last < today) return "The event is over, so the feed leaves it out unless it is asked for past events.";
  return null;
}
