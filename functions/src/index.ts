import { onRequest } from "firebase-functions/v2/https";
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { MAIL_SECRETS, sendMail } from "./graphMail";
import { isAdminDoc } from "./linkedin";
import { joinWords, renderEmail, type EmailContent } from "./emailTemplate";
import {
  campaignAdditions,
  dateWithCountdown,
  describeCampaignDates,
  describeContentTypes,
  describeEventDates,
  describeMilestones,
  describePresence,
  describeReview,
  eventLeadAdditions,
  EVENT_STATUS_LABELS,
  formatDate,
  normaliseName,
  projectAdditions,
  PROJECT_STATUS_LABELS,
  reviewDecisionsMade,
  reviewReRequests,
  upcomingMilestones,
  WEBINAR_SECTION_TITLES,
  type Additions,
  type CampaignDoc,
  type EventDoc,
  type ProjectDoc,
} from "./membership";
import {
  attentionFlags,
  audienceLabel,
  dateLabel,
  deliverableLabel,
  formatRequestDateShort,
  LIVE_EVENTS_TEAM_EMAIL,
  parseSubmission,
  publishLabel,
  setupSummary,
  timeLabel,
  whereLabel,
  type LiveEventIntakeDoc,
  type LiveEventRequestDoc,
} from "./liveEventRequest";

initializeApp();
const db = getFirestore();

// Shared secret that Power Automate (or any other client) must include in the
// X-Waypoint-Secret header. Set via: firebase functions:secrets:set WAYPOINT_INGEST_SECRET
const INGEST_SECRET = defineSecret("WAYPOINT_INGEST_SECRET");

const ALLOWED_PRIORITIES = ["Urgent", "High", "Normal", "Low"] as const;
type Priority = (typeof ALLOWED_PRIORITIES)[number];

// The seeded teams (SEED_WORKSPACES in src/constants.ts), accepted without
// a lookup. Boards added from Settings are checked against /workspaces.
const ALLOWED_WORKSPACE_IDS = ["design", "video", "marketing", "comms", "events"];
const DEFAULT_WORKSPACE_ID = "design";

type IncomingBody = {
  title?: string;
  overview?: string;
  client?: string;
  brand?: string;
  contentType?: string;
  briefUrl?: string;
  dueDate?: string;
  priority?: string;
  workspaceId?: string;
  assigneeId?: string;
};

