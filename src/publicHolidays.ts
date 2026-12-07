import type { Designer, Hub, PublicHoliday } from "./types";
import { countryName } from "./countries";

// Public holidays, and who they give the day off. A holiday belongs to a
// country, and optionally to some of that country's locations only (a
// state holiday). A person observes it when their location (Designer.hubId)
// is in that country and, where the holiday names locations, is one of
// them. A location with no country set observes nothing.

export function holidayAppliesToHub(h: PublicHoliday, hub: Hub | undefined): boolean {
  if (!hub?.countryCode || hub.countryCode !== h.countryCode) return false;
  return !h.hubIds?.length || h.hubIds.includes(hub.id);
}

// The locations a holiday covers.
export function holidayHubs(h: PublicHoliday, hubs: Hub[]): Hub[] {
  return hubs.filter((hub) => holidayAppliesToHub(h, hub));
}

// The people who have the day off.
export function holidayPeople(h: PublicHoliday, designers: Designer[], hubs: Hub[]): Designer[] {
  const ids = new Set(holidayHubs(h, hubs).map((hub) => hub.id));
  return designers.filter((d) => d.hubId && ids.has(d.hubId));
}

// Where a holiday is observed, in words: "Australia", or "Sydney, AU and
// Brisbane, AU" for one limited to some locations.
export function holidayWhere(h: PublicHoliday, hubs: Hub[]): string {
  const country = countryName(h.countryCode);
  if (!h.hubIds?.length) return country;
  const names = h.hubIds
    .map((id) => hubs.find((hub) => hub.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  if (names.length === 0) return `${country} (locations since removed)`;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// One person's days off: date → the holiday's name.
export function holidayDaysFor(
  holidays: PublicHoliday[],
  designer: Pick<Designer, "hubId">,
  hubs: Hub[],
): Map<string, string> {
  const days = new Map<string, string>();
  const hub = designer.hubId ? hubs.find((x) => x.id === designer.hubId) : undefined;
  if (!hub) return days;
  for (const h of holidays) {
    if (h.date && holidayAppliesToHub(h, hub) && !days.has(h.date)) days.set(h.date, h.name);
  }
  return days;
}

// The same day under the same name in several places (Christmas Day in
// six countries) is one line on the calendar.
export type HolidayGroup = {
  key: string;
  date: string;
  name: string;
  holidays: PublicHoliday[];
  // Distinct country codes, in order.
  countryCodes: string[];
};

export function groupHolidays(holidays: PublicHoliday[]): HolidayGroup[] {
  const groups = new Map<string, HolidayGroup>();
  for (const h of holidays) {
    if (!h.date) continue;
    const key = `${h.date}|${h.name.trim().toLowerCase()}`;
    const g = groups.get(key) ?? { key, date: h.date, name: h.name.trim(), holidays: [], countryCodes: [] };
    g.holidays.push(h);
    if (!g.countryCodes.includes(h.countryCode)) g.countryCodes.push(h.countryCode);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, countryCodes: [...g.countryCodes].sort() }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

// Everyone a group gives the day off, once each.
export function groupPeople(g: HolidayGroup, designers: Designer[], hubs: Hub[]): Designer[] {
  const seen = new Set<string>();
  const out: Designer[] = [];
  for (const h of g.holidays) {
    for (const d of holidayPeople(h, designers, hubs)) {
      if (!seen.has(d.id)) {
        seen.add(d.id);
        out.push(d);
      }
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Where a group is observed: "Australia; India; Utrecht, NL".
export function groupWhere(g: HolidayGroup, hubs: Hub[]): string {
  return [...new Set(g.holidays.map((h) => holidayWhere(h, hubs)))].join("; ");
}
