// Team leave for the Executive calendar, copied from the team's leave
// plan in Teams (a Planner tab on a channel).
//
// Waypoint has no sign-in to Microsoft 365 that can read Planner, so the
// plan comes to it: a scheduled Power Automate flow lists the plan's
// tasks and posts them here, as it does for createProject. Each call
// carries the whole plan and replaces every planner-sourced entry in
// /teamLeave with it, so a task moved or deleted in Teams follows on the
// next run. Leave added by hand in Waypoint (source "manual") is never
// touched.
//
// The body is { tasks, people? }. A task is taken as Planner's own shape,
// so the flow can pass "List tasks" straight through:
//
//   id             the task id
//   title          "Annual leave", "Sam – leave", whatever the plan uses
//   startDateTime  first day away   (or `start`)
//   dueDateTime    last day away    (or `end`)
//   _assignments   [{ userId }]     (or `assignments` keyed by user id,
//                                    or `assigneeIds`: string[])
//
// `people` is optional: { "<user id>": { name, email? } }, from "Get user
// profile" in the flow, to turn assignee ids into names. Without it, the
// entry is named after a Waypoint person whose name appears in the title,
// and failing that after the title itself. A task with one date is a
// single day; a task with none is skipped.

import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

// The same shared secret createProject checks (index.ts).
const INGEST_SECRET = defineSecret("WAYPOINT_INGEST_SECRET");

type IncomingTask = {
  id?: string;
  title?: string;
  start?: string;
  end?: string;
  startDateTime?: string | null;
  dueDateTime?: string | null;
  assigneeIds?: string[];
  _assignments?: { userId?: string }[];
  assignments?: Record<string, unknown>;
};

type IncomingPerson = { name?: string; email?: string };

type IncomingBody = {
  tasks?: IncomingTask[];
  people?: Record<string, IncomingPerson>;
};

type DesignerLite = { id: string; name: string; email: string };

export type LeaveEntry = {
  name: string;
  designerId?: string;
  start: string;
  end: string;
  note?: string;
  source: "planner";
  plannerTaskId: string;
};

// Planner stores a date as a UTC instant on that day, so the date part is
// the day meant.
function dayOf(value: string | null | undefined): string {
  const day = (value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}

function assigneeIds(t: IncomingTask): string[] {
  if (Array.isArray(t.assigneeIds)) return t.assigneeIds.filter((x) => typeof x === "string" && x);
  if (Array.isArray(t._assignments)) {
    return t._assignments.map((a) => a?.userId ?? "").filter(Boolean);
  }
  if (t.assignments && typeof t.assignments === "object") return Object.keys(t.assignments);
  return [];
}

// Firestore document ids can't hold a slash; Planner ids don't, but the
// payload is whatever the flow sends.
function safeId(s: string): string {
  return s.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120);
}

