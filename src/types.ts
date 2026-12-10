export type Priority = "Urgent" | "High" | "Normal" | "Low";

// Lifecycle order is Planning → Active → On hold → Completed. Note that the
// stored value "paused" is displayed as "On hold": the value is already
// persisted on live project docs, and renaming it would need a migration
// where any missed doc would fall through the `?? "active"` default and
// silently reappear as active work. Always render these through
// projectStatusLabel() in constants.ts rather than printing the raw value.
// "cancelled" (added Oct 2026) is work that stopped before it was done:
// off the board's live columns like completed work, in its own section.
export type ProjectStatus = "planning" | "active" | "paused" | "completed" | "cancelled";

// An office location and the time zone it keeps. Managed by admins in
// Settings → Locations & time zones, and shared by everyone: adding one puts
// a clock in every teammate's sidebar.
//
// Deliberately stores an IANA zone id ("Australia/Sydney") rather than a UTC
// offset, so daylight saving is the browser's problem rather than ours —
// Sydney and Chicago are between 15 and 17 hours apart depending on the month.
export type Hub = {
  id: string;
  // Display name, e.g. "Sydney". Free text — it doesn't have to match the
  // city in the zone id.
  name: string;
  // The place itself, as City, Country. `city` is missing on locations
  // made before it was asked for; `name` stands in for it. `countryCode`
  // is ISO 3166-1 alpha-2 ("AU"), from the list in src/countries.ts: it is
  // what public holidays are looked up by, so it's a code, not free text.
  city?: string;
  countryCode?: string;
  // Whether this location has a clock in everyone's sidebar. Admins
  // choose, in Manage locations. Missing means yes, so the locations from
  // before the choice existed keep their clocks; a location someone adds
  // for themselves under Your location starts without one.
  showInSidebar?: boolean;
  // IANA time zone identifier, e.g. "Australia/Sydney".
  timeZone: string;
  // Local hours between which people here are considered contactable. Used
  // only to grey out a clock, never to block anything. A range that wraps
  // past midnight (22 → 6) is valid.
  workStartHour: number;
  workEndHour: number;
};

export type Designer = {
  id: string;
  name: string;
  initials: string;
  color: string;
  email?: string;
  // Which Hub this person sits in. Missing means unassigned — they simply
  // don't get a "you" marker on any clock.
  hubId?: string;
  // User-supplied headshot URL pasted from Settings. Empty / missing falls
  // back to the initials chip.
  photoUrl?: string;
  // Admins run Waypoint: they manage team membership, decide access
  // requests, promote / demote other admins, super users and reviewers,
  // see every confidential project, connect LinkedIn / Google Analytics /
  // Basecamp, and can do everything a super user can. ADMIN_EMAILS in
  // src/constants.ts is the bootstrap so there's always at least one admin
  // who can grant the flag.
  //
  // The role was called "super user" until 3.28.0, when that name moved to
  // the lighter role below. A profile last saved before then has no
  // isAdmin key and carries isSuperUser instead, so reads fall back to it:
  // see isAdminDesigner in src/roles.ts. Every write of either flag sets
  // both keys (setDesignerRoles in src/firestore.ts), which is what keeps
  // "no isAdmin key" meaning "saved before the rename" and nothing else.
  isAdmin?: boolean;
  // Super users are general users trusted with the shared setup: Types &
  // tags, Workflows and Big Rocks. Nothing else about Waypoint changes for
  // them. Admins are super users too, without needing the flag.
  isSuperUser?: boolean;
  // Reviewers appear in the Reviewer picker on every project. Independent
  // from the two flags above — a designer can be any combination of the
  // three, or none. Toggled from Settings by an admin.
  isReviewer?: boolean;
  // Whether being added to a project, campaign, webinar or event, or a
  // review decision on one of their projects, emails this person
  // (functions/src/index.ts). Missing means yes; switched off
  // from My Desk → Notifications.
  emailAlerts?: boolean;
  // Set on a profile made from Manage users (createWaypointUser in
  // functions/src/users.ts), whose account starts on a password the super
  // user set and emailed to them. Waypoint shows them nothing but the change-password
  // screen until they've chosen their own, which clears the flag. Missing
  // means they chose their own password when they signed up.
  mustChangePassword?: boolean;
};

// Stamped on every project, campaign and event save by src/firestore.ts:
// the Firebase UID of whoever saved it. The membership-email Cloud
// Functions read it so the person who made a change isn't emailed about
// their own change. Missing on documents written from outside the app
// (the Teams ingest) and on ones saved before the field existed.
export type UpdatedBy = {
  updatedBy?: string;
};

// A named container that scopes projects + notifications (Design, Video,
// Marketing). Designers stay global; per-workspace membership is opt-in via
// `memberIds` — an empty/missing list means the workspace is open to
// everyone, populating it restricts visibility to listed users (plus
// admins, who always see every workspace).
export type Workspace = {
  id: string;
  name: string;
  memberIds?: string[];
  // Sidebar icon, an Icon name; see src/workspaceIcon.ts for the defaults.
  icon?: import("./components/Icon").IconName;
};

// A task on a project. Assignee and due date are optional and independent
// of the project's own: a task can belong to someone who isn't on the
// project, and fall due before (or after) the project does.
export type Milestone = {
  id: string;
  label: string;
  done: boolean;
  // Designer id of whoever the task is assigned to.
  assigneeId?: string;
  // ISO date (YYYY-MM-DD).
  dueDate?: string;
};

export type Comment = {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  likes?: string[];
  parentId?: string | null;
};

// A reviewer's answer to a review request: approve it, or say it needs work
// (stored as "changes"). The note says why; it's required for needs work.
export type ReviewDecision = "approved" | "changes";

export type ProjectReview = {
  reviewerId: string;
  decision: ReviewDecision;
  note?: string;
  decidedAt: string;
};

// A link to a file kept somewhere else (SharePoint, Frame.io, Figma…),
// added on a project's Links tab. Waypoint stores the address, not the file.
export type ProjectFile = {
  id: string;
  name: string;
  // Always http(s): see fileUrl() in src/projectFiles.ts.
  url: string;
  // Designer id of whoever added it.
  by?: string;
  at: string;
};