// HTTP endpoint that creates a Waypoint project from a JSON payload.
// Intended for Power Automate flows triggered from Teams messages, but it's
// generic enough for any HTTP client.
export const createProject = onRequest(
  {
    region: "us-central1",
    secrets: [INGEST_SECRET],
    cors: false,
    // Allow unauthenticated HTTPS invocations — Power Automate (or any HTTP
    // client) calls us without a Google identity. The function still gates
    // on the X-Waypoint-Secret header below.
    invoker: "public",
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "POST only" });
      return;
    }

    // Constant-time-ish secret compare. The header value comes from Power
    // Automate's flow definition (or whatever client is calling us).
    const provided = req.header("X-Waypoint-Secret");
    if (!provided || provided !== INGEST_SECRET.value()) {
      res.status(401).json({ error: "Bad or missing X-Waypoint-Secret header" });
      return;
    }

    const body = (req.body ?? {}) as IncomingBody;
    const title = (body.title ?? "").trim();
    if (!title) {
      res.status(400).json({ error: "title is required" });
      return;
    }

    // A seeded team, or one an admin added from Settings → Team boards:
    // those exist only in /workspaces, so look there.
    const requested = typeof body.workspaceId === "string" ? body.workspaceId.trim() : "";
    const knownWorkspace =
      !!requested &&
      !requested.includes("/") &&
      (ALLOWED_WORKSPACE_IDS.includes(requested) ||
        (await db.collection("workspaces").doc(requested).get()).exists);
    const workspaceId = knownWorkspace ? requested : DEFAULT_WORKSPACE_ID;

    const priority: Priority = ALLOWED_PRIORITIES.includes(
      body.priority as Priority,
    )
      ? (body.priority as Priority)
      : "Normal";

    const now = new Date().toISOString();
    const id = `p-${Date.now()}`;

    const project = {
      id,
      workspaceId,
      title,
      overview: (body.overview ?? "").trim(),
      client: (body.client ?? "").trim(),
      brand: (body.brand ?? "").trim(),
      contentType: (body.contentType ?? "").trim(),
      briefUrl: (body.briefUrl ?? "").trim(),
      dueDate: (body.dueDate ?? "").trim(),
      priority,
      assigneeIds: body.assigneeId ? [body.assigneeId] : [],
      milestones: [],
      comments: [],
      createdAt: now,
      source: "teams" as const,
    };

    try {
      await db.collection("projects").doc(id).set(project);
      res.status(200).json({ ok: true, id });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Firestore write failed: ${message}` });
    }
  },
);

// ── Membership emails ──────────────────────────────────────────────────
// The same trigger emails a project's review as it moves: a reviewer's
// decision (approved, or needs work) goes to the assignees, and a request to
// look again goes to the reviewers asked (emailReviewChanges).
//
// Whenever someone is added to a project (assigned or asked to review), a
// campaign (made the owner), a webinar (lead, a role on the team or a
// section's owner) or an event (named as the marketing or sales lead), they
// get one email saying so, sent through Microsoft Graph as the Entra app
// (graphMail.ts). Whoever made the change is never emailed about it: the
// client stamps `updatedBy` on every save (setProject / setCampaign /
// setEvent in src/firestore.ts), and that id is dropped from the list.
// Anyone can turn these off from My Desk → Notifications, which sets
// `emailAlerts: false` on their designer doc.
//
// Idempotency note: a Firestore retry could double-fire and produce a
// duplicate email. Acceptable for low volume; revisit with an
// idempotency-key store if duplicates become a problem.

// Public URL of the deployed Waypoint app, for the button in each email.
// Update if the hosting path ever changes.
const WAYPOINT_APP_URL = "https://lachlan-odea.github.io/waypoint/";

type DesignerDoc = {
  id?: string;
  name?: string;
  email?: string;
  // false when they've turned membership emails off; missing means on.
  emailAlerts?: boolean;
  // Admins review the suggestions sent from Settings and decide access
  // requests, so each new one is emailed to them (notifySuggestion,
  // notifyAccessRequest). isAdmin is missing on a profile last saved
  // before the 3.28.0 rename, when the role lived in isSuperUser; both
  // are read through isAdminDoc (./linkedin).
  isAdmin?: boolean;
  isSuperUser?: boolean;
};

async function allDesigners(): Promise<Map<string, DesignerDoc>> {
  const snap = await db.collection("designers").get();
  return new Map(snap.docs.map((d) => [d.id, { ...(d.data() as DesignerDoc), id: d.id }]));
}

async function workspaceName(id: string): Promise<string> {
  const snap = await db.collection("workspaces").doc(id).get();
  const name = snap.exists ? ((snap.data() as { name?: string }).name ?? "") : "";
  return name || id;
}

function firstNameOf(d: DesignerDoc): string {
  return (d.name ?? "").trim().split(/\s+/)[0] || "there";
}

// "Alice added you to the project "X" on Waypoint as an assignee." With
// several reasons the sentence ends in a colon and the template lists them.
function introFor(actor: string | null, what: string, reasons: string[]): string {
  const lead = actor
    ? `${actor} added you to ${what} on Waypoint`
    : `you've been added to ${what} on Waypoint`;
  return reasons.length === 1 ? `${lead} ${reasons[0]}.` : `${lead}:`;
}

type ComposeContext = {
  reasons: string[];
  // Who made the change, by name, or null when unknown.
  actor: string | null;
  recipientId: string;
  // A designer's display name, or "" when unknown.
  nameOf: (id: string | undefined) => string;
};

type Composed = { subject: string; content: EmailContent };

// Email each newly added person, except whoever made the change and anyone
// who has turned email alerts off. One failure is logged and doesn't stop
// the others.
async function emailAdditions(
  additions: Additions,
  updatedBy: string | undefined,
  compose: (ctx: ComposeContext) => Composed,
): Promise<void> {
  if (updatedBy) additions.delete(updatedBy);
  if (additions.size === 0) return;
  const designers = await allDesigners();
  const nameOf = (id: string | undefined): string =>
    (id && designers.get(id)?.name?.trim()) || "";
  const actor = nameOf(updatedBy) || null;
  for (const [id, reasons] of additions) {
    const d = designers.get(id);
    if (!d?.email || d.emailAlerts === false) continue;
    const { subject, content } = compose({ reasons, actor, recipientId: id, nameOf });
    try {
      await sendMail({
        to: [d.email],
        subject,
        html: renderEmail(firstNameOf(d), content),
      });
    } catch (err) {
      logger.error("Membership email not sent", { to: d.email, subject, error: String(err) });
    }
  }
}

