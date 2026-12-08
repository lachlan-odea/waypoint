import type { Designer, Hub, Workspace } from "./types";
import { ALLOWED_EMAIL_DOMAIN, MIN_PASSWORD_LENGTH } from "./constants";
import { toCsv } from "./csvExport";

// Manage users → Export and Import. The export is a CSV with one row per
// person; the import reads the same columns back, so an exported file can
// be edited in Excel and brought in again. Reading a file only works out
// what would change (planUserImport); the panel shows that and applies it.

export const USER_CSV_HEADERS = [
  "Name",
  "Email",
  "Starting password",
  "Role",
  "Reviewer",
  "Location",
  "Teams",
  "Account",
] as const;

// Teams share one cell, separated by this.
const TEAM_SEPARATOR = "; ";

export type UserDirectory = {
  designers: Designer[];
  // Who holds each role now. `adminIds` includes the bootstrap admins.
  adminIds: Set<string>;
  superUserIds: Set<string>;
  reviewerIds: Set<string>;
  workspaces: Workspace[];
  hubs: Hub[];
  currentDesignerId: string;
};

type Role = "admin" | "super" | "none";

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", super: "Super user", none: "" };

function roleOf(id: string, dir: UserDirectory): Role {
  return dir.adminIds.has(id) ? "admin" : dir.superUserIds.has(id) ? "super" : "none";
}

function teamsOf(id: string, dir: UserDirectory): Workspace[] {
  return dir.workspaces.filter((w) => (w.memberIds ?? []).includes(id));
}

export function usersCsv(dir: UserDirectory): string {
  const rows = dir.designers
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((d) => [
      d.name,
      d.email ?? "",
      // Never exported: Waypoint doesn't know anyone's password. The column
      // is here so the file doubles as the import template.
      "",
      ROLE_LABEL[roleOf(d.id, dir)],
      dir.reviewerIds.has(d.id) ? "Yes" : "No",
      dir.hubs.find((h) => h.id === d.hubId)?.name ?? "",
      teamsOf(d.id, dir)
        .map((w) => w.name)
        .join(TEAM_SEPARATOR),
      !d.email ? "No account" : d.mustChangePassword ? "Hasn't signed in" : "Signed in",
    ]);
  return toCsv([...USER_CSV_HEADERS], rows);
}

// ── Reading a CSV ────────────────────────────────────────────────────────