// Turn the plan's tasks into leave entries, keyed by the document id each
// is stored under. Pure, so it can be reasoned about without Firestore.
export function leaveFromTasks(
  tasks: IncomingTask[],
  people: Record<string, IncomingPerson>,
  designers: DesignerLite[],
): Map<string, LeaveEntry> {
  const byEmail = new Map(designers.filter((d) => d.email).map((d) => [d.email.toLowerCase(), d]));
  const byName = new Map(designers.filter((d) => d.name).map((d) => [d.name.toLowerCase(), d]));
  // Longest names first, so "Sam Lee" isn't claimed by a "Sam".
  const namesLongestFirst = [...byName.keys()].sort((a, b) => b.length - a.length);
  const out = new Map<string, LeaveEntry>();

  for (const t of tasks) {
    const taskId = (t.id ?? "").trim();
    const title = (t.title ?? "").trim();
    if (!taskId) continue;
    const first = dayOf(t.start ?? t.startDateTime);
    const last = dayOf(t.end ?? t.dueDateTime);
    if (!first && !last) continue;
    let start = first || last;
    let end = last || first;
    if (end < start) [start, end] = [end, start];
    const base = { start, end, source: "planner" as const, plannerTaskId: taskId };

    const named = assigneeIds(t)
      .map((id) => people[id])
      .filter((p): p is IncomingPerson => Boolean(p && (p.name || p.email)));

    if (named.length > 0) {
      named.forEach((p, i) => {
        const designer =
          (p.email && byEmail.get(p.email.toLowerCase())) || (p.name && byName.get(p.name.toLowerCase())) || undefined;
        out.set(safeId(`planner-${taskId}-${i}`), {
          ...base,
          name: designer?.name ?? p.name ?? p.email ?? title,
          ...(designer ? { designerId: designer.id } : {}),
          ...(title ? { note: title.slice(0, 120) } : {}),
        });
      });
      continue;
    }

    // Nobody we can name is assigned: look for a Waypoint person in the
    // title, and fall back to the title as written.
    const lower = title.toLowerCase();
    const hit = namesLongestFirst.find((n) => lower.includes(n));
    const designer = hit ? byName.get(hit) : undefined;
    if (!designer && !title) continue;
    out.set(safeId(`planner-${taskId}`), {
      ...base,
      name: designer?.name ?? title.slice(0, 60),
      ...(designer ? { designerId: designer.id, note: title.slice(0, 120) } : {}),
    });
  }
  return out;
}

export const syncTeamLeave = onRequest(
  {
    region: "us-central1",
    secrets: [INGEST_SECRET],
    cors: false,
    // Power Automate calls without a Google identity; the header is the gate.
    invoker: "public",
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "POST only" });
      return;
    }
    const provided = req.header("X-Waypoint-Secret");
    if (!provided || provided !== INGEST_SECRET.value()) {
      res.status(401).json({ error: "Bad or missing X-Waypoint-Secret header" });
      return;
    }
    const body = (req.body ?? {}) as IncomingBody;
    if (!Array.isArray(body.tasks)) {
      res.status(400).json({ error: "tasks must be an array of Planner tasks" });
      return;
    }
    if (body.tasks.length > 2000) {
      res.status(400).json({ error: "Too many tasks (2000 at most)" });
      return;
    }

    const db = getFirestore();
    const designersSnap = await db.collection("designers").get();
    const designers: DesignerLite[] = designersSnap.docs.map((d) => ({
      id: d.id,
      name: String(d.get("name") ?? "").trim(),
      email: String(d.get("email") ?? "").trim(),
    }));

    const wanted = leaveFromTasks(body.tasks, body.people ?? {}, designers);
    const existing = await db.collection("teamLeave").where("source", "==", "planner").get();
    const now = new Date().toISOString();

    // Firestore batches hold 500 writes.
    const writes: ((b: FirebaseFirestore.WriteBatch) => void)[] = [];
    let removed = 0;
    for (const doc of existing.docs) {
      if (!wanted.has(doc.id)) {
        writes.push((b) => b.delete(doc.ref));
        removed++;
      }
    }
    const createdAtById = new Map(existing.docs.map((d) => [d.id, String(d.get("createdAt") ?? now)]));
    for (const [id, entry] of wanted) {
      const ref = db.collection("teamLeave").doc(id);
      writes.push((b) => b.set(ref, { ...entry, createdAt: createdAtById.get(id) ?? now, syncedAt: now }));
    }
    for (let i = 0; i < writes.length; i += 450) {
      const batch = db.batch();
      writes.slice(i, i + 450).forEach((w) => w(batch));
      await batch.commit();
    }

    logger.info("Team leave synced from Planner", {
      tasks: body.tasks.length,
      written: wanted.size,
      removed,
    });
    res.status(200).json({
      ok: true,
      tasks: body.tasks.length,
      written: wanted.size,
      removed,
      skipped: body.tasks.length - new Set([...wanted.values()].map((e) => e.plannerTaskId)).size,
    });
  },
);
