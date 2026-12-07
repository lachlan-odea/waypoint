// The workflow engine: one trigger on /campaigns that runs the rules in
// /workflows (written by super users and admins in Settings; see workflows.ts for
// what a rule is). It runs here and not in the browser so that every way a
// campaign gets saved is covered, by the rules as they stand now.
//
// On each campaign save it does two things:
//   1. Moves the dates of projects earlier runs created, when their
//      milestone's date has moved.
//   2. For each milestone the save added, fires every enabled workflow that
//      matches: creates the project with its assignees and tasks, links it
//      to the campaign and tells the people given tasks.
//
// A run is recorded at /workflowRuns/{workflow__campaign__milestone}, made
// in the same transaction as the project. That document existing is what
// makes a workflow fire once per milestone however often the trigger is
// delivered. Linking the project writes to the campaign, which fires this
// trigger again; that save adds no milestone, so it does nothing.
//
// Removing a milestone does nothing here. The app asks whoever removes it
// whether to cancel the project it created.
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  addedMilestones,
  allMilestones,
  anyMilestoneMoved,
  buildProject,
  daysBetween,
  isIsoDate,
  runId,
  shiftProject,
  taskNotifications,
  workflowMatches,
  type MilestoneTypeDoc,
  type ShiftableProject,
  type WfCampaign,
  type WfMilestone,
  type WorkflowDoc,
  type WorkflowRunDoc,
} from "./workflows";

// initializeApp() runs in index.ts after this module has loaded, so the
// handle is fetched when first needed, not at import.
function db(): Firestore {
  return getFirestore();
}

async function designerNames(): Promise<Map<string, string>> {
  const snap = await db().collection("designers").get();
  return new Map(snap.docs.map((d) => [d.id, ((d.data() as { name?: string }).name ?? "").trim()]));
}

async function milestoneTypes(): Promise<MilestoneTypeDoc[]> {
  const snap = await db().collection("socialConfig").doc("default").get();
  return (snap.data() as { milestoneTypes?: MilestoneTypeDoc[] } | undefined)?.milestoneTypes ?? [];
}

async function recordError(w: WorkflowDoc, campaignId: string, m: WfMilestone, triggeredBy: string | undefined, error: string) {
  const ref = db().collection("workflowRuns").doc();
  const run: WorkflowRunDoc = {
    id: ref.id,
    workflowId: w.id ?? "",
    workflowName: w.name ?? "",
    campaignId,
    milestoneId: m.id ?? "",
    milestoneDate: m.date ?? "",
    projectIds: [],
    status: "error",
    error,
    ...(triggeredBy ? { triggeredBy } : {}),
    at: new Date().toISOString(),
  };
  await ref.set(run);
}

async function fire(
  w: WorkflowDoc,
  campaignId: string,
  milestone: WfMilestone,
  triggeredBy: string | undefined,
  designers: Map<string, string>,
): Promise<void> {
  const actions = (w.actions ?? []).filter((a) => a.kind === "createProject");
  if (actions.length === 0) return;
  const workspaces = await Promise.all(
    actions.map((a) => (a.workspaceId ? db().collection("workspaces").doc(a.workspaceId).get() : null)),
  );
  if (workspaces.some((s) => !s?.exists)) {
    throw new Error("The workflow's project has no team, or its team no longer exists.");
  }

  const campaignRef = db().collection("campaigns").doc(campaignId);
  const runRef = db().collection("workflowRuns").doc(runId(w.id ?? "", campaignId, milestone.id ?? ""));
  const now = new Date().toISOString();

  const projects = await db().runTransaction(async (tx) => {
    const [runSnap, campaignSnap] = await Promise.all([tx.get(runRef), tx.get(campaignRef)]);
    if (runSnap.exists) return [];
    // The campaign as it is now: the milestone may have gone, or moved,
    // since the save that started this.
    const campaign = campaignSnap.data() as WfCampaign | undefined;
    const current = allMilestones(campaign).find((m) => m.id === milestone.id);
    if (!campaign || !current || !isIsoDate(current.date)) return [];

    const built = actions.map((action) => {
      const ref = db().collection("projects").doc();
      return {
        ref,
        link: action.linkToCampaign !== false,
        data: buildProject(action, {
          workflow: w,
          campaignId,
          campaign,
          milestone: current,
          triggeredBy,
          isDesigner: (id) => designers.has(id),
          projectId: ref.id,
          now,
        }),
      };
    });
    built.forEach((p) => tx.set(p.ref, p.data));
    const run: WorkflowRunDoc = {
      id: runRef.id,
      workflowId: w.id ?? "",
      workflowName: w.name ?? "",
      campaignId,
      milestoneId: milestone.id ?? "",
      milestoneDate: current.date ?? "",
      projectIds: built.map((p) => p.ref.id),
      status: "done",
      ...(triggeredBy ? { triggeredBy } : {}),
      at: now,
    };
    tx.set(runRef, run);
    const linked = built.filter((p) => p.link).map((p) => p.ref.id);
    // No updatedBy change: the person who saved the campaign still did.
    if (linked.length > 0) tx.update(campaignRef, { projectIds: FieldValue.arrayUnion(...linked) });
    return built.map((p) => p.data);
  });

  // Assignees are emailed by notifyProjectMembers when the project lands.
  // The in-app task notifications are normally written by the browser of
  // whoever assigned the task, so here they're written for it.
  const fromName = (triggeredBy && designers.get(triggeredBy)) || `Workflow: ${w.name ?? ""}`.trim();
  const notes = projects.flatMap((p) => taskNotifications(p, fromName, triggeredBy, now));
  await Promise.all(notes.map((n) => db().collection("notifications").doc(String(n.id)).set(n)));
  if (projects.length > 0) {
    logger.info("Workflow fired", { workflowId: w.id, campaignId, milestoneId: milestone.id, projects: projects.length });
  }
}

