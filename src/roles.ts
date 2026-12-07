// The three things someone can be on Waypoint, and the one place that
// decides which they are. Everything that gates on a role asks here.
//
//   General user  — the default. Projects, campaigns, the calendars.
//   Super user    — a general user who also keeps the shared setup:
//                   Types & tags, Workflows and Big Rocks.
//   Admin         — runs Waypoint. Everything a super user can do, plus
//                   users, access requests, confidential projects and the
//                   connected services (LinkedIn, Google Analytics,
//                   Basecamp, Lachy 2.0).
//
// An admin is a super user too, without carrying the flag. Keep that
// one-way: a super user is never an admin.
//
// Firestore rules hold the same three answers (isAdmin() / isSuperUser()
// in firestore.rules) and the Cloud Functions a third time (isAdminDoc in
// functions/src/linkedin.ts). Change one, change all three.
import type { Designer } from "./types";
import { ADMIN_EMAILS } from "./constants";

type RoleFlags = Pick<Designer, "isAdmin" | "isSuperUser">;

// Whether a stored profile is an admin, the bootstrap aside.
//
// Until 3.28.0 the admin role was called "super user" and lived in the
// isSuperUser field, which now holds the lighter role. A profile saved
// before the rename has no isAdmin key at all, so it falls back to
// isSuperUser and its admin keeps their access. Once either flag is
// written both keys are set (setDesignerRoles in src/firestore.ts), so a
// missing isAdmin can only mean "not saved since the rename" — granting
// someone the new super-user role never makes them an admin by accident.
//
// Use this, not isAdminUser, wherever Firestore rules ask the same
// question: the rules don't know about the bootstrap list, so a listener
// opened on that alone would be refused.
export function isAdminDesigner(d: RoleFlags | null | undefined): boolean {
  if (!d) return false;
  if (d.isAdmin !== undefined) return d.isAdmin === true;
  return d.isSuperUser === true;
}

// The same question with the bootstrap included: an address in ADMIN_EMAILS
// is an admin whether or not the flag is on their profile, so there is
// always someone who can grant it.
export function isAdminUser(d: Designer | null | undefined): boolean {
  if (isAdminDesigner(d)) return true;
  const address = d?.email?.toLowerCase();
  return !!address && (ADMIN_EMAILS as readonly string[]).includes(address);
}

// Super user or admin, bootstrap included. This is the gate on Types &
// tags, Workflows and Big Rocks, and on nothing else.
export function isSuperUserOrAdmin(d: Designer | null | undefined): boolean {
  return isAdminUser(d) || d?.isSuperUser === true;
}
