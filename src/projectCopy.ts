import { createContext, useContext } from "react";
import type { Project } from "./types";

// A copy of a project under a new id, as a starting point or for testing:
// "(copy)" after the title, fresh ids on its tasks and file links, and
// nothing that ties it to the original's history or to anything outside
// Waypoint:
//
//   - nobody assigned, to the project or to its tasks, so the copy doesn't
//     email anyone or land on anyone's desk until someone is put on it;
//   - no comments, reviewers or review decisions: nobody has been asked to
//     look at the copy;
//   - not archived, so it lands on the board;
//   - not pushed to Basecamp (that would create a second Basecamp project),
//     and no workflow link (its dates would follow the original's campaign
//     milestone, and removing that milestone would offer to cancel it).
//
// It stays confidential if the original is, so a copy never shows a
// confidential project to people who couldn't see the original. A
// confidential project is only visible to its assignees and admins, and
// Firestore refuses to create one its writer couldn't see, so that copy is
// assigned to `by`, whoever made it, rather than to nobody. Campaigns and
// social posts point at the original by id and are left alone.
export function duplicateProject(p: Project, by?: string): Project {
  const id = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const copy: Project = {
    ...p,
    id: `p-${Date.now()}`,
    title: `${p.title || "Untitled project"} (copy)`,
    assigneeIds: p.confidential && by ? [by] : [],
    milestones: p.milestones.map((m) => {
      const rest = { ...m, id: id("ms") };
      delete rest.assigneeId;
      return rest;
    }),
    comments: [],
    createdAt: new Date().toISOString(),
    source: "manual",
  };
  if (p.files) copy.files = p.files.map((f) => ({ ...f, id: id("f") }));
  delete copy.reviewerIds;
  delete copy.reviews;
  delete copy.archived;
  delete copy.syncToBasecamp;
  delete copy.workflow;
  delete copy.movedAt;
  delete copy.updatedBy;
  return copy;
}

// The colours a card can be given from its right-click menu. Steps of the
// CargoWise palette, the same ones Big Rocks use.
export const CARD_COLORS: { name: string; value: string }[] = [
  { name: "Cobalt", value: "#371ee1" },
  { name: "Violet", value: "#6a5cd8" },
  { name: "Navy", value: "#1d1765" },
  { name: "Sky", value: "#2f6fb0" },
  { name: "Teal", value: "#244349" },
  { name: "Pine", value: "#1f7a4d" },
  { name: "Olive", value: "#6b7a12" },
  { name: "Rust", value: "#b4501f" },
  { name: "Cherry", value: "#a3294d" },
  { name: "Rose", value: "#c2335f" },
];

// A stored card colour, if it's one a stylesheet can safely take.
export function cardColor(p: Pick<Project, "cardColor">): string | undefined {
  return p.cardColor && /^#[0-9a-f]{6}$/i.test(p.cardColor) ? p.cardColor : undefined;
}

// What a project card's right-click menu can do, beyond opening the
// project. App provides it once, so every card (boards, My work, a
// campaign's or event's projects) gets the same menu without each list
// passing handlers down. Without a provider a card has no menu and the
// browser's own shows instead.
export type ProjectCardActions = {
  openTasks: (projectId: string) => void;
  // Undefined takes the colour off.
  setColor: (projectId: string, color: string | undefined) => void;
  duplicate: (projectId: string) => void;
  setArchived: (projectId: string, archived: boolean) => void;
  remove: (projectId: string) => void;
  // A short message in the app's toast.
  notify: (message: string) => void;
};

export const ProjectCardActionsContext = createContext<ProjectCardActions | null>(null);

export function useProjectCardActions(): ProjectCardActions | null {
  return useContext(ProjectCardActionsContext);
}
