import type { TourStep } from "./components/HelpTour";

// What the Help button walks through on each page. Keys are the sidebar
// views plus the three kinds of page, with "webinar" for a campaign that
// carries the kit. Targets are CSS selectors for parts of the page; a
// step whose target isn't on screen still shows, as a card in the middle.

export type Tour = { title: string; steps: TourStep[] };

const NEW: TourStep = {
  target: ".topbar .new-menu",
  title: "Create anything from + New",
  body: "Projects, campaigns, events and social posts all start here. A project opens its page straight away; a campaign, event or post opens its editor on its own page.",
};

const NAV: TourStep = {
  target: ".sidebar-nav",
  title: "Get around from the sidebar",
  body: "Teams are the boards (hover Comms for the Comms Dashboard); the views below them are the shared plans: Executive Dashboard (hover it for Big Rocks and its Calendar), Campaigns (hover it for Webinars), Events, the Social calendar, Analytics and the Archive. Drag a project card onto a team to move it there.",
};

const TOURS: Record<string, Tour> = {
  myDesk: {
    title: "My Desk",
    steps: [
      { target: ".item-band", title: "Your start page", body: "Built like a campaign page. The band has your day's numbers — live projects, overdue, due this week, for review, today's list — your teams, and on the right how long until your next deadline, or how much is overdue." },
      { target: ".item-tabs", title: "One tab each", body: "Overview is what needs attention. My work is every project assigned to you across every team. To Do is your private list. Campaigns appears when you own one or your projects feed one. Notifications is what people have sent you. The desk remembers the tab you were on." },
      { target: ".item-grid", show: "overview", title: "Overview", body: "Projects waiting on your review come first, with any of yours a reviewer has sent back; open one to approve it or say it needs work. Then high priority, overdue and due-soon cards, your next deadlines and, if you own campaigns, their milestones to tick off. Down the side: today's list and what needs you — mentions, replies and review decisions." },
      { target: ".mywork-section", show: "work", title: "My work", body: "Your projects from every team, high priority first, each card marked with its team. Switch to Kanban to see everything assigned to you by status — Planning, Active, On hold, Completed, Cancelled — and drag a card between columns to change its status; List puts one project per line, and its column headings sort it. In the grid, use Sort or drag a card to put them in your own order. Click a card to open the project." },
      { target: ".desk-panels", show: "checklist", title: "Your To Do list", body: "Everything you have to do, by when it's due: tasks assigned to you on any project, under the project's name, and your own ad hoc items. Tick a project task and it's ticked on the project. Add an ad hoc task with a day, or pick one of your projects to put it on today's list. Drag a task, or a whole project by the handle beside its name, to put the list in your own order; nobody else's changes. Unticked ad hoc items roll forward each morning; set a reminder to park one until its time arrives; done ones sweep themselves out after a fortnight." },
      { target: ".mydesk-notify", show: "notifications", title: "Notifications", body: "Mentions, replies, likes and review requests land here. Open one to jump to the project; clear them all when you've caught up." },
      { target: ".item-band .new-menu", title: "Create anything from + New", body: "The desk's buttons live in the band: Help for this tour, and + New for projects, campaigns, events and social posts. A project opens its page straight away; a campaign, event or post opens its editor on its own page." },
      NAV,
    ],
  },
  board: {
    title: "Team board",
    steps: [
      { target: ".topbar .search", title: "Find a project", body: "Search by title, client, brand or content type. The board filters as you type." },
      { target: ".camps-panel", title: "Campaigns this team feeds", body: "The campaigns any of this team's live projects contribute to, with their next milestone. Open one to see the whole campaign." },
      { target: ".team-section", title: "The team", body: "A column per person, you first, holding every active project they're on: a card from another board is labelled with its team. Anyone on leave says so under their name, with the day they're back; leave starting within a week shows too. Drag a card between columns to reassign it, onto your own column to claim it, or into Unassigned to free it up. Switch to Calendar for a month of when the team's projects and their tasks fall due, for everyone or one person. Your work across every team is on My Desk. Collapse the section with the arrow; it stays collapsed until you open it again." },
      { target: ".planning-section", title: "Planning, On hold, Completed", body: "Below the board, work that isn't live yet, work that's paused and work that's done. Collapse the ones you don't need; open a project to move it between stages." },
      NEW,
      NAV,
    ],
  },
  executiveDashboard: {
    title: "Executive Dashboard",
    steps: [
      { target: ".ex-rocks", title: "Big Rocks", body: "First, what the work is for: the team's strategic priorities, each with the live projects, open campaigns, published posts and events serving it, and how much live work is on no rock at all. Opens the Big Rocks page." },
      { target: ".ex-stats", title: "The numbers", body: "Across every team and programme: live projects, overdue, due this week, awaiting review, live campaigns, webinars in flight, events in the next 30 days and posts this week. Tiles with a pointer open the page behind them." },
      { target: ".ex-grid-4", title: "Programmes", body: "Live and launching campaigns with their next milestone, webinars by stage with each one's health, events with the year's spend, conversations, opportunities and follow-ups owed, and the Social calendar's month by status with what's going out this week. Every row opens the item. Below it, LinkedIn's last 30 days for each company page and each website's from Google Analytics; the Comms Dashboard has both in full." },
      { target: ".ex-teams", title: "Teams and projects", body: "One row per team: live work, overdue, due this week, in review, planning, on hold, done, and live projects per person. Click a team to open its board. Beside it, every project on the boards by status, with overdue, due, review, urgent and unassigned at a glance." },
      NEW,
    ],
  },
  commsDashboard: {
    title: "Comms Dashboard",
    steps: [
      { target: ".cd-stats", title: "The Social calendar's month", body: "How many posts are planned this month and where they've got to: published, scheduled, ready and draft, with the ones still missing a date or an asset in red. Below: what's going out in the next 7 days, and the month by channel and by category. Every row opens the post." },
      { target: ".li-ins-page", title: "LinkedIn", body: "Each company page's last 30 days: followers, new followers, impressions, clicks, reactions, comments, reposts and engagement rate, impressions day by day, and the posts that did best. Read from LinkedIn overnight; organic only." },
      { target: ".web-section", title: "Websites", body: "The CargoWise and WiseTech Global sites from Google Analytics: visitors, sessions and page views for the last 30 days with the change on the 30 before, sessions per day, where visits came from, and the top pages. An admin sets the properties up in Settings → Integrations." },
      NAV,
    ],
  },
  executiveCalendar: {
    title: "Executive calendar",
    steps: [
      { target: ".exc-away", title: "Who's away", body: "Everyone on leave today and anyone going in the next fortnight, with their dates, plus anyone off for a public holiday where they are and the holidays coming up. Shown only when there is something to show." },
      { target: ".exc-layers", title: "Choose what to see", body: "Events, campaign dates, leave and public holidays are layers: switch any off to thin the month out. The number on each is how many fall in the month you're on, and your choice is remembered." },
      { target: ".exc-cal .ler-cal-grid", title: "The month", body: "Events run as a dark bar across their days. Campaign dates are marked Launch or Ends, and a webinar's go-live is marked Live. Public holidays are the peach rows, tagged with the countries that observe them; hover one for where it is and who has the day off. Leave is the periwinkle row with the person's name, on working days. Click an event or a campaign date to open it." },
      { target: ".exc-cal .ler-cal-tools", title: "Adding leave", body: "Add leave here, or with the + on a day. Leave that came from the team's leave plan in Teams can't be edited here: change it in Teams and it follows." },
      NAV,
    ],
  },
  bigRocks: {
    title: "Big Rocks",
    steps: [
      { target: ".br-stats", title: "The numbers", body: "How many rocks are in play, how much of the live work — projects and campaigns — serves one, the webinars and posts attributed, and how much live work is on no rock. Click that last tile to see what it is." },
      { target: ".br-table", title: "The rocks", body: "One row per Big Rock: live projects as a bar, then every project, campaigns, webinars, posts (and how many are published) and events. A project counts when it's tagged with the rock or contributes to one of the rock's campaigns; posts, webinars and events follow from those. Click a row for its lists." },
      { target: ".br-detail", title: "What's been done for it", body: "The rock's projects (marked “via campaign” when they come through one), its campaigns and webinars, its social posts and its events. Every row opens the item. Tag a campaign or project with a rock from its Details tab; super users define the rocks from Manage Big Rocks or Settings." },
      NEW,
      NAV,
    ],
  },
  campaigns: {
    title: "Campaigns",
    steps: [
      { target: ".soc-toolbar", title: "Pick a month and a type", body: "Step through the months, filter by campaign type (Webinar is one of them) and choose evergreen or dated runs. The counts on the pills are for the month you're on." },
      { target: ".soc-tabs", title: "Cards, Calendar or Webinars", body: "Cards lists the month's campaigns with their milestones; Calendar puts the milestones on a day grid you can drag them around; Webinars is the webinar pipeline, tracker, results and speaker directory." },
      { target: ".camps-grid, .camps-cal, .wb-head", title: "The campaigns", body: "Open a campaign for its full page: overview, details, milestones and linked projects. A Webinar campaign gets the nine-section kit as well. Tick a milestone's diamond when it's happened." },
      { target: ".camps-upcoming", title: "Coming up", body: "What starts after this month, so the plan doesn't end at the edge of the calendar." },
      NEW,
    ],
  },
  events: {
    title: "Events",
    steps: [
      { target: ".ev-kpi-btn", title: "The year at a glance", body: "Upcoming, live now, done, needs follow-up, spend in US dollars and conversations to opportunities. The Live and Needs follow-up tiles are filters: click one to narrow the list." },
      { target: ".ev-filters", title: "Filter and search", body: "By status, division (CargoWise or Landside), region and marketing lead. Search matches names, places, people and campaign codes." },
      { target: ".soc-tabs", title: "List, Cards or Calendar", body: "A table grouped by month, cards by month, or a month grid where each event is a card like the Social calendar's. Your choice is remembered." },
      { target: ".ev-table, .soc-grid", title: "The events", body: "Open an event for its page: the Trade Events Workflow as a strip of nine sections, each with its tasks, plus the itinerary, results and links. Past events missing their feedback form, report or logged results are flagged as needing follow-up." },
      NEW,
    ],
  },
  socialCalendar: {
    title: "Social calendar",
    steps: [
      { target: ".soc-toolbar", title: "Months and tabs", body: "Step through the months. The tabs switch between the calendar, the Unscheduled tray and the Evergreen library of reusable copy." },
      { target: ".soc-filters", title: "Filter by channel, type and status", body: "Pills with counts for the month. Search dims the posts that don't match instead of hiding them, so a hit still reads against its week." },
      { target: ".soc-grid", title: "The month", body: "Each card is a post: the channel on its left edge, the status pill washing the card, the category, topic and owner. Drag a card to another day to reschedule; use + on a day to add a post there." },
      { target: ".soc-tray", title: "Unscheduled", body: "Posts planned for the month that don't have a day yet. Drop a card here to take it off the calendar." },
      NEW,
    ],
  },
  analytics: {
    title: "Analytics",
    steps: [
      { target: ".an-filters", title: "One row of filters", body: "Pick the team and the range; the quick pills set the common ranges. CSV and JSON export the filtered projects." },
      { target: ".an-stats", title: "The headline numbers", body: "Stat tiles for the section: counts turn red only when something is a problem, like overdue work or posts missing an asset. The gauges show tasks and milestones done." },
      { target: ".an-panel", title: "The charts", body: "Thin bars with the value at the end, so there's no axis to read. Hover a bar for its number. Further down: posts per month stacked by status, campaign milestones to watch and campaign progress." },
      NEW,
    ],
  },
  archived: {
    title: "Archive",
    steps: [
      { target: ".archive-filter", title: "Every team's archive", body: "Narrow to one team or see them all. Archived projects are filed away, not deleted: open one and click Unarchive to bring it back to its board." },
      { target: ".topbar .search", title: "Search the archive", body: "The same search as the board, across everything archived." },
      NEW,
    ],
  },
  project: {
    title: "Project",
    steps: [
      { target: ".item-band", title: "The project at a glance", body: "The name, team, brand and client, a countdown to the due date, status and priority chips, and the facts: due date, tasks done, who's assigned. Copy link shares the page." },
      { target: ".item-strip", title: "The lifecycle", body: "Planning, Active, On hold, Completed. Click a stage to move the project there." },
      { target: ".item-tabs", title: "Tabs", body: "Overview for the summary, Details for the full editor, Tasks to tick, rename and reorder, Comments for the thread with @-mentions, and Links for the project's files (paste a SharePoint, Frame.io or Figma link) and the campaigns and social posts it feeds." },
      { target: ".item-grid-top", title: "Status and Ready when", body: "Change status, due date, priority and team here. Ready when lists what has to be true before the project is done, with a Mark completed button once it all is." },
      { target: ".item-grid-bottom", title: "Links and Manage", body: "The brief, file links, linked campaigns and posts, and the duplicate, archive and delete controls. Right-click a card on the board for the same controls, with Open in new window, View tasks, Copy link and Recolour card." },
      NEW,
    ],
  },
  campaign: {
    title: "Campaign",
    steps: [
      { target: ".item-band", title: "The campaign at a glance", body: "Brand, type and phase, a countdown to launch or the end, and the facts: dates, milestones done, owner and linked projects. Open its page in the marketing activity portal from here, or use Copy link to share the page." },
      { target: ".item-strip", title: "Milestones as the strip", body: "Every milestone in date order, with its date and whether it's done, late or today. Click one to go to the Milestones tab." },
      { target: ".item-tabs", title: "Tabs", body: "Overview, Details (the editor, including milestones), Milestones to tick off, and the Projects doing the work." },
      { target: ".item-grid-main", title: "Up next and the schedule", body: "The next milestones to do, the campaign drawn as a timeline bar with its milestones and today, and the description." },
      { target: ".item-grid-bottom", title: "Manage", body: "Duplicate the campaign for a test or a template, work it as a webinar, or delete it." },
      NEW,
    ],
  },
  webinar: {
    title: "Webinar",
    steps: [
      { target: ".item-band", title: "The webinar at a glance", body: "Series and episode, type and delivery, a countdown to go-live, the stage and health, and the facts: go-live, recording, sections done, lead. Briefing document downloads sections 01, 02, 04 and 05 as Word, and Copy link shares the page. In a series, the episode pills switch episodes and Show all stacks every episode on the schedule." },
      { target: ".item-strip", title: "The nine kit sections", body: "Brief, Core message, Landing page, Speakers & assets, Runsheet, Pre-promo, Final checks, Post-promo, Results. Each shows its status and due date, counted back from go-live. Click one to open it." },
      { target: ".item-grid-main", title: "Schedule, details and team", body: "On the Overview: every section as a bar from start to due with the key dates above, the project-level details, and the team by role. Section owners come from these roles." },
      { target: ".item-grid-top", title: "Up next and activity", body: "The sections due soonest, and who did what recently." },
      { target: ".kit-sec-head, .item-tabs", title: "Working a section", body: "Inside a section: fill in its fields (speakers can be added from the speaker directory or saved to it), set its status and owner, change its due date if the kit's timing doesn't suit, tick off Ready when, and keep files, links and notes against it." },
      NEW,
    ],
  },
  event: {
    title: "Event",
    steps: [
      { target: ".item-band", title: "The event at a glance", body: "Division, region and financial year, a countdown to the event, the status and whether follow-up is owed, and the facts: dates, place, lead, workflow progress and spend. Generate or edit the itinerary from here." },
      { target: ".item-strip", title: "The workflow as the strip", body: "The nine sections of the Trade Events Workflow, from the go/no-go decision a year out to close-out, each with the date it is due. Click one to open its tasks. A WiseTech Global Major Event has its own twelve." },
      { target: ".item-tabs", title: "Tabs", body: "Overview, Details (the editor), Itinerary (the attendee plan, put on SharePoint as a page), Results, Projects, Files & links and Activity." },
      { target: ".kit-sec-head, .item-grid-main", title: "Working a section", body: "Inside a section: tick each task as it is done and give it an owner, a due date and a note. Where the workflow keeps an email to send or a contact, it is folded under the task with a Copy button. Set the section's status when it is finished." },
      NEW,
    ],
  },
};

export function tourFor(key: string): Tour | null {
  return TOURS[key] ?? null;
}
