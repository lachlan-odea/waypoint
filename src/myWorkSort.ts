import type { Campaign, Designer, Project, Workspace } from "./types";
import { PROJECT_STATUSES } from "./constants";

// Ordering for My work on My Desk: the grid's sort menu and hand-dragged
// order, and the list's sortable column headers. Both are per-browser
// preferences, like the layout choice.

const PRIORITY_RANK: Record<string, number> = { Urgent: 0, High: 1, Normal: 2, Low: 3 };

// ── Grid ────────────────────────────────────────────────────────────────

// "importance" is the order App hands over (high priority first); "custom"
// is the order the person dragged the cards into.
export type GridSort = "importance" | "due" | "title" | "custom";

export const GRID_SORTS: { value: GridSort; label: string }[] = [
  { value: "importance", label: "Importance" },
  { value: "due", label: "Due date" },
  { value: "title", label: "Name" },
  { value: "custom", label: "My order" },
];

const GRID_SORT_KEY = "waypoint.board.myWorkGridSort";
const GRID_ORDER_KEY = "waypoint.board.myWorkGridOrder";

export function loadGridSort(): GridSort {
  try {
    const saved = localStorage.getItem(GRID_SORT_KEY);
    return GRID_SORTS.some((s) => s.value === saved) ? (saved as GridSort) : "importance";
  } catch {
    return "importance";
  }
}

export function saveGridSort(sort: GridSort): void {
  try {
    localStorage.setItem(GRID_SORT_KEY, sort);
  } catch {
    // per-browser preference only
  }
}

export function loadGridOrder(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(GRID_ORDER_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function saveGridOrder(order: string[]): void {
  try {
    localStorage.setItem(GRID_ORDER_KEY, JSON.stringify(order));
  } catch {
    // per-browser preference only
  }
}

// `projects` arrives in importance order. Under "custom", the cards the
// person has placed come first in their order; anything newer follows in
// importance order, so a new project is never lost in the middle.
export function sortGrid(projects: Project[], sort: GridSort, order: string[]): Project[] {
  if (sort === "importance") return projects;
  const list = projects.slice();
  if (sort === "due") {
    // Soonest first; undated work goes last.
    return list.sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  }
  if (sort === "title") {
    return list.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  }
  const at = new Map(order.map((id, i) => [id, i]));
  // Array.prototype.sort is stable, so unplaced cards keep importance order.
  return list.sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity));
}

// ── List ────────────────────────────────────────────────────────────────

export type ListColumn =
  | "priority"
  | "title"
  | "team"
  | "brand"
  | "status"
  | "due"
  | "tasks"
  | "next"
  | "with"
  | "campaigns";

export const LIST_COLUMNS: { id: ListColumn; label: string }[] = [
  { id: "priority", label: "Priority" },
  { id: "title", label: "Project" },
  { id: "team", label: "Team" },
  { id: "brand", label: "Brand" },
  { id: "status", label: "Status" },
  { id: "due", label: "Due" },
  { id: "tasks", label: "Tasks" },
  { id: "next", label: "Next" },
  { id: "with", label: "With" },
  { id: "campaigns", label: "Campaigns" },
];

export type ListSort = { column: ListColumn; dir: "asc" | "desc" };

const LIST_SORT_KEY = "waypoint.board.myWorkListSort";

export function loadListSort(): ListSort | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LIST_SORT_KEY) ?? "null") as Partial<ListSort> | null;
    if (!saved || !LIST_COLUMNS.some((c) => c.id === saved.column)) return null;
    return { column: saved.column as ListColumn, dir: saved.dir === "desc" ? "desc" : "asc" };
  } catch {
    return null;
  }
}

export function saveListSort(sort: ListSort | null): void {
  try {
    if (sort) localStorage.setItem(LIST_SORT_KEY, JSON.stringify(sort));
    else localStorage.removeItem(LIST_SORT_KEY);
  } catch {
    // per-browser preference only
  }
}

// A header click: ascending, then descending, then back to the order the
// list arrives in.
export function nextListSort(current: ListSort | null, column: ListColumn): ListSort | null {
  if (current?.column !== column) return { column, dir: "asc" };
  return current.dir === "asc" ? { column, dir: "desc" } : null;
}

type ListContext = {
  designers: Designer[];
  workspaces: Workspace[];
  campaignsByProject: Map<string, Campaign[]>;
};

// What a column sorts by: a number, or text. Null is "nothing to sort by"
// (no due date, no tasks…), which always goes to the bottom whichever way
// the column is sorted.
function sortValue(p: Project, column: ListColumn, ctx: ListContext): number | string | null {
  switch (column) {
    case "priority":
      return PRIORITY_RANK[p.priority] ?? 99;
    case "title":
      return p.title || null;
    case "team":
      return ctx.workspaces.find((w) => w.id === p.workspaceId)?.name ?? p.workspaceId;
    case "brand":
      return p.brand || null;
    case "status":
      return PROJECT_STATUSES.findIndex((s) => s.value === (p.status ?? "active"));
    case "due":
      return p.dueDate || null;
    case "tasks":
      // Share of tasks done, least finished first.
      return p.milestones.length ? p.milestones.filter((m) => m.done).length / p.milestones.length : null;
    case "next":
      return p.milestones.find((m) => !m.done)?.label || null;
    case "with": {
      const names = p.assigneeIds.map((id) => ctx.designers.find((d) => d.id === id)?.name).filter(Boolean);
      return names.length ? names.join(", ") : null;
    }
    case "campaigns":
      return ctx.campaignsByProject.get(p.id)?.[0]?.name ?? null;
  }
}

export function sortList(projects: Project[], sort: ListSort | null, ctx: ListContext): Project[] {
  if (!sort) return projects;
  const sign = sort.dir === "asc" ? 1 : -1;
  return projects
    .map((p) => ({ p, v: sortValue(p, sort.column, ctx) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1;
      if (typeof a.v === "number" && typeof b.v === "number") return sign * (a.v - b.v);
      return sign * String(a.v).localeCompare(String(b.v), undefined, { sensitivity: "base", numeric: true });
    })
    .map((x) => x.p);
}