export type Project = {
  id: string;
  workspaceId: string;
  title: string;
  overview: string;
  client: string;
  brand: string;
  // Legacy single-value content type, kept only so projects written before
  // the field went multi-value still render. Never written to any more —
  // always read through projectContentTypes() in contentTypes.ts, which
  // prefers `contentTypes` and falls back to this.
  contentType?: string;
  contentTypes?: string[];
  briefUrl: string;
  dueDate: string;
  priority: Priority;
  assigneeIds: string[];
  // Designer UIDs of the reviewers who've been asked to review this project.
  // Empty / missing means no review requested. Replaces the old boolean
  // `flaggedForReview` — a project is "flagged" iff reviewerIds is non-empty,
  // and each reviewer only sees projects where their own UID is in this list.
  reviewerIds?: string[];
  // Each reviewer's standing decision, at most one per reviewer. A reviewer
  // with no entry hasn't answered yet. Always read through src/review.ts,
  // which ignores entries from people who are no longer reviewers.
  reviews?: ProjectReview[];
  // The Big Rocks this project serves (BigRock ids). A project linked to a
  // campaign also counts towards that campaign's rocks without being tagged
  // itself — see src/bigRocks.ts.
  bigRockIds?: string[];
  status?: ProjectStatus;
  archived?: boolean;
  // A Comms project only its assignees and admins may see. A
  // confidential project is stored in /confidentialProjects instead of
  // /projects, where Firestore rules keep it from everyone else, so it never
  // reaches their browser at all. Always save through setProject /
  // moveProject in firestore.ts, which pick the collection from this flag.
  confidential?: boolean;
  // Set when a project moves between /projects and /confidentialProjects,
  // so the membership-email function knows the "new" document isn't new
  // and doesn't email everyone on it again.
  movedAt?: string;
  // Set by Push to Basecamp on the project's page: the project is created
  // in the team's Basecamp account, its assignees are added to it, and its
  // name, overview, due date and archived state are kept in step there
  // (functions/src/basecamp.ts). Off or
  // missing, Basecamp never hears of it. Never set on a confidential
  // project, which isn't sent anywhere.
  syncToBasecamp?: boolean;
  milestones: Milestone[];
  // Links to the project's files, in the order they were added. Missing on
  // projects made before the Links tab had them, and on ones that came in
  // from Outlook or Basecamp.
  files?: ProjectFile[];
  comments: Comment[];
  createdAt: string;
  // "basecamp": brought in from a Basecamp project with Create in Waypoint
  // on the Basecamp view (functions/src/basecamp.ts). "workflow": created
  // by a workflow (functions/src/workflowEngine.ts); `workflow` says which.
  source?: "manual" | "outlook" | "teams" | "basecamp" | "workflow";
  // Set on a project a workflow created: the workflow, and the campaign
  // milestone it was created for. The project's dates follow that
  // milestone's, and removing the milestone offers to cancel the project.
  workflow?: ProjectWorkflowLink;
  // Why the project was cancelled, when whoever cancelled it said.
  cancelReason?: string;
  // A hex colour for the project's card, picked from its right-click menu
  // (CARD_COLORS in src/projectCopy.ts). Shared: everyone sees it. Always
  // read through cardColor() there.
  cardColor?: string;
} & UpdatedBy;

// A project to cancel when a campaign is saved, and why: chosen when the
// milestone a workflow created it for was removed in the campaign's editor.
export type ProjectCancellation = { projectId: string; reason: string };

export type ProjectWorkflowLink = {
  workflowId: string;
  // The workflow's name when it ran, so the project can still say where it
  // came from after the workflow is renamed or deleted.
  workflowName: string;
  campaignId: string;
  milestoneId: string;
};

export type Notification = {
  id: string;
  workspaceId: string;
  recipientId: string;
  fromName: string;
  projectId: string;
  // "task": you were assigned a task on the project.
  // "review-approved" / "review-changes": a reviewer answered on a project
  // you're assigned to. "review-request": you've been asked to look again.
  kind:
    | "comment"
    | "milestone"
    | "like"
    | "reply"
    | "task"
    | "review-approved"
    | "review-changes"
    | "review-request";
  snippet: string;
  createdAt: string;
  read: boolean;
};

// A single line on somebody's personal My Desk checklist. Private to its
// owner — nothing here is shared with the team, and ticking an item off
// never touches the project it was created from.
//
// The three panels on My Desk are all views over this one list:
//   Today     — !done && !remind && date <= today
//   Upcoming  — !done && (remind || date > today)
//   Completed — done (swept 14 days after completedOn)
//
// `remind: true` parks an item in Upcoming with a countdown instead of
// silently waiting for its date; when remindTime arrives on remindDate the
// sweep in MyDesk converts it into a plain item for today.
export type DeskItem = {
  id: string;
  // Designer id (= Firebase UID) this item belongs to.
  ownerId: string;
  text: string;
  // YYYY-MM-DD, local. The day this item lands on the owner's Today list.
  date: string;
  done: boolean;
  completedOn?: string;
  // How many times this rolled over from an earlier day untouched. Surfaced
  // in the UI because an item that's rolled five times usually needs
  // breaking up rather than doing.
  rolled?: number;
  remind?: boolean;
  // HH:MM, 24h, local. Only meaningful when remind is true.
  remindTime?: string;
  // Set when the sweep promoted a reminder onto the Today list, so the row
  // can explain where it came from.
  fromReminder?: boolean;
  // Optional link back to a project. Purely a shortcut — completing the
  // desk item leaves the project's status alone.
  projectId?: string;
  createdAt: string;
  // Position on the Today list once the owner has dragged it into place.
  // Items without one sit after those with one, oldest first, so new items
  // arrive at the bottom. Cleared when an item is moved to another day.
  order?: number;
};

// The order someone has dragged their To Do agenda into. One document per
// person, kept in the deskItems collection (id `desk-order-<uid>`) so it is
// private to them under the same rule; `kind` tells it from a DeskItem.
// Ad hoc items carry their own place (DeskItem.order); this holds the rest.
export type DeskOrder = {
  id: string;
  ownerId: string;
  kind: "order";
  // Groups, top first: project ids, and "adhoc" for the ad hoc group.
  groups: string[];
  // Project tasks, top first, as "projectId:taskId". Personal: the
  // project's own task order is untouched.
  tasks: string[];
};

// Where a social post is in its life. Mirrors the colour code the marketing
// team used in the original spreadsheet: green cells were published, pink
// pending, red pulled. "backlog" is reserved for the evergreen library —
// reusable copy that isn't tied to any date until someone schedules it.
//
// The stored value "pending" is displayed as "Ready to publish". It's already
// on live post docs, and renaming it would need a migration where a missed
// doc would fall through socialStatusMeta's default and show as Draft. Always
// render through socialStatusMeta() in constants.ts, never the raw value.
// "onHold" is a post that's parked: not cancelled, but not going out yet.
export type SocialPostStatus =
  | "backlog"
  | "draft"
  | "pending"
  | "scheduled"
  | "onHold"
  | "published"
  | "cancelled";