// Quoted cells, doubled quotes and line breaks inside quotes, per RFC 4180.
// Excel saves with semicolons in some regions, so the separator is whichever
// of the two the header row uses more.
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    (firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

type Column = "name" | "email" | "password" | "role" | "reviewer" | "location" | "teams";

const COLUMN_NAMES: Record<Column, string[]> = {
  name: ["name", "full name", "user"],
  email: ["email", "work email", "email address", "e-mail"],
  password: ["starting password", "password"],
  role: ["role"],
  reviewer: ["reviewer"],
  location: ["location", "hub"],
  teams: ["teams", "team"],
};

const YES = ["yes", "y", "true", "1", "x"];
const NO = ["", "no", "n", "false", "0"];

// ── Working out what a file would do ─────────────────────────────────────

export type UserImportRow = {
  // Line in the file, counting the header as 1.
  line: number;
  name: string;
  email: string;
  // account / profile add someone; update changes someone already here.
  action: "account" | "profile" | "update" | "unchanged" | "skip";
  // Why a skipped row is skipped.
  reason?: string;
  // What applying the row does, in words, for the preview.
  changes: string[];
  // Cells that were ignored, and why.
  warnings: string[];
  existingId?: string;
  password?: string;
  // Each is undefined when the row leaves it alone.
  roles?: { isAdmin: boolean; isSuperUser: boolean };
  reviewer?: boolean;
  hubId?: string;
  addTeamIds: string[];
  removeTeamIds: string[];
};

export type UserImportPlan = {
  // Set when the file can't be used at all.
  error?: string;
  rows: UserImportRow[];
};

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function planUserImport(text: string, dir: UserDirectory): UserImportPlan {
  const table = parseCsv(text);
  if (table.length === 0) return { error: "That file is empty.", rows: [] };

  const header = table[0].map((h) => h.trim().toLowerCase());
  const at = {} as Record<Column, number>;
  (Object.keys(COLUMN_NAMES) as Column[]).forEach((c) => {
    at[c] = header.findIndex((h) => COLUMN_NAMES[c].includes(h));
  });
  if (at.name < 0) {
    return {
      error: "The file needs a Name column in its first row. Export the users to get a file with the right columns.",
      rows: [],
    };
  }
  if (table.length === 1) return { error: "The file has its column headings but no people.", rows: [] };

  const seen = new Set<string>();
  const rows = table.slice(1).map((cells, i): UserImportRow => {
    const get = (c: Column) => (at[c] >= 0 ? (cells[at[c]] ?? "").trim() : "");
    const has = (c: Column) => at[c] >= 0;
    const name = get("name").replace(/\s+/g, " ");
    const email = get("email").toLowerCase();
    const row: UserImportRow = {
      line: i + 2,
      name,
      email,
      action: "skip",
      changes: [],
      warnings: [],
      addTeamIds: [],
      removeTeamIds: [],
    };
    const skip = (reason: string): UserImportRow => ({ ...row, action: "skip", reason });

    if (!name) return skip("No name.");
    if (name.length > 80) return skip("The name is longer than 80 characters.");
    const key = email || `name:${name.toLowerCase()}`;
    if (seen.has(key)) return skip("Listed more than once; the first one is used.");
    seen.add(key);

    // Someone already here is found by their email, or by name when the
    // row has no email.
    let existing: Designer | undefined;
    if (email) {
      existing = dir.designers.find((d) => (d.email ?? "").toLowerCase() === email);
    } else {
      const named = dir.designers.filter((d) => sameText(d.name, name));
      if (named.length > 1) return skip(`${named.length} people are called ${name}; add an email to say which.`);
      existing = named[0];
    }

    if (!existing) {
      if (email) {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return skip("That doesn't look like an email address.");
        if (!email.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`)) {
          return skip(`A Waypoint account needs an @${ALLOWED_EMAIL_DOMAIN} address.`);
        }
        // Not trimmed beyond the cell: a password is taken as typed.
        const password = at.password >= 0 ? (cells[at.password] ?? "") : "";
        if (password.length < MIN_PASSWORD_LENGTH) {
          return skip(
            `A new account needs a starting password of at least ${MIN_PASSWORD_LENGTH} characters. Clear the email to add a profile only.`,
          );
        }
        row.action = "account";
        row.password = password;
        row.changes.push("New account, emailed their starting password");
        if (dir.designers.some((d) => !d.email && sameText(d.name, name))) {
          row.warnings.push(`There's already a profile called ${name} with no account; this adds a second.`);
        }
      } else {
        row.action = "profile";
        row.changes.push("New profile, no account");
      }
    } else {
      row.existingId = existing.id;
      row.name = existing.name;
      if (has("password") && get("password")) {
        row.warnings.push("Already on Waypoint, so the starting password is ignored.");
      }
    }

    const id = existing?.id;

    // Role. A blank cell means neither role.
    if (has("role")) {
      const raw = get("role").toLowerCase();
      const wanted: Role | null = ["admin", "administrator"].includes(raw)
        ? "admin"
        : ["super user", "superuser", "super"].includes(raw)
          ? "super"
          : ["", "none", "user", "member"].includes(raw)
            ? "none"
            : null;
      const current: Role = id ? roleOf(id, dir) : "none";
      if (wanted === null) {
        row.warnings.push(`"${get("role")}" isn't a role (Admin, Super user or blank), so the role is left as it is.`);
      } else if (wanted !== current) {
        if (id === dir.currentDesignerId) {
          row.warnings.push("An import doesn't change your own role.");
        } else {
          row.roles = { isAdmin: wanted === "admin", isSuperUser: wanted === "super" };
          row.changes.push(
            wanted === "none" ? `No longer ${current === "admin" ? "an admin" : "a super user"}` : `Role: ${ROLE_LABEL[wanted]}`,
          );
        }
      }
    }

    if (has("reviewer")) {
      const raw = get("reviewer").toLowerCase();
      const wanted = YES.includes(raw) ? true : NO.includes(raw) ? false : null;
      const current = id ? dir.reviewerIds.has(id) : false;
      if (wanted === null) {
        row.warnings.push(`Reviewer should be Yes or No, not "${get("reviewer")}", so it's left as it is.`);
      } else if (wanted !== current) {
        row.reviewer = wanted;
        row.changes.push(wanted ? "Reviewer" : "No longer a reviewer");
      }
    }

    if (has("location")) {
      const raw = get("location");
      const hub = dir.hubs.find((h) => sameText(h.name, raw));
      const current = existing?.hubId ?? "";
      if (raw && !hub) {
        row.warnings.push(`There's no location called "${raw}", so the location is left as it is.`);
      } else if ((hub?.id ?? "") !== current) {
        row.hubId = hub?.id ?? "";
        row.changes.push(hub ? `Location: ${hub.name}` : "Location cleared");
      }
    }

    if (has("teams")) {
      const wanted = new Set<string>();
      get("teams")
        .split(/[;|]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => {
          const team = dir.workspaces.find((w) => sameText(w.name, t));
          if (team) wanted.add(team.id);
          else row.warnings.push(`There's no team called "${t}", so it's ignored.`);
        });
      const current = new Set(id ? teamsOf(id, dir).map((w) => w.id) : []);
      row.addTeamIds = [...wanted].filter((t) => !current.has(t));
      row.removeTeamIds = [...current].filter((t) => !wanted.has(t));
      const names = (ids: string[]) =>
        ids.map((t) => dir.workspaces.find((w) => w.id === t)?.name ?? t).join(", ");
      if (row.addTeamIds.length) row.changes.push(`Added to ${names(row.addTeamIds)}`);
      if (row.removeTeamIds.length) row.changes.push(`Removed from ${names(row.removeTeamIds)}`);
    }

    if (existing) row.action = row.changes.length > 0 ? "update" : "unchanged";
    return row;
  });

  return { rows };
}