function namesExcept(ids: string[] | undefined, except: string, nameOf: ComposeContext["nameOf"]): string {
  return joinWords((ids ?? []).filter((id) => id !== except).map(nameOf).filter(Boolean));
}

function count(n: number, singular: string, plural = `${singular}s`): string {
  return n === 0 ? "" : `${n} ${n === 1 ? singular : plural}`;
}

// A project's review moving on. Each decision is emailed to everyone
// assigned to the project bar the reviewer who made it; a request to look
// again is emailed to the reviewers asked. As with membership emails,
// whoever saved the change and anyone with email alerts off are skipped.
async function emailReviewChanges(args: {
  after: ProjectDoc;
  decisions: ReturnType<typeof reviewDecisionsMade>;
  askedAgain: string[];
  title: string;
  kicker: string;
  url: string;
}): Promise<void> {
  const { after, decisions, askedAgain, title, kicker, url } = args;
  const rows = (recipientId: string, nameOf: ComposeContext["nameOf"]): EmailContent["rows"] => [
    ["Review", describeReview(after)],
    ["Client", after.client ?? ""],
    ["Priority", after.priority ?? ""],
    ["Due", dateWithCountdown(after.dueDate)],
    ["Also assigned", namesExcept(after.assigneeIds, recipientId, nameOf)],
    ["Reviewers", namesExcept(after.reviewerIds, recipientId, nameOf)],
  ];

  for (const decision of decisions) {
    const to: Additions = new Map(
      (after.assigneeIds ?? [])
        .filter((id) => id && id !== decision.reviewerId)
        .map((id) => [id, []] as [string, string[]]),
    );
    await emailAdditions(to, after.updatedBy, ({ recipientId, nameOf }) => {
      const reviewer = nameOf(decision.reviewerId) || "A reviewer";
      const heading = decision.approved ? `"${title}" is approved` : `"${title}" needs work`;
      return {
        subject: `[Waypoint] ${heading}`,
        content: {
          kicker,
          heading,
          intro: decision.approved
            ? `${reviewer} reviewed the project "${title}" on Waypoint and approved it.`
            : `${reviewer} reviewed the project "${title}" on Waypoint and says it needs work. Once the changes are made, ask for another review from the project's page.`,
          rows: rows(recipientId, nameOf),
          about: decision.note ? { title: `${reviewer}'s note`, text: decision.note } : undefined,
          ctaLabel: "Open in Waypoint",
          ctaUrl: url,
        },
      };
    });
  }

  if (askedAgain.length > 0) {
    const to: Additions = new Map(askedAgain.map((id) => [id, []] as [string, string[]]));
    await emailAdditions(to, after.updatedBy, ({ actor, recipientId, nameOf }) => {
      const heading = `Please review "${title}" again`;
      return {
        subject: `[Waypoint] ${heading}`,
        content: {
          kicker,
          heading,
          intro: actor
            ? `${actor} has asked you to take another look at the project "${title}" on Waypoint.`
            : `you've been asked to take another look at the project "${title}" on Waypoint.`,
          rows: rows(recipientId, nameOf),
          about: after.overview ? { title: "Overview", text: after.overview } : undefined,
          links: after.briefUrl ? [{ label: "Open the brief", url: after.briefUrl }] : [],
          ctaLabel: "Review in Waypoint",
          ctaUrl: url,
        },
      };
    });
  }
}