// A kind of social post ("Product - CargoWise", "Thought Leadership"…).
// Posts store the `label`, not the id, so a renamed category has to relabel
// its posts (see relabelSocialPostCategory). `short` is the pill text that
// fits a calendar cell; `color` is a hex the pill and filter take.
export type SocialCategory = {
  id: string;
  label: string;
  short: string;
  color: string;
};

// A hashtag the company wants used consistently. `tag` includes the '#'.
export type SocialHashtag = {
  id: string;
  tag: string;
  // When to use it, e.g. "Every CargoWise product post".
  note?: string;
};

// Team-managed configuration for the Social calendar, kept as a single
// Firestore document (/socialConfig/default) so one subscription brings
// the lot. Edited by super users from Settings → Social calendar. When the
// document doesn't exist yet the app runs on the defaults in constants.ts.
export type SocialConfig = {
  categories: SocialCategory[];
  hashtags: SocialHashtag[];
  // Content types a project can be tagged with (Web, Email, Video…), as
  // chips in the project editor. Optional on the stored document because it
  // was added after the first version; App fills in CONTENT_TYPES when it's
  // missing.
  contentTypes?: string[];
  // The types a campaign milestone can be (EDM, Landing Page…). Optional
  // for the same reason; App fills in DEFAULT_MILESTONE_TYPES.
  milestoneTypes?: MilestoneType[];
};

// One option in a campaign milestone's type picker. A `social` type puts a
// draft post on the Social calendar when the milestone is saved.
export type MilestoneType = {
  id: string;
  label: string;
  social: boolean;
};

// One entry on the shared Social calendar: a LinkedIn post going out on a
// brand channel (CargoWise, WiseTech). Shared by everyone, not scoped to a
// workspace — the calendar is the marketing team's single plan, and the
// designers producing the assets need to see the same view.
//
// Imported from "Social Media Calendar 2026.xlsx" by
// scripts/social-calendar-xlsx-to-seed.py; the field names follow that
// sheet's columns so the two stay easy to reconcile.
export type SocialPost = {
  id: string;
  // YYYY-MM the post is planned for. Always set, even while `date` is empty,
  // so an unscheduled post still lands in the right month's tray instead of
  // disappearing.
  month: string;
  // YYYY-MM-DD publish date, local. Empty while the post is unscheduled.
  date: string;
  // Brand account it goes out on. Free text with suggestions rather than an
  // enum: the sheet had "CargoWise" and "WiseTech", but a new channel
  // shouldn't need a deploy.
  channel: string;
  // What kind of post this is — "Product - CargoWise", "Thought
  // Leadership", "Event"… The `label` of a SocialCategory from SocialConfig
  // (defaults in constants.ts), which also gives each its pill colour.
  // Optional: the imported 2026 posts have none until someone sets it.
  category?: string;
  topic: string;
  // Full post copy, newlines preserved.
  copy: string;
  // Links (or occasionally bare file names) as they appeared in the sheet.
  // Not validated as URLs — an asset can legitimately be "Video when ready".
  screenshot: string;
  asset: string;
  ctaLink: string;
  status: SocialPostStatus;
  notes: string;
  // Who's driving the post. Free text ("Maddie", "Jess R.") because the
  // marketing team isn't necessarily on Waypoint as designers.
  owner: string;
  // True for reusable posts in the evergreen library. They keep their
  // `month` (the month they were written) and normally have no `date`; one
  // that does get scheduled shows on the calendar and stays in the library.
  evergreen: boolean;
  // The board project this post promotes or was produced under, if any.
  // The project's detail window lists every post that points at it. Left
  // dangling if the project is deleted — the editor shows that plainly.
  projectId?: string;
  // Big Rocks the post serves directly (BigRock ids), on top of any it
  // picks up through its project or campaign milestone — see src/bigRocks.ts.
  bigRockIds?: string[];
  // Link to the live post on LinkedIn once it's up. Filled in when the post
  // is published from Waypoint (functions/src/linkedin.ts) or matched to a
  // post on the page by the nightly sync; pasted by hand when it went out
  // through LinkedIn's own composer.
  postUrl?: string;
  // LinkedIn's id for the live post ("urn:li:share:…") and the page it's
  // on. Set by the functions, never typed: they stop the post being
  // published twice and tie it to its statistics.
  linkedinUrn?: string;
  linkedinOrgId?: string;
  // Sprout Social (functions/src/sprout.ts), once the post has been sent
  // there as a draft: Sprout's ids for the drafts (one per profile), a link
  // to the first of them in Sprout, when it was sent and the time it was
  // set to go out at, if any. Set by the functions, never typed.
  sproutPostIds?: string[];
  sproutUrl?: string;
  sproutSentAt?: string;
  sproutScheduledAt?: string | null;
  // ISO timestamp of when someone marked the post published in Waypoint.
  publishedAt?: string;
  createdAt: string;
  // "sprout": added by the Sprout sync because the post was published from
  // Sprout without being planned here.
  source?: "import" | "manual" | "sprout";
};

// A dated moment inside a campaign — "EDM 1 sent", "Landing page live",
// "Webinar". `done` is the flag the team flips once it has happened.
export type CampaignMilestone = {
  id: string;
  // YYYY-MM-DD, local. Normally inside the campaign's date range, but not
  // enforced — a teaser can go out before launch.
  date: string;
  // One of CAMPAIGN_MILESTONE_TYPES in campaigns.ts. Milestones written
  // before the list existed keep whatever free text they had.
  label: string;
  done: boolean;
  // The draft post a social milestone created on the Social calendar (see
  // milestoneSocialPost in campaigns.ts). Set once, on the save that adds
  // the milestone; left pointing at nothing if the post is deleted.
  socialPostId?: string;
  // Where the milestone's asset lives: the landing page, the EDM's web
  // version, the press release. Shown on the campaign's SharePoint page.
  // A social milestone uses its post's live link (postUrl) instead.
  url?: string;
  // A line or two on what the milestone is: "Launch email to the APAC
  // list". Shown under its type on the campaign's SharePoint page.
  description?: string;
};

// What a suspended campaign is holding until it is resumed. Suspending lifts
// the open milestones off the campaign and their unpublished posts off the
// Social calendar, so nothing that reads either shows them; the content
// waits here, whole, with the dates it had. Resuming asks for new dates and
// puts both back (src/suspension.ts).
export type CampaignSuspension = {
  // ISO timestamp of when it was suspended.
  at: string;
  milestones: CampaignMilestone[];
  // The posts those milestones drafted, as they were. Not in /socialPosts
  // while held, so they can't be published or scheduled by mistake.
  posts: SocialPost[];
  // A webinar's stage and dates before it was suspended. The kit itself
  // sits On hold with no go-live while suspended, which blanks its
  // schedule.
  stage?: KitStage;
  goLive?: string;
  recordDate?: string;
};

