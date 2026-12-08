import { useEffect, useMemo, useState } from "react";
import type {
  BigRock,
  Campaign,
  Designer,
  Project,
  SocialConfig,
  SocialPost,
  SocialPostStatus,
  Workspace,
} from "../types";
import { SOCIAL_CHANNELS, SOCIAL_POST_STATUSES } from "../constants";
import { todayIso } from "../dates";
import { readDraggedSocialPostId } from "../dnd";
import {
  deleteSocialPost,
  seedSocialPostsIfMissing,
  setSocialPost,
  subscribeSocialPosts,
} from "../firestore";
import { campaignOverlaps, milestonesOn, monthBounds } from "../campaigns";
import { publishCampaignPagesForPost } from "../campaignExport";
import { socialPostTitle } from "../socialPosts";
import { SocialPostCard } from "./SocialPostCard";
import { SocialPostModal } from "./SocialPostModal";
import { LinkedInPerformance } from "./LinkedInPerformance";
import { useLinkedIn } from "../linkedin";
import { SproutPerformance } from "./SproutPerformance";
import { useSprout } from "../sprout";
import { ExportCsvModal } from "./ExportCsvModal";
import {
  csvFileName,
  downloadCsv,
  socialPostsCsv,
  socialPostsInRange,
} from "../csvExport";
import { Icon } from "./Icon";
import { socialStatusTone } from "../statusTone";
import { CalendarRows } from "./calendarRows";

type Props = {
  // Only used for owner suggestions in the post editor.
  designers: Designer[];
  // Categories + company hashtags, managed from Settings → Social calendar.
  config: SocialConfig;
  // Marketing campaigns, owned by the Campaigns view; here they're drawn
  // inside the day cells when the overlay is on, read-only. Clicking a
  // campaign or milestone opens the Campaigns view — milestones are flagged
  // there, not from the post calendar.
  campaigns: Campaign[];
  onOpenCampaign: (campaignId: string) => void;
  // Board projects a post can link back to, with the teams that name them.
  projects: Project[];
  workspaces: Workspace[];
  // The team's Big Rocks, for the post editor's rock tags.
  bigRocks: BigRock[];
  // Open a project's detail window (rendered by App, over any view).
  onOpenProject: (projectId: string) => void;
  // A post another view asked us to open — the project window's "Social
  // posts" list hands over here. Consumed once the editor is up.
  focusPostId?: string | null;
  onFocusHandled?: () => void;
  // The header's + New → Social post and Export CSV, as request numbers
  // that change per click. Acted on once each, then cleared through the
  // callback.
  createRequest?: number;
  onCreateHandled?: () => void;
  exportRequest?: number;
  onExportHandled?: () => void;
  // Admins can publish a post straight to its LinkedIn page and
  // refresh the Performance tab on demand.
  isAdmin: boolean;
};

type Editing =
  | { mode: "create"; initial: Partial<SocialPost> }
  | { mode: "edit"; post: SocialPost };

// Per-browser preference: draw campaigns inside the day cells.
const OVERLAY_KEY = "waypoint.social.campaignOverlay";

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "true";
  } catch {
    return fallback;
  }
}

// Drop-target id for the Unscheduled tray. Not a date.
const UNSCHEDULED = "__unscheduled__";

// Category-filter value meaning "posts with no category set". The imported
// 2026 posts all start out this way, so it's the pill that finds them.
const NO_CATEGORY = "__none__";

function toggleIn<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

// Stable stand-in for "no posts yet" so the memos below don't see a fresh
// array (and recompute) on every render before the first snapshot.
const NO_POSTS: SocialPost[] = [];

// The one failure a teammate can't do anything about from inside the app:
// the /socialPosts rules haven't been deployed yet, so Firestore refuses
// every read and write. Say that plainly rather than echoing the SDK.
function isPermissionDenied(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? "";
  const message = err instanceof Error ? err.message : String(err);
  return code === "permission-denied" || /insufficient permissions/i.test(message);
}