// One trigger per project collection: /projects, and /confidentialProjects
// for confidential Comms projects (see firestore.rules).
function projectMembersTrigger(collection: "projects" | "confidentialProjects") {
  const confidential = collection === "confidentialProjects";
  return onDocumentWritten(
  {
    document: `${collection}/{projectId}`,
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const after = event.data?.after.data() as ProjectDoc | undefined;
    if (!after) return; // Deleted: nothing to say.
    const before = event.data?.before.data() as ProjectDoc | undefined;
    // Marking a project confidential (or not) moves it between the two
    // collections, which looks like a brand-new project here. Nobody was
    // added, so stay quiet.
    if (!before && after.movedAt) return;
    // Reviewers can't open a confidential project, so they're not told about
    // one: only newly added assignees are.
    const additions = projectAdditions(
      before,
      confidential ? { ...after, reviewerIds: before?.reviewerIds ?? [] } : after,
    );
    const decisions = reviewDecisionsMade(before, after);
    // Like a first request, a request to look again isn't sent about a
    // confidential project.
    const askedAgain = confidential ? [] : reviewReRequests(before, after);
    if (additions.size === 0 && decisions.length === 0 && askedAgain.length === 0) return;

    const projectId = event.params.projectId;
    const title = (after.title ?? "").trim() || "a project";
    const team = after.workspaceId ? await workspaceName(after.workspaceId) : "";
    // ?project= is the deep link App.tsx already handles: it switches to the
    // project's team before opening the page.
    const url = `${WAYPOINT_APP_URL}?project=${encodeURIComponent(projectId)}`;
    const kicker = confidential
      ? `Confidential ${team || ""}${team ? " project" : "project"}`
      : `${team || "Project"}${team ? " project" : ""}`;

    await emailReviewChanges({ after, decisions, askedAgain, title, kicker, url });
    if (additions.size === 0) return;

    await emailAdditions(additions, after.updatedBy, ({ reasons, actor, recipientId, nameOf }) => {
      const reviewOnly = reasons.length === 1 && reasons[0] === "as a reviewer";
      const heading = reviewOnly
        ? `Please review "${title}"`
        : `You've been added to "${title}"`;
      return {
        subject: `[Waypoint] ${heading}`,
        content: {
          kicker,
          heading,
          intro: introFor(actor, `the project "${title}"`, reasons),
          reasons,
          rows: [
            ["Client", after.client ?? ""],
            ["Brand", after.brand ?? ""],
            ["Content", describeContentTypes(after)],
            ["Priority", after.priority ?? ""],
            ["Status", PROJECT_STATUS_LABELS[after.status ?? ""] ?? (after.status ? after.status : "Active")],
            ["Due", dateWithCountdown(after.dueDate)],
            ["Also assigned", namesExcept(after.assigneeIds, recipientId, nameOf)],
            ["Reviewers", namesExcept(after.reviewerIds, recipientId, nameOf)],
            ["Milestones", describeMilestones(after)],
          ],
          about: after.overview ? { title: "Overview", text: after.overview } : undefined,
          links: after.briefUrl ? [{ label: "Open the brief", url: after.briefUrl }] : [],
          ctaLabel: "Open in Waypoint",
          ctaUrl: url,
        },
      };
    });
  },
  );
}

export const notifyProjectMembers = projectMembersTrigger("projects");
export const notifyConfidentialProjectMembers = projectMembersTrigger("confidentialProjects");

// Keep in step with TYPES / DELIVERY_OPTS in src/webinarKit.ts.
const WEBINAR_TYPE_LABELS: Record<string, string> = {
  tl: "Thought Leadership",
  pdd: "Product Deep Dive",
  mpu: "Market Update",
};