// A marketing campaign: a named span of dates with milestones inside it.
// Drawn as a bar across the campaign strip above the Social calendar, and
// optionally overlaid on the post calendar so posts can be scheduled around
// it. Stored in /campaigns, shared by everyone.
export type Campaign = {
  id: string;
  name: string;
  // Legacy: the social channel early campaigns were filed under. No longer
  // shown or written; `category` replaced it.
  channel?: string;
  // What kind of campaign — the same category list the Social calendar's
  // posts use (SocialConfig.categories, by label), so a Product - CargoWise
  // campaign and its Product - CargoWise posts filter together.
  category?: string;
  // Which brand the campaign is for — one of BRANDS in constants.ts. Gives
  // the campaign its colour (brandColor) everywhere it's drawn.
  brand: string;
  // The owner's display name. Kept for the SharePoint page and the CSV,
  // and for campaigns written before owners were picked from the team.
  owner: string;
  // The Designer running the campaign. Works like a project's assignees:
  // the campaign and its milestones show on this person's My Desk.
  ownerId?: string;
  description: string;
  // Inclusive YYYY-MM-DD range. An evergreen campaign has a start but no
  // end: its endDate is empty (older ones may still carry a stale date,
  // which is ignored while the flag is set).
  startDate: string;
  endDate: string;
  // An always-on campaign: runs from its start date with no end. Drawn on
  // both calendars from that day on, and listed under every month after it.
  evergreen?: boolean;
  // Hex colour for the bar. Derived from `brand` on save and stored so the
  // calendar can paint without a lookup; campaigns written before brands
  // existed keep whatever colour they had.
  color: string;
  milestones: CampaignMilestone[];
  // Board projects contributing to this campaign — the EDM, the landing
  // page, the social assets. Each project's window lists the campaigns it
  // belongs to.
  projectIds: string[];
  // Random token behind the campaign's SharePoint page (campaignExport.ts).
  // Set the first time someone downloads the page and never changed after,
  // since every copy of the page already hosted holds it. The page's public
  // copy lives at /campaignPages/{shareToken}, never under the id, so a
  // campaign can't be read from outside by guessing its id.
  shareToken?: string;
  // Where that page lives on SharePoint, pasted back by whoever uploaded it
  // (SharePointGuideModal). Linked from the campaign's editor and card.
  sharePointUrl?: string;
  // The webinar kit workspace, for a campaign of type Webinar: the nine
  // kit sections with their status, due dates, fields, repeatable rows,
  // files, notes and activity. See webinarKit.ts. Lives on the campaign
  // document so one subscription brings the whole pipeline.
  webinar?: WebinarKit;
  // The Big Rocks this campaign serves (BigRock ids). Its contributing
  // projects, its milestones' posts and its events are attributed to those
  // rocks through it — see src/bigRocks.ts.
  bigRockIds?: string[];
  // Set while the campaign is suspended: its open milestones and their
  // posts, held off every calendar until it is resumed.
  suspended?: CampaignSuspension;
  // The campaign this one was duplicated from (duplicateCampaign in
  // campaigns.ts). The workflow engine reads it: a copy arrives with
  // milestones nobody added, so no workflow fires for them.
  copiedFrom?: string;
  createdAt: string;
} & UpdatedBy;

// ── Workflows ────────────────────────────────────────────────────────────
// A rule a super user writes in Settings: when something happens to a
// campaign, do these things. Stored in /workflows, read by everyone,
// written only by super users (firestore.rules holds that, not just the
// UI). Run by a Cloud Function on every campaign save
// (functions/src/workflowEngine.ts), never by the browser; keep these
// shapes in step with functions/src/workflows.ts.

// Who a workflow gives a project or a task to: a named person, whoever
// owns the campaign, or whoever saved the campaign and so set it off.
export type WorkflowAssignee =
  | { kind: "designer"; id: string }
  | { kind: "campaignOwner" }
  | { kind: "triggeredBy" };

// What sets a workflow off. One kind so far: a milestone of this type is
// added to a campaign (or an existing milestone is changed to it). The id
// is a MilestoneType's; the label is that type's name when the workflow was
// saved, used only if the type has since been removed from the list.
export type WorkflowTrigger = {
  kind: "milestoneAdded";
  milestoneTypeId: string;
  milestoneTypeLabel: string;
};

// Narrows the trigger to some campaigns. An empty or missing list means
// any; categories and brands are matched by name, as campaigns store them.
export type WorkflowConditions = {
  categories?: string[];
  brands?: string[];
  ownerIds?: string[];
};

export type WorkflowTask = {
  id: string;
  // May use the tokens in WORKFLOW_TOKENS (src/workflows.ts).
  label: string;
  assignee?: WorkflowAssignee;
  // Days from the milestone's date: -14 is two weeks before it. Missing
  // means the task has no due date.
  dueOffsetDays?: number;
};

// Create a project on a team's board. Title, overview and client may use
// the tokens in WORKFLOW_TOKENS. The project's due date and its tasks'
// follow the milestone's date if that later moves.
export type WorkflowCreateProject = {
  kind: "createProject";
  workspaceId: string;
  title: string;
  overview: string;
  client: string;
  // Empty means the campaign's brand.
  brand: string;
  priority: Priority;
  contentTypes: string[];
  // Days from the milestone's date; 0 is the day itself.
  dueOffsetDays: number;
  assignees: WorkflowAssignee[];
  tasks: WorkflowTask[];
  // Add the project to the campaign's contributing projects.
  linkToCampaign: boolean;
};

export type WorkflowAction = WorkflowCreateProject;

export type Workflow = {
  id: string;
  name: string;
  // A workflow that's switched off never fires. Projects it already
  // created still follow their milestones.
  enabled: boolean;
  trigger: WorkflowTrigger;
  conditions?: WorkflowConditions;
  actions: WorkflowAction[];
  createdAt: string;
} & UpdatedBy;

// One firing of a workflow for one milestone, written by the engine at
// /workflowRuns. A "done" run exists once per workflow and milestone and is
// what stops a second firing; an "error" run says why one didn't happen.
export type WorkflowRun = {
  id: string;
  workflowId: string;
  workflowName: string;
  campaignId: string;
  milestoneId: string;
  milestoneDate: string;
  projectIds: string[];
  status: "done" | "error";
  error?: string;
  // Designer id of whoever saved the campaign.
  triggeredBy?: string;
  at: string;
};