function describeError(prefix: string, err: unknown): string {
  if (isPermissionDenied(err)) {
    return `${prefix}: Firestore is refusing access to the social calendar. The rules in firestore.rules (which add the socialPosts collection) need deploying to the wtg-waypoint project — Firebase console → Firestore → Rules, or “firebase deploy --only firestore:rules”.`;
  }
  return `${prefix}: ${err instanceof Error ? err.message : String(err)}`;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// YYYY-MM ± n months.
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

// The cells of a Monday-first month grid: null for the padding before the
// 1st and after the last day, otherwise the YYYY-MM-DD of that cell. Always
// a whole number of weeks. Monday-first matches the spreadsheet this
// calendar replaced, and the team's working week.
function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const leading = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = Array(leading).fill(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${month}-${String(d).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

// Stable card order inside a day: channel, then topic — so the two brand
// accounts' posts group together when both go out on the same day.
function sortPosts(a: SocialPost, b: SocialPost): number {
  const c = a.channel.localeCompare(b.channel);
  if (c !== 0) return c;
  return socialPostTitle(a).localeCompare(socialPostTitle(b));
}

export function SocialCalendar({
  designers,
  config,
  campaigns,
  onOpenCampaign,
  projects,
  workspaces,
  bigRocks,
  onOpenProject,
  focusPostId,
  onFocusHandled,
  createRequest,
  onCreateHandled,
  exportRequest,
  onExportHandled,
  isAdmin,
}: Props) {
  // The LinkedIn connection, the pages' numbers and each post's results,
  // for the Performance tab and the post editor.
  const linkedIn = useLinkedIn(true);
  const sprout = useSprout(true);
  // null until the first snapshot lands, so the empty state can't flash
  // before the import has been read.
  const [posts, setPosts] = useState<SocialPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  // "" means every channel.
  const [channelFilter, setChannelFilter] = useState("");
  const { categories, hashtags } = config;
  // Multi-select: an empty set means "everything". Categories use the full
  // label as the key, or NO_CATEGORY for posts without one.
  const [categoryFilter, setCategoryFilter] = useState<Set<string>>(
    () => new Set(),
  );
  const [statusFilter, setStatusFilter] = useState<Set<SocialPostStatus>>(
    () => new Set(),
  );
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"calendar" | "library" | "performance">("calendar");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [dropOver, setDropOver] = useState<string | null>(null);
  // The in-view import. App runs the same seed on sign-in, but silently;
  // this is the retry you can see, for when that first attempt was refused.
  const [importing, setImporting] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // The header's + New → Social post and Export CSV. Handled at render
  // time (setState-during-render is React's sanctioned way to derive
  // state) so the editor is up on the first paint. From the library tab a
  // new post starts as an evergreen one, as the old page button did.
  const [handledCreate, setHandledCreate] = useState(0);
  if (createRequest && createRequest !== handledCreate) {
    setHandledCreate(createRequest);
    setEditing({
      mode: "create",
      initial: {
        month,
        ...(tab === "library" ? { evergreen: true, status: "backlog" } : {}),
      },
    });
    queueMicrotask(() => onCreateHandled?.());
  }
  const [handledExport, setHandledExport] = useState(0);
  if (exportRequest && exportRequest !== handledExport) {
    setHandledExport(exportRequest);
    setExporting(true);
    queueMicrotask(() => onExportHandled?.());
  }
  // Bring the months' unscheduled posts along with the dated ones.
  const [exportUnscheduled, setExportUnscheduled] = useState(true);

  // Draw campaign milestones inside the day cells, so posts can be placed
  // around them.
  const [overlay, setOverlayState] = useState(() => readFlag(OVERLAY_KEY, true));
  // The campaign whose milestone is under the pointer, so the rest of its
  // milestones light up across the month.
  const [hoverCampaignId, setHoverCampaignId] = useState<string | null>(null);
  function setOverlay(on: boolean) {
    setOverlayState(on);
    try {
      localStorage.setItem(OVERLAY_KEY, String(on));
    } catch {
      // Storage unavailable — the toggle still works for this page load.
    }
  }

  useEffect(() => {
    return subscribeSocialPosts(
      (next) => {
        setPosts(next);
        setError(null);
      },
      (err) => {
        console.error(err);
        setError(describeError("Couldn't load the social calendar", err));
      },
    );
  }, []);

  // Honour a hand-off from the project window once the posts have loaded:
  // show the post's month behind the editor, then open it. Deferred a tick
  // so the calendar paints first and the editor opens over it, rather than
  // both appearing in one frame.
  useEffect(() => {
    if (!focusPostId || posts === null) return;
    const timer = window.setTimeout(() => {
      const post = posts.find((p) => p.id === focusPostId);
      if (post) {
        setTab(post.evergreen && !post.date ? "library" : "calendar");
        if (post.date) setMonth(post.date.slice(0, 7));
        else if (post.month) setMonth(post.month);
        setEditing({ mode: "edit", post });
      } else {
        setError("That post no longer exists — it may have been deleted.");
      }
      onFocusHandled?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [focusPostId, posts, onFocusHandled]);

  function writeError(err: unknown) {
    console.error("Social post write failed", err);
    setError(describeError("Save failed", err));
  }

  // ── campaigns ────────────────────────────────────────────────────────

  // Campaigns touching the month in view, narrowed by the channel pill (the
  // type / status / search filters are about posts and leave campaigns be).
  // Campaigns share the posts' category list, so the Type pills narrow them
  // too; the channel pill is about social accounts and leaves them alone.
  const monthCampaigns = useMemo(() => {
    const { from, to } = monthBounds(month);
    return campaigns
      .filter((c) => campaignOverlaps(c, from, to))
      .filter(
        (c) =>
          categoryFilter.size === 0 ||
          categoryFilter.has(c.category || NO_CATEGORY),
      );
  }, [campaigns, month, categoryFilter]);

  const projectTitleById = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((p) => map.set(p.id, p.title));
    return map;
  }, [projects]);

  const projectTitleFor = (post: SocialPost) =>
    post.projectId ? projectTitleById.get(post.projectId) : undefined;

  function openProject(projectId: string) {
    setEditing(null);
    onOpenProject(projectId);
  }

  // Every post in the range, whatever the filters on screen: an export is
  // for the plan as a whole.
  function exportCsv(from: string, to: string) {
    const rows = socialPostsInRange(all, from, to, exportUnscheduled);
    downloadCsv(
      csvFileName("social-calendar", from, to),
      socialPostsCsv(rows, (id) => projectTitleById.get(id)),
    );
    setExporting(false);
  }

  function importSpreadsheet() {
    setImporting(true);
    setImportNote(null);
    seedSocialPostsIfMissing()
      .then((n) => {
        setImportNote(
          n === 0
            ? "Nothing imported — the calendar already has posts."
            : `Imported ${n} posts from the 2026 spreadsheet.`,
        );
      })
      .catch((err) => {
        console.error("Social calendar import failed", err);
        setError(describeError("Import failed", err));
      })
      .finally(() => setImporting(false));
  }

  const all = posts ?? NO_POSTS;

  // Filter pills: the built-in channels first, then anything else in use.
  const channels = useMemo(() => {
    const seen = new Set<string>(SOCIAL_CHANNELS);
    const extra = all
      .map((p) => p.channel.trim())
      .filter((c) => c && !seen.has(c));
    return [...SOCIAL_CHANNELS, ...Array.from(new Set(extra)).sort()];
  }, [all]);

  const owners = useMemo(() => {
    const names = new Set<string>();
    all.forEach((p) => p.owner.trim() && names.add(p.owner.trim()));
    designers.forEach((d) => names.add(d.name));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [all, designers]);

  const q = query.trim().toLowerCase();

  const matchesChannel = (p: SocialPost) =>
    !channelFilter || p.channel.trim() === channelFilter;
  const matchesCategory = (p: SocialPost) =>
    categoryFilter.size === 0 ||
    categoryFilter.has(p.category || NO_CATEGORY);
  const matchesStatus = (p: SocialPost) =>
    statusFilter.size === 0 || statusFilter.has(p.status);
  // Search is the one filter that doesn't hide anything. Non-matching posts
  // stay on the calendar greyed out, so a hit is seen in the context of the
  // week around it rather than floating in an otherwise empty month.
  const matchesSearch = (p: SocialPost) =>
    !q ||
    [p.topic, p.copy, p.owner, p.notes, p.channel, p.category ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(q);

  // Channel + search: what the filter-pill counts are taken over, so they
  // tell you where your search actually hit.
  const searched = useMemo(
    () => all.filter((p) => matchesChannel(p) && matchesSearch(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, channelFilter, q],
  );

  // What the grid / library actually show: the pill filters, which hide, but
  // not the search, which only dims.
  const filtered = useMemo(
    () =>
      all.filter(
        (p) => matchesChannel(p) && matchesCategory(p) && matchesStatus(p),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all, channelFilter, categoryFilter, statusFilter],
  );

  // Does this post belong to the month in view? Dated posts by their date,
  // undated ones by the month they were filed under. Undated evergreen posts
  // are the library's, not the month's.
  const inMonth = (p: SocialPost) =>
    p.date ? p.date.slice(0, 7) === month : !p.evergreen && p.month === month;

  const monthPosts = useMemo(
    () => filtered.filter(inMonth),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, month],
  );

  // Posts the filter pills count over: the current tab's scope, with the
  // channel + search applied but ignoring the pill's own dimension — so the
  // counts don't collapse to zero the moment you pick one (same trick as the
  // Archive's team pills).
  const countScope = useMemo(
    () => searched.filter((p) => (tab === "library" ? p.evergreen : inMonth(p))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searched, tab, month],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    countScope.filter(matchesStatus).forEach((p) => {
      const key = p.category || NO_CATEGORY;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countScope, statusFilter]);

  const anyFilter =
    channelFilter !== "" ||
    q !== "" ||
    categoryFilter.size > 0 ||
    statusFilter.size > 0;

  function clearFilters() {
    setChannelFilter("");
    setQuery("");
    setCategoryFilter(new Set());
    setStatusFilter(new Set());
  }

  const byDate = useMemo(() => {
    const map = new Map<string, SocialPost[]>();
    monthPosts.forEach((p) => {
      if (!p.date) return;
      const list = map.get(p.date) ?? [];
      list.push(p);
      map.set(p.date, list);
    });
    map.forEach((list) => list.sort(sortPosts));
    return map;
  }, [monthPosts]);

  const unscheduled = useMemo(
    () => monthPosts.filter((p) => !p.date).sort(sortPosts),
    [monthPosts],
  );

  const library = useMemo(
    () =>
      filtered
        .filter((p) => p.evergreen)
        // Newest month first, so recently written copy is nearest the top.
        .sort((a, b) => b.month.localeCompare(a.month) || sortPosts(a, b)),
    [filtered],
  );

  // Legend counts ignore the status toggles themselves (see countScope).
  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    countScope.filter(matchesCategory).forEach((p) =>
      counts.set(p.status, (counts.get(p.status) ?? 0) + 1),
    );
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countScope, categoryFilter]);

  const cells = useMemo(() => monthGrid(month), [month]);
  const today = todayIso();

  // ── mutations ──────────────────────────────────────────────────────────

  function savePost(post: SocialPost) {
    setSocialPost(post).catch(writeError);
    // Its live link may have just appeared on a campaign's SharePoint page.
    const exists = all.some((p) => p.id === post.id);
    publishCampaignPagesForPost(
      post.id,
      campaigns,
      exists ? all.map((p) => (p.id === post.id ? post : p)) : [...all, post],
    );
    setEditing(null);
    // Follow a post that was saved onto a different month, or the modal
    // closing would look like the post vanished.
    if (post.date && post.date.slice(0, 7) !== month) {
      setMonth(post.date.slice(0, 7));
      setTab("calendar");
    }
  }

  function removePost(id: string) {
    deleteSocialPost(id).catch(writeError);
    publishCampaignPagesForPost(
      id,
      campaigns,
      all.filter((p) => p.id !== id),
    );
    setEditing(null);
  }

  // Drag-to-reschedule. Dropping on the tray clears the date but keeps the
  // post in the month being viewed.
  function reschedule(id: string, date: string) {
    const post = all.find((p) => p.id === id);
    if (!post || post.date === date) return;
    setSocialPost({
      ...post,
      date,
      month: date ? date.slice(0, 7) : month,
    }).catch(writeError);
  }

  function openCreate(initial: Partial<SocialPost>) {
    setEditing({ mode: "create", initial: { month, ...initial } });
  }

  // Reusing an evergreen post means a fresh, undated draft carrying its copy.
  // The library entry itself is left alone so it can be reused again.
  function reuse(post: SocialPost) {
    openCreate({
      channel: post.channel,
      topic: post.topic,
      copy: post.copy,
      asset: post.asset,
      ctaLink: post.ctaLink,
      status: "draft",
      evergreen: false,
      notes: `Reused from the evergreen library (${socialPostTitle(post)}).`,
    });
  }

  function dropHandlers(targetId: string) {
    return {
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDropOver(targetId);
      },
      onDragLeave: () =>
        setDropOver((cur) => (cur === targetId ? null : cur)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDropOver(null);
        const id = readDraggedSocialPostId(e);
        if (id) reschedule(id, targetId === UNSCHEDULED ? "" : targetId);
      },
    };
  }

  // ── render ─────────────────────────────────────────────────────────────

  const monthLabel = monthTitle(month);
  const libraryCount = all.filter((p) => p.evergreen).length;

  return (
    <section className="workspace-section soc">
      <div className="soc-toolbar">
        <div className="soc-monthnav">
          <button
            className="btn-mini"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Previous month"
            disabled={tab !== "calendar"}
          >
            <Icon name="chevron-left" size={16} />
          </button>
          <h2 className="soc-month-title">
            {tab === "library"
              ? "Evergreen library"
              : tab === "performance"
                ? "LinkedIn performance"
                : monthLabel}
          </h2>
          <button
            className="btn-mini"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            aria-label="Next month"
            disabled={tab !== "calendar"}
          >
            <Icon name="chevron-right" size={16} />
          </button>
          {tab === "calendar" && month !== today.slice(0, 7) && (
            <button className="btn-mini" onClick={() => setMonth(today.slice(0, 7))}>
              Today
            </button>
          )}
        </div>

        <div className="filter-quick soc-channels">
          <button
            className={channelFilter === "" ? "active" : ""}
            onClick={() => setChannelFilter("")}
          >
            All channels
          </button>
          {channels.map((c) => (
            <button
              key={c}
              className={channelFilter === c ? "active" : ""}
              onClick={() => setChannelFilter(c)}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="soc-toolbar-right">
          <input
            className="search soc-search"
            placeholder="Search posts…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {tab === "calendar" && (
            <label
              className="camp-overlay-toggle"
              title="Show campaign milestones inside the day cells, so posts can be scheduled around them. Hover one to light up the rest of its campaign."
            >
              <input
                type="checkbox"
                checked={overlay}
                onChange={(e) => setOverlay(e.target.checked)}
              />
              Campaigns
              {monthCampaigns.length > 0 && (
                <span className="soc-legend-count">{monthCampaigns.length}</span>
              )}
            </label>
          )}
          <div className="soc-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === "calendar"}
              className={tab === "calendar" ? "active" : ""}
              onClick={() => setTab("calendar")}
            >
              Calendar
            </button>
            <button
              role="tab"
              aria-selected={tab === "library"}
              className={tab === "library" ? "active" : ""}
              onClick={() => setTab("library")}
            >
              Evergreen{libraryCount > 0 ? ` (${libraryCount})` : ""}
            </button>
            <button
              role="tab"
              aria-selected={tab === "performance"}
              className={tab === "performance" ? "active" : ""}
              onClick={() => setTab("performance")}
            >
              Performance
            </button>
          </div>
        </div>
      </div>

      {posts !== null && all.length > 0 && tab !== "performance" && (
        <div className="soc-filters" role="group" aria-label="Filter by type">
          <span className="soc-filters-label">Type</span>
          <div className="filter-quick soc-types">
            <button
              className={categoryFilter.size === 0 ? "active" : ""}
              onClick={() => setCategoryFilter(new Set())}
            >
              All types
            </button>
            {categories.map((c) => {
              const active = categoryFilter.has(c.label);
              const count = categoryCounts.get(c.label) ?? 0;
              return (
                <button
                  key={c.id}
                  className={`soc-type-pill ${active ? "active" : ""} ${
                    count === 0 ? "empty" : ""
                  }`}
                  style={{ ["--category" as string]: c.color } as React.CSSProperties}
                  onClick={() =>
                    setCategoryFilter((cur) => toggleIn(cur, c.label))
                  }
                  aria-pressed={active}
                  title={
                    active
                      ? `Showing ${c.label} — click to remove`
                      : `Show ${c.label} posts`
                  }
                >
                  {c.short}
                  {count > 0 && <span className="soc-type-count">{count}</span>}
                </button>
              );
            })}
            <button
              className={`soc-type-pill none ${
                categoryFilter.has(NO_CATEGORY) ? "active" : ""
              } ${(categoryCounts.get(NO_CATEGORY) ?? 0) === 0 ? "empty" : ""}`}
              onClick={() =>
                setCategoryFilter((cur) => toggleIn(cur, NO_CATEGORY))
              }
              aria-pressed={categoryFilter.has(NO_CATEGORY)}
              title="Posts with no type set yet"
            >
              No type
              {(categoryCounts.get(NO_CATEGORY) ?? 0) > 0 && (
                <span className="soc-type-count">
                  {categoryCounts.get(NO_CATEGORY)}
                </span>
              )}
            </button>
          </div>
          {anyFilter && (
            <button className="link-btn soc-clear-filters" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}

      {error && <div className="banner">{error}</div>}
      {importNote && <div className="banner soc-import-note">{importNote}</div>}

      {posts === null && !error ? (
        <p className="muted">Loading the calendar…</p>
      ) : all.length === 0 ? (
        <div className="soc-empty">
          <h3>No posts yet</h3>
          <p className="muted">
            The 2026 social media calendar spreadsheet is bundled with the app
            and loads itself the first time someone signs in. If that didn't
            happen — usually because Firestore refused the write — import it
            here, or start from scratch with + New → Social post.
          </p>
          <div className="soc-empty-actions">
            <button
              className="primary"
              onClick={importSpreadsheet}
              disabled={importing}
            >
              {importing ? "Importing…" : "Import the 2026 spreadsheet"}
            </button>
            <button className="btn-mini" onClick={() => openCreate({})}>
              + New post
            </button>
          </div>
        </div>
      ) : tab === "performance" ? (
        <>
          <LinkedInPerformance
            linkedIn={linkedIn}
            posts={all}
            isAdmin={isAdmin}
            channelFilter={channelFilter}
            query={query}
            onOpenPost={(id) => {
              const post = all.find((x) => x.id === id);
              if (post) setEditing({ mode: "edit", post });
            }}
          />
          <SproutPerformance
            sprout={sprout}
            posts={all}
            isAdmin={isAdmin}
            channelFilter={channelFilter}
            query={query}
            onOpenPost={(id) => {
              const post = all.find((x) => x.id === id);
              if (post) setEditing({ mode: "edit", post });
            }}
          />
        </>
      ) : tab === "library" ? (
        <>
          <p className="muted small soc-summary">
            Reusable posts with an enduring message and an asset ready to go.
            Open one to edit it, or use it to start a new post with the same copy.
          </p>
          {q && library.length > 0 && (
            <p className="muted small soc-match-note">
              {(() => {
                const n = library.filter(matchesSearch).length;
                return n === 0
                  ? `Nothing in the library matches “${query.trim()}” — everything is greyed out.`
                  : `${n} of ${library.length} match “${query.trim()}” · the rest are greyed out`;
              })()}
            </p>
          )}
          {library.length === 0 ? (
            <p className="muted">
              {anyFilter
                ? "No evergreen posts match those filters."
                : "The library is empty. Tick “Keep in the evergreen library” on a post to file it here."}
            </p>
          ) : (
            <div className="soc-library">
              {library.map((p) => (
                <div key={p.id} className="soc-library-item">
                  <SocialPostCard
                    post={p}
                    categories={categories}
                    detailed
                    dimmed={!matchesSearch(p)}
                    projectTitle={projectTitleFor(p)}
                    onOpenProject={
                      p.projectId ? () => openProject(p.projectId!) : undefined
                    }
                    onClick={() => setEditing({ mode: "edit", post: p })}
                  />
                  <div className="soc-library-actions">
                    <span className="muted small">
                      Written {monthTitle(p.month || month)}
                    </span>
                    <button className="btn-mini" onClick={() => reuse(p)}>
                      Use this post
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="soc-summary">
            <span className="muted small">
              {monthPosts.length} post{monthPosts.length === 1 ? "" : "s"} in{" "}
              {monthLabel}
              {channelFilter ? ` on ${channelFilter}` : ""}
              {categoryFilter.size > 0
                ? ` · ${categoryFilter.size} type${categoryFilter.size === 1 ? "" : "s"}`
                : ""}
              {statusFilter.size > 0
                ? ` · ${statusFilter.size} status${statusFilter.size === 1 ? "" : "es"}`
                : ""}
              {q
                ? (() => {
                    const n = monthPosts.filter(matchesSearch).length;
                    return n === 0
                      ? ` · nothing matches “${query.trim()}” this month`
                      : ` · ${n} match${n === 1 ? "es" : ""} “${query.trim()}”, the rest greyed out`;
                  })()
                : " · drag a card to another day to reschedule it"}
            </span>
            {/* The legend doubles as the status filter: click a status to
                show only those posts, click again to drop it. */}
            <span
              className={`soc-legend ${statusFilter.size > 0 ? "filtering" : ""}`}
              role="group"
              aria-label="Filter by status"
            >
              {SOCIAL_POST_STATUSES.filter((s) => s.value !== "backlog").map(
                (s) => {
                  const active = statusFilter.has(s.value);
                  return (
                    <button
                      key={s.value}
                      type="button"
                      className={`soc-legend-item ${active ? "active" : ""}`}
                      onClick={() =>
                        setStatusFilter((cur) => toggleIn(cur, s.value))
                      }
                      aria-pressed={active}
                      title={
                        active
                          ? `Showing ${s.label} — click to remove`
                          : `Show only ${s.label} posts`
                      }
                    >
                      <span className={`soc-status wp-status ${socialStatusTone(s.value)}`}>
                        <span className="soc-status-label">{s.label}</span>
                      </span>
                      {statusCounts.get(s.value) ? (
                        <span className="soc-legend-count">
                          {statusCounts.get(s.value)}
                        </span>
                      ) : null}
                    </button>
                  );
                },
              )}
            </span>
          </div>

          <div
            className={`soc-grid ${hoverCampaignId ? "hovering" : ""}`}
            role="table"
            aria-label={monthLabel}
          >
            <div role="row" className="cal-row">
              {WEEKDAYS.map((d) => (
                <div key={d} className="soc-weekday" role="columnheader">
                  {d}
                </div>
              ))}
            </div>
            <CalendarRows cells={cells.map((iso, i) =>
              iso === null ? (
                <div key={`pad-${i}`} className="soc-cell pad" aria-hidden />
              ) : (
                <div
                  key={iso}
                  role="cell"
                  className={`soc-cell drop-target ${
                    iso === today ? "today" : ""
                  } ${isWeekend(iso) ? "weekend" : ""} ${
                    dropOver === iso ? "drop-over" : ""
                  }`}
                  {...dropHandlers(iso)}
                >
                  <div className="soc-cell-head">
                    <span
                      className="soc-day"
                      data-dow={WEEKDAYS[(new Date(`${iso}T00:00:00`).getDay() + 6) % 7]}
                    >
                      {Number(iso.slice(8))}
                    </span>
                    <button
                      className="soc-cell-add"
                      onClick={() => openCreate({ date: iso })}
                      title={`New post on ${iso}`}
                      aria-label={`New post on ${iso}`}
                    >
                      +
                    </button>
                  </div>
                  {overlay &&
                    (() => {
                      const marks = milestonesOn(monthCampaigns, iso);
                      if (marks.length === 0) return null;
                      return (
                        <div className="soc-cell-camps">
                          {marks.map(({ campaign: c, milestone: m }) => (
                            <button
                              key={m.id}
                              type="button"
                              className={`soc-cell-ms ${m.done ? "done" : ""} ${
                                hoverCampaignId === c.id ? "related" : ""
                              }`}
                              style={{
                                color: c.color,
                                borderColor: c.color,
                                ["--camp" as string]: c.color,
                              } as React.CSSProperties}
                              onClick={() => onOpenCampaign(c.id)}
                              onMouseEnter={() => setHoverCampaignId(c.id)}
                              onMouseLeave={() => setHoverCampaignId(null)}
                              onFocus={() => setHoverCampaignId(c.id)}
                              onBlur={() => setHoverCampaignId(null)}
                              title={`${c.name}: ${m.label}${
                                m.done ? " · done" : ""
                              } · open on the Campaigns page`}
                            >
                              <span className="camp-ms-diamond" aria-hidden />
                              <span className="soc-cell-ms-label">{m.label}</span>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  <div className="soc-cell-posts">
                    {(byDate.get(iso) ?? []).map((p) => (
                      <SocialPostCard
                        key={p.id}
                        post={p}
                        categories={categories}
                        dimmed={!matchesSearch(p)}
                        projectTitle={projectTitleFor(p)}
                        onOpenProject={
                          p.projectId
                            ? () => openProject(p.projectId!)
                            : undefined
                        }
                        onClick={() => setEditing({ mode: "edit", post: p })}
                      />
                    ))}
                  </div>
                </div>
              ),
            )} />
          </div>

          <div
            className={`soc-tray drop-target ${
              dropOver === UNSCHEDULED ? "drop-over" : ""
            }`}
            {...dropHandlers(UNSCHEDULED)}
          >
            <div className="section-head">
              <h2>Unscheduled</h2>
              <span className="muted small">
                Planned for {monthLabel} without a day yet · drop a card here to
                take it off the calendar
              </span>
            </div>
            {unscheduled.length === 0 ? (
              <p className="muted small">Everything this month has a date.</p>
            ) : (
              <div className="soc-tray-cards">
                {unscheduled.map((p) => (
                  <SocialPostCard
                    key={p.id}
                    post={p}
                    categories={categories}
                    detailed
                    dimmed={!matchesSearch(p)}
                    projectTitle={projectTitleFor(p)}
                    onOpenProject={
                      p.projectId ? () => openProject(p.projectId!) : undefined
                    }
                    onClick={() => setEditing({ mode: "edit", post: p })}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {editing && editing.mode === "create" && (
        <SocialPostModal
          mode="create"
          initial={editing.initial}
          channels={channels}
          owners={owners}
          categories={categories}
          hashtags={hashtags}
          projects={projects}
          workspaces={workspaces}
          bigRocks={bigRocks}
          linkedIn={linkedIn}
          sprout={sprout}
          isAdmin={isAdmin}
          onCancel={() => setEditing(null)}
          onSave={savePost}
          onOpenProject={openProject}
        />
      )}
      {editing && editing.mode === "edit" && (
        <SocialPostModal
          key={editing.post.id}
          mode="edit"
          initial={editing.post}
          channels={channels}
          owners={owners}
          categories={categories}
          hashtags={hashtags}
          projects={projects}
          workspaces={workspaces}
          bigRocks={bigRocks}
          linkedIn={linkedIn}
          sprout={sprout}
          isAdmin={isAdmin}
          onCancel={() => setEditing(null)}
          onSave={savePost}
          onDelete={() => removePost(editing.post.id)}
          onOpenProject={openProject}
        />
      )}

      {exporting && (
        <ExportCsvModal
          title="Export the Social calendar"
          month={month}
          count={(from, to) =>
            socialPostsInRange(all, from, to, exportUnscheduled).length
          }
          noun={(n) => (n === 1 ? "post" : "posts")}
          onExport={exportCsv}
          onCancel={() => setExporting(false)}
        >
          <label className="csv-option">
            <input
              type="checkbox"
              checked={exportUnscheduled}
              onChange={(e) => setExportUnscheduled(e.target.checked)}
            />
            Include unscheduled posts planned for these months
          </label>
          <p className="muted small" style={{ margin: 0 }}>
            Every post in the range comes along, whatever filters are on.
            Evergreen posts without a date stay out.
          </p>
        </ExportCsvModal>
      )}
    </section>
  );
}