// Projects follow their milestone: when its date moves, the project's due
// date and its open tasks' move by the same number of days.
async function shiftMoved(campaignId: string, updatedBy: string | undefined): Promise<void> {
  const [campaignSnap, runsSnap] = await Promise.all([
    db().collection("campaigns").doc(campaignId).get(),
    db().collection("workflowRuns").where("campaignId", "==", campaignId).get(),
  ]);
  const dates = new Map(allMilestones(campaignSnap.data() as WfCampaign | undefined).map((m) => [m.id, m.date]));
  for (const doc of runsSnap.docs) {
    const run = doc.data() as WorkflowRunDoc;
    const date = dates.get(run.milestoneId);
    if (run.status !== "done" || !isIsoDate(date) || date === run.milestoneDate) continue;
    try {
      await db().runTransaction(async (tx) => {
        const fresh = (await tx.get(doc.ref)).data() as WorkflowRunDoc | undefined;
        if (!fresh || fresh.milestoneDate === date) return;
        const days = daysBetween(fresh.milestoneDate, date);
        const refs = fresh.projectIds.map((id) => db().collection("projects").doc(id));
        const snaps = await Promise.all(refs.map((r) => tx.get(r)));
        snaps.forEach((snap, i) => {
          // Deleted, or made confidential and so moved out of /projects.
          if (!snap.exists) return;
          const patch = shiftProject(snap.data() as ShiftableProject, days);
          if (patch) tx.update(refs[i], { ...patch, ...(updatedBy ? { updatedBy } : {}) });
        });
        tx.update(doc.ref, { milestoneDate: date });
      });
    } catch (err) {
      logger.error("Couldn't move a workflow's project dates", { campaignId, runId: doc.id, err });
    }
  }
}

export const runCampaignWorkflows = onDocumentWritten(
  { document: "campaigns/{campaignId}", region: "us-central1" },
  async (event) => {
    const after = event.data?.after.data() as WfCampaign | undefined;
    if (!after) return;
    const before = event.data?.before.data() as WfCampaign | undefined;
    const campaignId = event.params.campaignId;

    if (anyMilestoneMoved(before, after)) await shiftMoved(campaignId, after.updatedBy);

    const added = addedMilestones(before, after);
    if (added.length === 0) return;
    const snap = await db().collection("workflows").where("enabled", "==", true).get();
    if (snap.empty) return;
    const workflows = snap.docs.map((d) => ({ ...(d.data() as WorkflowDoc), id: d.id }));
    const types = await milestoneTypes();
    const matches = added.flatMap((m) =>
      workflows.filter((w) => workflowMatches(w, after, m, types)).map((w) => ({ w, m })),
    );
    if (matches.length === 0) return;

    const designers = await designerNames();
    for (const { w, m } of matches) {
      try {
        await fire(w, campaignId, m, after.updatedBy, designers);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error("Workflow failed", { workflowId: w.id, campaignId, milestoneId: m.id, message });
        await recordError(w, campaignId, m, after.updatedBy, message).catch(() => undefined);
      }
    }
  },
);