// A Big Rock: one of the few things the marketing team is working towards,
// as the Head of Marketing defines them in Settings → Big Rocks. Campaigns
// and projects carry the rocks they serve (bigRockIds); social posts,
// webinars and events are attributed through those (src/bigRocks.ts), so
// the Big Rocks page can say what has been done for each. Stored in
// /bigRocks, shared by everyone; written only by super users (UI-gated,
// like the other shared config).
export type BigRock = {
  id: string;
  name: string;
  // A line or two on what the rock is and what done looks like.
  description: string;
  // Hex colour for the rock's dot and chip, so it reads the same everywhere.
  color: string;
  // Position in the list, lowest first.
  order: number;
  // A rock the team has finished with. Kept so the work done for it still
  // reports; left out of the pickers unless already chosen.
  retired?: boolean;
  createdAt: string;
};

// The one marketing-activity page on SharePoint (src/activityExport.ts):
// its random token (the public copy is /activityPages/{shareToken}) and
// where the page lives. One document, /settings/activityPage.
export type ActivityShare = {
  shareToken?: string;
  sharePointUrl?: string;
  updatedAt?: string;
};

// ── The webinar kit ─────────────────────────────────────────────────────
// A webinar is a campaign worked through the 2026 webinar kit: nine
// sections from brief to results, each due a set number of weeks before
// or after go-live. Definitions of the sections, their fields and the
// schedule maths are in webinarKit.ts; this is just what's stored.

export type KitSectionStatus = "todo" | "doing" | "review" | "done" | "blocked" | "na";

export type KitStage =
  | "proposed"
  | "planning"
  | "production"
  | "promotion"
  | "post"
  | "complete"
  | "hold"
  | "cancelled";

// A field value: text, a number, a flag, or a list of picked options.
export type KitValue = string | number | boolean | string[];

// One repeatable row (a speaker, a run-of-show segment, an email…).
export type KitItem = {
  id: string;
  // KINDS key in webinarKit.ts: speaker, ros, runsheet, social…
  kind: string;
  // Sub-list within a kind, for checklists' extra items.
  list?: string;
  order: number;
  d: Record<string, KitValue>;
  by?: string;
  at: string;
};

export type KitFile = {
  id: string;
  // Section key, or "" for the project as a whole.
  section: string;
  name: string;
  url: string;
  by?: string;
  at: string;
};

export type KitNote = {
  id: string;
  section: string;
  text: string;
  by?: string;
  at: string;
};

export type KitActivity = {
  id: string;
  section: string;
  what: string;
  detail?: string;
  by?: string;
  at: string;
};

// One "Pull results" from TwentyThree: when, who, and the numbers it
// brought back, keyed by the Results field they filled (regs, atts, …).
export type KitPull = {
  at: string;
  by?: string;
  values: Record<string, number | string>;
};

export type KitSectionState = {
  status?: KitSectionStatus;
  // A due date set by hand, overriding the kit's schedule (YYYY-MM-DD).
  due?: string;
  // Designer id assigned to the section, overriding the role's team.
  who?: string;
  by?: string;
  at?: string;
};

