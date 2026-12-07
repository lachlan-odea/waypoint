import type { Designer, TeamLeave } from "./types";
import { shiftIso } from "./dates";

// Whether someone is away, for the places outside the Executive calendar
// that show a person: the team board's columns. Someone is away when they
// are on leave, or when it is a public holiday where they are (a day in
// `holidayDays`, from holidayDaysFor in publicHolidays.ts). Leave wins:
// a holiday inside someone's leave is just part of the leave.

export type LeaveStatus =
  // Away today. `back` is their first working day after it. `reason` says
  // which it is; `holiday` names the public holiday when that's the reason.
  | { state: "away"; reason: "leave" | "holiday"; holiday?: string; until: string; back: string }
  // Not away yet, but going on leave within the week.
  | { state: "soon"; from: string; until: string };

function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

// The next day this person works: not a weekend, not one of their holidays.
function nextWorkingDay(iso: string, holidayDays?: Map<string, string>): string {
  let d = shiftIso(iso, 1);
  while (isWeekend(d) || holidayDays?.has(d)) d = shiftIso(d, 1);
  return d;
}

// A person's leave: entries tied to their profile, and entries that only
// carry a name (someone typed it, or the Teams plan named them) when the
// name is theirs.
export function leaveOf(leave: TeamLeave[], designer: Pick<Designer, "id" | "name">): TeamLeave[] {
  const name = designer.name.trim().toLowerCase();
  return leave.filter(
    (l) => l.start && l.end && (l.designerId ? l.designerId === designer.id : l.name.trim().toLowerCase() === name),
  );
}

export function leaveStatus(
  leave: TeamLeave[],
  designer: Pick<Designer, "id" | "name">,
  today: string,
  holidayDays?: Map<string, string>,
): LeaveStatus | null {
  const mine = leaveOf(leave, designer);
  const current = mine.filter((l) => l.start <= today && today <= l.end);
  const holiday = holidayDays?.get(today);
  if (current.length > 0 || holiday !== undefined) {
    let until = current.reduce((max, l) => (l.end > max ? l.end : max), today);
    // Leave booked back to back, or either side of a weekend or a public
    // holiday, is one absence: keep going while leave picks up again on
    // the next day they'd otherwise be working.
    for (;;) {
      const resume = nextWorkingDay(until, holidayDays);
      const next = mine.find((l) => l.start <= resume && l.end > until);
      if (!next) break;
      until = next.end;
    }
    return current.length > 0
      ? { state: "away", reason: "leave", until, back: nextWorkingDay(until, holidayDays) }
      : { state: "away", reason: "holiday", holiday, until, back: nextWorkingDay(until, holidayDays) };
  }
  const horizon = shiftIso(today, 7);
  const upcoming = mine
    .filter((l) => l.start > today && l.start <= horizon)
    .sort((a, b) => a.start.localeCompare(b.start))[0];
  return upcoming ? { state: "soon", from: upcoming.start, until: upcoming.end } : null;
}