function capitalise(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export const notifyCampaignMembers = onDocumentWritten(
  {
    document: "campaigns/{campaignId}",
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const after = event.data?.after.data() as CampaignDoc | undefined;
    if (!after) return;
    const before = event.data?.before.data() as CampaignDoc | undefined;
    const additions = campaignAdditions(before, after);
    if (additions.size === 0) return;

    const campaignId = event.params.campaignId;
    const name = (after.name ?? "").trim() || "a campaign";
    const url = `${WAYPOINT_APP_URL}#campaign/${encodeURIComponent(campaignId)}/overview`;
    const kit = after.webinar;

    await emailAdditions(additions, after.updatedBy, ({ reasons, actor, recipientId, nameOf }) => {
      if (kit) {
        const title = (kit.ft || kit.wt || "").trim();
        const mySections = Object.entries(kit.sec ?? {})
          .filter(([, s]) => s?.who === recipientId)
          .map(([k, s]) => {
            const label = WEBINAR_SECTION_TITLES[k] ?? k;
            return s?.due ? `${label}, due ${formatDate(s.due)}` : label;
          });
        return {
          subject: `[Waypoint] You've been added to the webinar "${name}"`,
          content: {
            kicker: "Webinar",
            heading: `You've been added to "${name}"`,
            intro: introFor(actor, `the webinar "${name}"`, reasons),
            reasons,
            rows: [
              ["Title", title && title !== name ? title : ""],
              ["Series type", WEBINAR_TYPE_LABELS[kit.type ?? ""] ?? kit.type ?? ""],
              ["Delivery", kit.delivery === "prerecorded" ? "Pre-recorded" : kit.delivery === "live" ? "Live" : ""],
              ["Go-live", dateWithCountdown(kit.goLive)],
              ["Recording", kit.delivery === "prerecorded" ? dateWithCountdown(kit.recordDate) : ""],
              ["Sessions", kit.sessions ?? ""],
              ["Duration", kit.duration ?? ""],
              ["Stage", capitalise(kit.stage ?? "")],
              ["Brand", after.brand ?? ""],
              ["Lead", nameOf(kit.lead)],
            ],
            about: after.description ? { title: "About", text: after.description } : undefined,
            list: mySections.length > 0 ? { title: "Sections you own", items: mySections } : undefined,
            ctaLabel: "Open the webinar",
            ctaUrl: url,
          },
        };
      }
      const projects = (after.projectIds ?? []).length;
      return {
        subject: `[Waypoint] You now own the campaign "${name}"`,
        content: {
          kicker: "Campaign",
          heading: `You now own "${name}"`,
          intro: introFor(actor, `the campaign "${name}"`, reasons),
          reasons,
          rows: [
            ["Brand", after.brand ?? ""],
            ["Type", after.category ?? ""],
            ["Runs", describeCampaignDates(after)],
            ["Milestones", count((after.milestones ?? []).length, "milestone")],
            ["Projects", count(projects, "contributing project")],
          ],
          about: after.description ? { title: "About", text: after.description } : undefined,
          list: { title: "Next milestones", items: upcomingMilestones(after) },
          ctaLabel: "Open the campaign",
          ctaUrl: url,
        },
      };
    });
  },
);

export const notifyEventLeads = onDocumentWritten(
  {
    document: "events/{eventId}",
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const after = event.data?.after.data() as EventDoc | undefined;
    if (!after) return;
    const before = event.data?.before.data() as EventDoc | undefined;
    const named = eventLeadAdditions(before, after);
    if (named.length === 0) return;

    // Leads are typed as names; only those that match someone on Waypoint
    // can be emailed.
    const designers = await allDesigners();
    const additions: Additions = new Map();
    for (const { name, reason } of named) {
      const key = normaliseName(name);
      const match = [...designers.values()].find((d) => normaliseName(d.name ?? "") === key);
      if (!match?.id) continue;
      const list = additions.get(match.id) ?? [];
      if (!list.includes(reason)) list.push(reason);
      additions.set(match.id, list);
    }
    if (additions.size === 0) return;

    const eventId = event.params.eventId;
    const name = (after.name ?? "").trim() || "an event";
    const url = `${WAYPOINT_APP_URL}#event/${encodeURIComponent(eventId)}/overview`;
    const campaignName = after.campaignId
      ? ((await db.collection("campaigns").doc(after.campaignId).get()).data() as CampaignDoc | undefined)?.name ?? ""
      : "";

    await emailAdditions(additions, after.updatedBy, ({ reasons, actor }) => ({
      subject: `[Waypoint] You've been added to the event "${name}"`,
      content: {
        kicker: "Event",
        heading: `You've been added to "${name}"`,
        intro: introFor(actor, `the event "${name}"`, reasons),
        reasons: reasons.length > 1 ? [joinWords(reasons)] : reasons,
        rows: [
          ["When", describeEventDates(after)],
          ["Where", after.location ?? ""],
          ["Region", after.region ?? ""],
          ["Division", after.division ?? ""],
          ["Status", EVENT_STATUS_LABELS[after.status ?? ""] ?? capitalise(after.status ?? "")],
          ["Our presence", describePresence(after)],
          ["Speaking", after.speakingOpportunity ?? ""],
          ["Audience", after.audience ?? ""],
          ["Marketing lead", after.marketingLead ?? ""],
          ["Sales lead", after.salesLead ?? ""],
          ["Campaign code", after.campaignCode ?? ""],
          ["Campaign", campaignName],
          ["Projects", count((after.projectIds ?? []).length, "project doing work for it", "projects doing work for it")],
        ],
        about: after.notes ? { title: "Notes", text: after.notes } : undefined,
        ctaLabel: "Open the event",
        ctaUrl: url,
      },
    }));
  },
);

// ── New live event requests ────────────────────────────────────────────
// The Live event request form on SharePoint writes a pending document to
// /liveEventRequests (see src/liveEventRequestExport.ts). Each one emails
// the Live Events Team's mailbox, from /settings/liveEventIntake.teamEmail
// (the same address the form shows), with the request summarised and a
// link that opens it on the Video board. Events the team adds themselves
// from the board arrive already approved and aren't announced.
export const notifyLiveEventRequest = onDocumentCreated(
  {
    document: "liveEventRequests/{requestId}",
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const doc = event.data?.data() as LiveEventRequestDoc | undefined;
    if (!doc) return;
    if (doc.source === "team" || (doc.status ?? "pending") !== "pending") return;

    const intakeSnap = await db.collection("settings").doc("liveEventIntake").get();
    const intake = (intakeSnap.data() ?? {}) as LiveEventIntakeDoc;
    const to = intake.teamEmail?.trim() || LIVE_EVENTS_TEAM_EMAIL;

    const s = parseSubmission(doc.json);
    const eventName = (doc.eventName ?? s.eventName).trim() || "Untitled event";
    const requester = (doc.requesterName ?? s.name).trim() || "Someone";
    const requesterEmail = (doc.requesterEmail ?? s.email).trim();
    const requestId = event.params.requestId;
    const url = `${WAYPOINT_APP_URL}?request=${encodeURIComponent(requestId)}`;
    const dateShort = s.dateTbc || !s.date ? "date TBC" : formatRequestDateShort(s.date);
    const flags = attentionFlags(s);

    const contact =
      s.primaryContact && s.primaryContact !== "Me" && (s.contactName || s.contactEmail)
        ? [s.contactName, s.contactEmail].filter(Boolean).join(", ")
        : "";

    const content: EmailContent = {
      kicker: "Live event request",
      heading: `New request: "${eventName}"`,
      intro: `${requester}${s.team ? ` (${s.team})` : ""} has asked for the Live Events Team's support with "${eventName}" on ${dateLabel(s)}. Open it on the Video board to approve or decline.`,
      rows: [
        ["Requested by", [requester, requesterEmail].filter(Boolean).join(", ")],
        ["Primary contact", contact],
        ["Date", dateLabel(s)],
        ["Time", timeLabel(s)],
        ["Where", whereLabel(s)],
        ["Audience", audienceLabel(s)],
        ["Access", s.access],
        ["Deliver", deliverableLabel(s)],
        ["Publish", wantsPublish(s) ? publishLabel(s) : ""],
        ["Setup", setupSummary(s)],
      ],
      about: s.notes ? { title: "Notes from the requester", text: s.notes } : undefined,
      list: flags.length > 0 ? { title: "For the team's attention", items: flags } : undefined,
      links: requesterEmail
        ? [{ label: `Email ${requester}`, url: `mailto:${requesterEmail}?subject=${encodeURIComponent(`Re: Live event request – ${eventName}`)}` }]
        : [],
      ctaLabel: "Open the request",
      ctaUrl: url,
    };

    try {
      await sendMail({
        to: [to],
        subject: `[Waypoint] New live event request: ${eventName} (${dateShort})`,
        html: renderEmail("team", content),
      });
    } catch (err) {
      logger.error("Live event request email not sent", { to, requestId, error: String(err) });
    }
  },
);

// ── Suggestions ────────────────────────────────────────────────────────
// Settings → Suggest a feature writes a document to /suggestions
// (src/components/SuggestFeatureModal.tsx). Each one is emailed to every
// admin with email alerts on, except the sender, with the idea or bug
// in the sender's words and the build they were on, so nothing sits unseen
// until someone opens Settings.
type SuggestionDoc = {
  kind?: "feature" | "improvement" | "bug";
  title?: string;
  details?: string;
  where?: string;
  submittedById?: string;
  submittedByName?: string;
  submittedByEmail?: string;
  createdAt?: string;
  appVersion?: string;
  status?: string;
};

const SUGGESTION_KIND_LABELS: Record<NonNullable<SuggestionDoc["kind"]>, string> = {
  feature: "New feature",
  improvement: "Improvement",
  bug: "Bug",
};

export const notifySuggestion = onDocumentCreated(
  {
    document: "suggestions/{suggestionId}",
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const doc = event.data?.data() as SuggestionDoc | undefined;
    if (!doc) return;

    const kind = doc.kind && doc.kind in SUGGESTION_KIND_LABELS ? doc.kind : "feature";
    const kindLabel = SUGGESTION_KIND_LABELS[kind];
    const title = (doc.title ?? "").trim() || `Untitled ${kindLabel.toLowerCase()}`;
    const sender = (doc.submittedByName ?? "").trim() || "Someone";
    const senderEmail = (doc.submittedByEmail ?? "").trim();
    const details = (doc.details ?? "").trim();
    const where = (doc.where ?? "").trim();
    const suggestionId = event.params.suggestionId;

    const designers = await allDesigners();
    const recipients = [...designers.values()].filter(
      (d) =>
        isAdminDoc(d) &&
        !!d.email &&
        d.emailAlerts !== false &&
        d.id !== doc.submittedById,
    );
    if (recipients.length === 0) {
      logger.info("Suggestion received but no admin to email", { suggestionId });
      return;
    }

    const verb = kind === "bug" ? "reported a bug" : kind === "improvement" ? "suggested an improvement" : "suggested a feature";
    const content: EmailContent = {
      kicker: "Suggestion",
      heading: `${kindLabel}: "${title}"`,
      intro: `${sender} ${verb} from Waypoint's Settings${where ? `, about ${where}` : ""}. It's waiting in Settings → Suggest a feature → Review suggestions.`,
      rows: [
        ["Type", kindLabel],
        ["From", [sender, senderEmail].filter(Boolean).join(", ")],
        ["Where", where],
        ["Version", (doc.appVersion ?? "").trim()],
        ["Sent", doc.createdAt ? formatDate(doc.createdAt) : ""],
      ],
      about: details ? { title: kind === "bug" ? "What happened" : "In their words", text: details } : undefined,
      links: senderEmail
        ? [{ label: `Reply to ${sender}`, url: `mailto:${senderEmail}?subject=${encodeURIComponent(`Re: your Waypoint suggestion – ${title}`)}` }]
        : [],
      ctaLabel: "Open Waypoint",
      ctaUrl: WAYPOINT_APP_URL,
    };

    for (const d of recipients) {
      try {
        await sendMail({
          to: [d.email as string],
          subject: `[Waypoint] ${kindLabel} from ${sender}: ${title}`,
          html: renderEmail(firstNameOf(d), content),
        });
      } catch (err) {
        logger.error("Suggestion email not sent", { to: d.email, suggestionId, error: String(err) });
      }
    }
  },
);

// ── Access requests ────────────────────────────────────────────────────
// Someone asked to join Waypoint from the sign-in page (src/firestore.ts
// createAccessRequest). Firestore rules have already checked the address
// is verified and on the allowed domain. Admins decide in Settings →
// Access requests; approving creates the person's profile, which is what
// lets them in.

type AccessRequestDoc = {
  name?: string;
  email?: string;
  status?: string;
  createdAt?: string;
  decidedByName?: string;
};

// Tell the admins someone is waiting. Admins always get this, even with
// membership emails off: nobody else can let the person in.
export const notifyAccessRequest = onDocumentCreated(
  {
    document: "accessRequests/{uid}",
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const doc = event.data?.data() as AccessRequestDoc | undefined;
    if (!doc || doc.status !== "pending") return;
    const uid = event.params.uid;
    const name = (doc.name ?? "").trim() || "Someone";
    const email = (doc.email ?? "").trim();

    const designers = await allDesigners();
    const recipients = [...designers.values()].filter((d) => isAdminDoc(d) && !!d.email);
    if (recipients.length === 0) {
      logger.warn("Access request received but no admin to email", { uid });
      return;
    }

    const content: EmailContent = {
      kicker: "Access request",
      heading: `${name} wants to join Waypoint`,
      intro: `${name} asked for access from the Waypoint sign-in page and has verified their email address. They can't see anything until an admin approves them in Settings → Access requests.`,
      rows: [
        ["Name", name],
        ["Email", email],
        ["Asked", doc.createdAt ? formatDate(doc.createdAt) : ""],
      ],
      ctaLabel: "Review in Waypoint",
      ctaUrl: WAYPOINT_APP_URL,
    };

    for (const d of recipients) {
      try {
        await sendMail({
          to: [d.email as string],
          subject: `[Waypoint] Access request from ${name}`,
          html: renderEmail(firstNameOf(d), content),
        });
      } catch (err) {
        logger.error("Access request email not sent", { to: d.email, uid, error: String(err) });
      }
    }
  },
);

// Tell the person they're in, the moment a request turns approved.
export const notifyAccessApproved = onDocumentUpdated(
  {
    document: "accessRequests/{uid}",
    region: "us-central1",
    secrets: MAIL_SECRETS,
  },
  async (event) => {
    const before = event.data?.before.data() as AccessRequestDoc | undefined;
    const after = event.data?.after.data() as AccessRequestDoc | undefined;
    if (!after || after.status !== "approved" || before?.status === "approved") return;
    const email = (after.email ?? "").trim();
    if (!email) return;
    const approver = (after.decidedByName ?? "").trim();

    const content: EmailContent = {
      kicker: "Welcome",
      heading: "You're in: your Waypoint access is approved",
      intro: `${approver || "A Waypoint admin"} approved your request. Sign in with the email and password you chose when you asked for access.`,
      rows: [["Sign in as", email]],
      ctaLabel: "Open Waypoint",
      ctaUrl: WAYPOINT_APP_URL,
    };
    try {
      await sendMail({
        to: [email],
        subject: "[Waypoint] Your access is approved",
        html: renderEmail(firstNameOf({ name: after.name }), content),
      });
    } catch (err) {
      logger.error("Access approved email not sent", { uid: event.params.uid, error: String(err) });
    }
  },
);

function wantsPublish(s: ReturnType<typeof parseSubmission>): boolean {
  return s.deliverables === "On-demand edit" || s.deliverables === "Both";
}

// ── LinkedIn ───────────────────────────────────────────────────────────
// Publishing to the company pages and reading their statistics back; see
// linkedin.ts.
export {
  linkedinAuthCallback,
  linkedinConnect,
  linkedinDisconnect,
  linkedinNightlySync,
  linkedinPublish,
  linkedinReleasePost,
  linkedinSyncNow,
  linkedinVideoPart,
  linkedinVideoStart,
} from "./linkedin";

// ── Sprout Social ──────────────────────────────────────────────────────
// Sending calendar posts to Sprout as drafts and reading the linked
// profiles' published posts back; see sprout.ts.
export { sproutCreateDraft, sproutNightlySync, sproutSyncNow } from "./sprout";

// ── Google Analytics ───────────────────────────────────────────────────
// Each website's last 30 days for the Comms and Executive dashboards; see
// googleAnalytics.ts.
export { googleAnalyticsNightlySync, googleAnalyticsSyncNow } from "./googleAnalytics";

// ── TwentyThree ────────────────────────────────────────────────────────
// Creating a webinar’s registration page from its kit, or linking one that
// already exists; see twentythree.ts.
export { twentyThreeAddSpeakers, twentyThreeCreateWebinar, twentyThreeLinkWebinar, twentyThreePullResults } from "./twentythree";

// ── Basecamp ───────────────────────────────────────────────────────────
// The other team's projects mirrored into the Basecamp view, and Waypoint
// projects switched on for it created and kept up to date there; see
// basecamp.ts.
export {
  basecampAuthCallback,
  basecampConnect,
  basecampDisconnect,
  basecampHourlySync,
  basecampImportProject,
  basecampPushProject,
  basecampSyncNow,
} from "./basecamp";

// ── Team leave ─────────────────────────────────────────────────────────
// The team's leave plan in Teams (a Planner tab), copied onto the
// Executive calendar by a Power Automate flow; see teamLeave.ts.
export { syncTeamLeave } from "./teamLeave";

// Looks a country's public holidays up on Calendarific for Settings →
// Public holidays → Import; see publicHolidays.ts.
export { publicHolidaysLookup } from "./publicHolidays";

// ── Workflows ──────────────────────────────────────────────────────────
// The rules super users write in Settings, run on every campaign save:
// a milestone of a given type creates a project with its assignees and
// tasks; see workflowEngine.ts.
export { runCampaignWorkflows } from "./workflowEngine";

// ── Users ──────────────────────────────────────────────────────────────
// Adding someone to Waypoint outright — their account, their profile
// and the email that tells them — from Settings → Manage users; see
// users.ts.
export { createWaypointUser } from "./users";

// ── Events feed ────────────────────────────────────────────────────────
// The public XML page of the events switched on for the website, which
// the website reads; see eventsFeed.ts.
export { eventsFeed } from "./eventsFeed";