// What every kit stores, whichever workflow it follows: the webinar kit
// on a campaign, the major event workflow on an event. The sections, their
// fields and the roles come from the kit's definition (KitDef in
// webinarKit.ts); this is the state the kit components read and write.
export type KitCore = {
  // The date every due date counts back from (YYYY-MM-DD): a webinar's
  // go-live, a major event's first day.
  goLive: string;
  // The project folder on SharePoint.
  folder: string;
  // Designer id of the project lead.
  lead?: string;
  // Designer ids per role (the definition's roles).
  team: Record<string, string[]>;
  sec: Record<string, KitSectionState>;
  // Field values per section key, keyed by field key (composite keys like
  // "approval|ok" for a field's parts).
  values: Record<string, Record<string, KitValue>>;
  items: KitItem[];
  files: KitFile[];
  notes: KitNote[];
  activity: KitActivity[];
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type WebinarKit = KitCore & {
  stage: KitStage;
  // TYPES key: tl, pdd, mpu.
  type: string;
  delivery: "live" | "prerecorded";
  // FORMATS key: panel, keynote, fireside. Empty until confirmed.
  format: string;
  // PHASES key, or empty.
  phase: string;
  series: string;
  ep?: number;
  // For a pre-recorded webinar, production sections are due against this.
  recordDate: string;
  // Working title, final title, sessions and time zones, duration.
  wt: string;
  ft: string;
  sessions: string;
  duration: string;
  // Every pull of results from TwentyThree, newest first. Written by the
  // twentyThreePullResults function.
  ttPulls?: KitPull[];
};

// The workspace of a WiseTech Global Major Event: the twelve sections of
// the Major Event Workflow, from the brief and budget to close-out. Lives
// on the event document as `major`; see majorEventKit.ts. The event's own
// dates are the source of truth: `goLive` and `end` are copies of its
// start and end, refreshed on every save, so the schedule can be worked
// out from the kit alone.
export type MajorEventKit = KitCore & {
  // The event's last day (YYYY-MM-DD). Close-out is due against it.
  end: string;
  // The shared task tracker the workflow asks approvals and links to be
  // recorded in, if the team keeps one outside Waypoint.
  tracker: string;
};

// The workspace of every other event (a trade show, conference or industry
// meeting): the nine sections of the Trade Events Workflow, from the
// go/no-go decision to close-out. Lives on the event document as `trade`,
// in the same shape as a major event's kit; see tradeEvent.ts. An event
// that has never had one saved is worked from an empty kit.
export type TradeEventKit = MajorEventKit;

// A webinar speaker, saved once in /speakers so they can be added to any
// webinar's speaker list. A webinar's speaker row keeps its own copy of
// the details (so a brief reads as it did when it was written) and the
// speaker's id in `d.speakerId`, which links it back here.
export type Speaker = {
  id: string;
  name: string;
  // Title and organisation, as they appear on a landing page.
  title: string;
  bio: string;
  // A link to the high-res headshot: SharePoint, IntelligenceBank or a
  // direct image link.
  headshot: string;
  linkedin?: string;
  email?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

// The in-memory snapshot of everything App.tsx needs to render. Loaded
// progressively via the Firestore subscriptions in firestore.ts.
export type WorkspaceData = {
  designers: Designer[];
  workspaces: Workspace[];
  projects: Project[];
  notifications: Notification[];
  hubs: Hub[];
};

// Where an event is in its life. Prospect → Planning → Confirmed → Live →
// Done, or Cancelled. The stored value is what the team set; eventPhase()
// in events.ts moves a confirmed event to Live and Done by its dates, so
// always display through that rather than the raw value.
export type EventStatus =
  | "prospect"
  | "planning"
  | "confirmed"
  | "live"
  | "done"
  | "cancelled";

// The ten things to have done around an event, in the order they happen.
// EVENT_CHECKLIST in events.ts gives each its label; the last three are
// what "needs follow-up" looks at once the event is over.
export type EventChecklist = {
  budgetApproved: boolean;
  boothBooked: boolean;
  campaignCodeCreated: boolean;
  travelBooked: boolean;
  collateralReady: boolean;
  bookWithMeLive: boolean;
  leadScanningArranged: boolean;
  feedbackFormSent: boolean;
  reportFiled: boolean;
  resultsLogged: boolean;
};

// A panel on an event's website listing: a discussion our people sit on.
export type EventWebPanel = {
  id: string;
  title: string;
  // The day it is on (YYYY-MM-DD), or empty.
  date: string;
  // As it should read on the page: "14:00–14:45 CET".
  time: string;
  description: string;
  // Who is on it, as one line.
  panellists: string;
};

// A speaker on an event's website listing.
export type EventWebSpeaker = {
  id: string;
  name: string;
  // Title and organisation, as they appear on the page.
  title: string;
  // What they are speaking on, and when.
  session: string;
  bio: string;
  // A public link to the headshot.
  image: string;
};

// An event as the public website lists it. The events feed (the eventsFeed
// function, functions/src/eventsFeedXml.ts) gives the website these fields
// and the event's name, place and dates as XML, and nothing else from the
// event; only events with `publish` on are in it. Keep the two in step.
export type EventWebListing = {
  publish: boolean;
  // Opening hours or the time of our session, as it should read.
  time: string;
  // The agenda heading: the headline over the listing.
  heading: string;
  description: string;
  // A public link to the listing's image.
  image: string;
  // Where to find us: "Hall 4, Stand B12".
  booth: string;
  panels: EventWebPanel[];
  speakers: EventWebSpeaker[];
  updatedAt?: string;
};

// A trade show, conference or industry meeting the team attends, sponsors
// or exhibits at. Stored in /events, shared by everyone. Imported from the
// CargoWise Event Portal export by scripts/event-portal-md-to-seed.py; the
// field names follow the portal's so the two stay easy to reconcile.
//
// Named MarketingEvent rather than Event so it doesn't shadow the DOM's
// Event type in the files that use it.
export type MarketingEvent = {
  id: string;
  name: string;
  status: EventStatus;
  // The planning year the event is filed under (the portal's 2026 / 2027
  // sheets). Always set, so an event whose dates are TBC still has a year.
  year: number;
  // Inclusive YYYY-MM-DD run, local. Both empty while the dates are TBC.
  startDate: string;
  endDate: string;
  // YYYY-MM when only the month is known ("Feb 2026 (TBC)"). Left off when
  // the dates are set, or when not even the month is known.
  tbcMonth?: string;
  // The organiser's own wording of the dates, as published.
  datesAsPublished?: string;
  // Which part of the business runs it: CargoWise or Landside. Free text
  // with those as suggestions (EVENT_DIVISIONS in events.ts).
  division: string;
  // Sales region: Americas, EMEA, LATAM, APAC… (EVENT_REGIONS). Optional,
  // free text.
  region?: string;
  location?: string;
  // Who goes, in the organiser's words: size and make-up of the crowd.
  audience?: string;
  // Our presence. Each flag can carry a note ("Bronze sponsor", "8 sqm",
  // "attend in partner booth").
  sponsor?: boolean;
  sponsorNote?: string;
  booth?: boolean;
  boothNote?: string;
  // Attending as visitors to sell, rather than exhibiting.
  attendAndSell?: boolean;
  // Who's speaking, on what, when.
  speakingOpportunity?: string;
  // People. Free text: the events and sales teams aren't necessarily on
  // Waypoint as designers.
  marketingLead?: string;
  salesLead?: string;
  salesAttendeeCount?: number;
  salesAttendees?: string;
  academyAttendee?: string;
  partnerAttendees?: string;
  // The CRM campaign code leads are logged against (CMP00009904).
  campaignCode?: string;
  // A Waypoint campaign this event is part of, if any.
  campaignId?: string;
  // Board projects producing work for the event — the booth graphics, the
  // presentation, the social posts.
  projectIds: string[];
  // Big Rocks the event serves directly (BigRock ids), on top of any it
  // picks up through its campaign or projects — see src/bigRocks.ts.
  bigRockIds?: string[];
  // File names, as the team records them.
  presentation?: string;
  feedbackDoc?: string;
  // What it costs, in the currency it was invoiced in, plus the fixed-rate
  // US dollar figure (toUsd in events.ts) so events can be compared.
  investment?: number;
  currency?: string;
  investmentUsd?: number;
  costDetails?: string;
  // Results logged after the event: conversations had, opportunities
  // opened, and the breakdown of those by tier ("2 Gold · 2 Silver").
  comms?: number;
  opps?: number;
  oppsBreakdown?: string;
  notes?: string;
  // Set on a WiseTech Global Major Event: an event the company hosts
  // itself (around 400 guests, a livestream and a recording), planned
  // through the Major Event Workflow instead of the Trade Events Workflow.
  // Its page is the kit's twelve sections; see majorEventKit.ts.
  major?: MajorEventKit;
  // Every other event's workspace: the Trade Events Workflow's nine
  // sections (tradeEvent.ts). Absent until something in it is first saved.
  // The ten checklist items below are ten of its tasks, kept in step both
  // ways, so the Events list, the follow-up flag and the CSV still read
  // the checklist.
  trade?: TradeEventKit;
  checklist: EventChecklist;
  // The on-site plan for attendees (stand shifts, sessions, meetings,
  // meals), edited from the event and put on SharePoint as a page. Travel
  // and accommodation are deliberately not part of it: each attendee books
  // their own.
  itinerary?: EventItinerary;
  // Random token behind the itinerary's SharePoint page (itineraryExport.ts),
  // set on the first download and never changed; the page's public copy is
  // at /itineraryPages/{itineraryShareToken}.
  itineraryShareToken?: string;
  // Where that page lives on SharePoint, pasted back by whoever uploaded it.
  itinerarySharePointUrl?: string;
  // What the public website shows for the event, and whether it shows it
  // at all. Edited on the event's Website tab.
  website?: EventWebListing;
  createdAt: string;
  source?: "import" | "manual";
} & UpdatedBy;

// What kind of thing an itinerary item is. Each has its own mark on the
// page's timeline: meetings a filled circle, stand and setup a hollow one,
// meals and networking a square, sessions and speaking a diamond.
export type ItineraryItemType = "meeting" | "stand" | "meal" | "session";

// One line on a day's timeline. Times are HH:MM (24h) or empty; `end` is
// empty for a point in time. `attending` names people from the itinerary's
// "Who's attending" list; `also` is anyone else (a customer, the stand
// builder). Strings rather than optional fields so the editor's rows are
// simple; empty means not set.
export type ItineraryItem = {
  id: string;
  start: string;
  end: string;
  type: ItineraryItemType;
  title: string;
  details: string;
  attending: string;
  also: string;
};

export type ItineraryDay = {
  // YYYY-MM-DD. Normally one of the event's days.
  date: string;
  // Which of the itinerary's cities the day is in, by name.
  city: string;
  // "Stand build", "Show day 1".
  title: string;
  note: string;
  items: ItineraryItem[];
};

// A labelled line in one of the itinerary's tables: a person and their
// role, "Venue" and its address, a contact and who they are.
export type ItineraryRow = {
  id: string;
  label: string;
  value: string;
  note: string;
};

export type ItineraryCity = {
  id: string;
  name: string;
  // Hex colour, used for the day headings in that city.
  color: string;
};

// The attendee itinerary for an event, as the CargoWise Event Itinerary
// Planner lays it out: the event header, its cities, who's attending, the
// venue and stand, optional contacts / shifts / shipping, then a timeline
// per day. itinerary.ts drafts one from the event and runs the checks.
export type EventItinerary = {
  // A line under the event name: the venue, the city, the theme.
  headerLine: string;
  cities: ItineraryCity[];
  // label = name, value = role.
  attendees: ItineraryRow[];
  // A note under the attendee list, e.g. the dress code.
  attendeesNote: string;
  // Venue, Stand, Opening hours, Badge collection… label = what, value =
  // where/when, note = the detail.
  venue: ItineraryRow[];
  contacts: ItineraryRow[];
  standShifts: ItineraryRow[];
  shipping: ItineraryRow[];
  days: ItineraryDay[];
  // The ids of the manual checks (MANUAL_CHECKS in itinerary.ts) ticked off.
  manualChecks: string[];
  updatedAt: string;
};

// Something a reader of the itinerary's SharePoint page added to one of its
// days, without being signed in to anything. Written by the page through
// Firestore's REST API to /itineraryPages/{token}/additions, where the
// rules take a create from anyone who holds the token and nothing else.
// Shown on the page straight away, marked as an addition, and listed in
// the itinerary editor, where the organiser folds it into the day or
// dismisses it. The same fields as an ItineraryItem, plus who added it.
export type ItineraryAddition = {
  id: string;
  date: string;
  start: string;
  end: string;
  type: ItineraryItemType;
  title: string;
  details: string;
  attending: string;
  // The reader's name, as they typed it.
  name: string;
  createdAt: string;
};

// An attendee's own travel and accommodation, entered on the itinerary's
// SharePoint page so the team can see who arrives when and where everyone
// is staying. Each attendee books their own; this is just the record of
// it. Written and updated by the page through Firestore's REST API to
// /itineraryPages/{token}/travel, free text throughout.
// ── Live event requests ──────────────────────────────────────────────────
// A request for the Live Events (video) team's support, submitted from the
// Live event request form on SharePoint (src/liveEventRequestForm.template
// .html, built by src/liveEventRequestExport.ts). The form writes one of
// these to /liveEventRequests through Firestore's REST API without signing
// in; the rules take the create only when `intakeToken` matches the token
// in /settings/liveEventIntake, so a form can be retired by rotating it.
// The Video team reviews them on their board's Live event requests panel.

export type LiveEventRequestStatus = "pending" | "approved" | "declined";

export type LiveEventDecision = {
  status: "approved" | "declined";
  // The team's message to the requester: a reason, next steps.
  note: string;
  decidedAt: string;
  decidedById: string;
  decidedByName: string;
};

export type LiveEventRequest = {
  id: string;
  // Everything the form captured, serialised; the shape is
  // LiveEventSubmission in src/liveEventRequests.ts. Kept as one string so
  // the form only ever writes string fields and the rules can cap its size.
  json: string;
  // Headline fields the form writes alongside, so the panel can list and
  // sort without parsing every submission.
  eventName: string;
  requesterName: string;
  requesterEmail: string;
  // YYYY-MM-DD, or "" when the date is still to be confirmed.
  eventDate: string;
  createdAt: string;
  status: LiveEventRequestStatus;
  intakeToken: string;
  // "team" when the Video team added the event themselves from the board
  // (already approved); missing or "form" when it came through the form.
  source?: "form" | "team";
  createdById?: string;
  createdByName?: string;
  // Set in Waypoint by the Video team.
  decision?: LiveEventDecision;
  teamNotes?: string;
  teamNotesUpdatedAt?: string;
  // Reserved for the confirmation email, once the Entra app can send one.
  confirmationSentAt?: string;
};

// The form's configuration, in /settings/liveEventIntake: the token baked
// into every downloaded copy of the form, where the live copy is on
// SharePoint, the mailboxes it names and the links behind its resource
// buttons (the runsheet templates and recording guides, hosted wherever
// the team keeps them).
// A period the Live Events Team isn't taking bookings for: the request
// form refuses dates inside it and the team's calendar shades it. Dates
// are YYYY-MM-DD, the end inclusive.
export type LiveEventBlackout = {
  id: string;
  start: string;
  end: string;
  reason: string;
  createdAt: string;
  createdById: string;
  createdByName: string;
};

// What the form reads back from /liveEventPublic/{token}: the blackouts
// without who set them.
export type PublicBlackout = Pick<LiveEventBlackout, "start" | "end" | "reason">;

// A public holiday: a day off for the people whose location observes it.
// Stored in /publicHolidays, managed by admins from Settings →
// Public holidays. It belongs to a country (ISO 3166-1 alpha-2, matched
// against Hub.countryCode) and, for a state or regional holiday, to some
// of that country's locations only. Who it applies to is worked out from
// people's locations (src/publicHolidays.ts), never stored.
export type PublicHoliday = {
  id: string;
  // YYYY-MM-DD.
  date: string;
  name: string;
  countryCode: string;
  // Hub ids the holiday is limited to. Missing or empty means every
  // location in the country.
  hubIds?: string[];
  createdAt: string;
  createdById?: string;
  createdByName?: string;
};

// A stretch of leave for one person, drawn on the Executive calendar
// beside campaign dates and events. Stored in /teamLeave. Two sources:
// "manual" ones are added and edited in Waypoint; "planner" ones are
// copied from the team's leave plan in Teams by the syncTeamLeave function
// (functions/src/teamLeave.ts) and are changed there, not here. Dates are
// YYYY-MM-DD, the end inclusive. Deliberately no leave type: the calendar
// says who is away and when, not why.
export type TeamLeave = {
  id: string;
  // The person's display name. Free text, since not everyone whose leave
  // matters is on Waypoint.
  name: string;
  // Their Designer id when they are, for the avatar.
  designerId?: string;
  start: string;
  end: string;
  // Optional line shown on hover: "Covering: Sam". For a planner entry,
  // the task's title.
  note?: string;
  source: "manual" | "planner";
  // The Planner task a synced entry came from.
  plannerTaskId?: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
};

// Who to list as the contact for one of the team's regular events (see
// TEAM_EVENT_PRESETS), keyed by the preset's name. Kept in settings rather
// than the source: the repo is public.
export type LiveEventPresetContact = { name: string; email: string };

export type LiveEventIntake = {
  presetContacts?: Record<string, LiveEventPresetContact>;
  token?: string;
  sharePointUrl?: string;
  teamEmail?: string;
  facilitiesEmail?: string;
  runsheetBlankUrl?: string;
  runsheetExampleUrl?: string;
  guideObsUrl?: string;
  guidePhoneUrl?: string;
  updatedAt?: string;
};

export type ItineraryTravel = {
  id: string;
  name: string;
  // "Mon 26 Oct, QF11 lands MIA 6:40pm"
  arrive: string;
  depart: string;
  // Hotel name and address, and the nights if they differ from the event.
  hotel: string;
  mobile: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

// ── Suggestions ────────────────────────────────────────────────────────
// Ideas and bug reports sent from Settings → Suggest a feature, stored in
// /suggestions. Everyone can send one; admins review them from the
// same section (and are emailed as each arrives, functions/src/index.ts).
export type SuggestionKind = "feature" | "improvement" | "bug";
export type SuggestionStatus = "new" | "planned" | "done" | "declined";

// ── Tools ──────────────────────────────────────────────────────────────
// A shared shortcut to something the whole team uses — a brand portal, an
// asset library, an internal app, a calculator. Anyone signed in can add
// one; they show as tiles on the Tools page and open in a new tab. Stored
// in /tools, shared by everyone, the same any-signed-in-user model as
// speakers.
export type Tool = {
  id: string;
  // What the tile is called.
  name: string;
  // Where it opens. A scheme is added on save if one is missing.
  url: string;
  // A line on what it's for, shown under the name. May be empty.
  description?: string;
  // The tile's glyph and its colour (an Icon name + tone). Default to the
  // link glyph on a sky tile when unset.
  icon?: import("./components/Icon").IconName;
  tone?: import("./components/Icon").IconTone;
  // Who added it, for the tile's footer.
  createdById?: string;
  createdByName?: string;
  createdAt: string;
};

// ── Newsletter planner ─────────────────────────────────────────────────
// The Newsletter planner (a tool built into Waypoint, on the Tools page)
// plans the month's newsletter in its three versions: Customer, Prospect
// and Partner. Each version of each month is a document in
// /newsletterPages/{shareToken}/issues, where the token is the planner's
// one random share token (NewsletterShare below). Members read and write
// them; so can the planner's SharePoint page, which carries the token, so
// teams outside Waypoint can edit the same plan without signing in. Prospect and Partner
// follow Customer: until someone changes one of them it shows the Customer
// version (see followsCustomer below). The layout is fixed: an overview, Article 1 and 2, the
// highlighted article, Article 3 and 4, then as many more as the month
// needs. See src/newsletter.ts.
export type NewsletterArticleStatus = "idea" | "drafting" | "review" | "ready";

export type NewsletterArticle = {
  id: string;
  title: string;
  // The article's copy for the email. May be empty.
  summary?: string;
  // The webpage the article links to. May be empty.
  url?: string;
  // Where the article's image is saved (SharePoint, the asset library).
  // May be empty.
  imageUrl?: string;
  // Its content tag ("Product update", "Case study"…): free text, offered
  // back from the tags already in use. May be empty.
  tag?: string;
  // The designer writing or supplying it.
  ownerId?: string;
  status: NewsletterArticleStatus;
};

export type NewsletterAudience = "customer" | "prospect" | "partner";

// Where the planner's issues live and where its SharePoint page is. One
// document, /settings/newsletterPage. The token is made the first time the
// planner is opened; anyone holding it (it's inside the SharePoint page)
// can read and edit the issues.
export type NewsletterShare = {
  shareToken?: string;
  sharePointUrl?: string;
  // Set once the issues planned before the token existed (kept in
  // /newsletters) have been copied under it. Until then every opening of
  // the planner tries the copy again.
  legacyCopied?: boolean;
  updatedAt?: string;
};

export type NewsletterIssue = {
  // The document id: "<month>_<audience>", e.g. "2026-12_customer".
  id: string;
  // The month it goes out, "YYYY-MM".
  month: string;
  // Which version of the month's newsletter this is.
  audience: NewsletterAudience;
  // The overview that opens the newsletter: its title, and its copy.
  overviewTitle?: string;
  overview: string;
  // The highlighted article, between Article 2 and Article 3.
  highlight: NewsletterArticle | null;
  // Article 1, 2, 3, 4… in order. A null is a slot nobody has filled yet;
  // the first four are always shown, later ones only once added.
  articles: (NewsletterArticle | null)[];
  // Academy 1 and Academy 2, the two articles that close the Customer and
  // Partner versions. The Prospect version has none.
  academy?: (NewsletterArticle | null)[];
  // Partner 1 and Partner 2, the two sections under the overview on the
  // Partner version only.
  partner?: (NewsletterArticle | null)[];
  // True on a Prospect or Partner document that still follows the Customer
  // version. Such a document holds only the sections that are the
  // version's own (Partner 1 and 2); everything else is read from the
  // Customer document. A version with no document at all follows too.
  followsCustomer?: boolean;
  updatedAt: string;
  updatedByName?: string;
};

export type Suggestion = {
  id: string;
  kind: SuggestionKind;
  title: string;
  details: string;
  // Where in Waypoint it applies, in the sender's words ("Social calendar",
  // "My Desk → Checklist"). May be empty.
  where: string;
  submittedById: string;
  submittedByName: string;
  submittedByEmail: string;
  createdAt: string;
  // The build it was sent from (versionLabel()), so a bug can be matched to
  // a version.
  appVersion: string;
  status: SuggestionStatus;
  // An admin's note on the decision. Kept with the suggestion.
  notes?: string;
  updatedAt?: string;
};

// Someone asking to be let into Waypoint, stored at /accessRequests/{uid}.
// Written by the requester once their email is verified (Firestore rules
// check the address against the token and the allowed domain), decided by
// an admin in Settings → Access requests. Approving creates their
// /designers profile, which is what actually grants access.
export type AccessRequestStatus = "pending" | "approved" | "declined";

export type AccessRequest = {
  // The requester's Firebase Auth UID, also the document id.
  id: string;
  name: string;
  email: string;
  status: AccessRequestStatus;
  createdAt: string;
  // Set when an admin decides.
  decidedAt?: string;
  decidedById?: string;
  decidedByName?: string;
  // The existing profile (a placeholder or seed designer) the account was
  // linked to on approval, if any.
  linkedProfileId?: string;
};
