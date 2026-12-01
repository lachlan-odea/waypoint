import { useMemo, type ReactNode } from "react";
import type { BigRock, Campaign, MarketingEvent, SocialPost, WorkspaceData } from "../types";
import type { SidebarView } from "./Sidebar";
import { PROJECT_STATUSES, projectStatusLabel, socialStatusMeta, brandColor } from "../constants";
import { PHASE_LABEL, campaignPhase } from "../campaigns";
import { UNATTRIBUTED, rockWork, unattributed } from "../bigRocks";
import { checklistDone, eventPhase, eventStatusMeta, followUpMissing, formatEventDates, formatUsd, EVENT_CHECKLIST } from "../events";
import { STAGE_LABEL, kitName, kitOf, kitState } from "../webinarKit";
import { socialPostTitle } from "../socialPosts";
import { formatShort, shiftIso, todayIso } from "../dates";
import { reviewState } from "../review";
import { campaignPhaseTone, eventStatusTone, projectStatusTone, socialStatusTone } from "../statusTone";
import { Icon, type IconName, type IconTone } from "./Icon";
import { StatusChip } from "./pages/ItemPage";
import { LinkedInDashboardSection } from "./LinkedInInsights";
import { WebsiteDashboardSection } from "./WebsiteInsights";

// The Executive Dashboard: the head of marketing's one page. The numbers
// across every team and programme, then the programmes themselves
// (campaigns, webinars, events), the Social calendar's month beside the
// project status mix, and how each team is tracking. Every row opens the
// thing it describes.

type Props = {
  workspace: WorkspaceData;
  campaigns: Campaign[];
  events: MarketingEvent[];
  socialPosts: SocialPost[];
  bigRocks: BigRock[];
  currentDesignerId: string;
  onOpenProject: (id: string) => void;
  onOpenCampaign: (id: string, tab?: string) => void;
  onOpenEvent: (id: string, tab?: string) => void;
  onOpenSocialPost: (id: string) => void;
  onOpenBoard: (workspaceId: string) => void;
  onOpenView: (view: SidebarView) => void;
  // The Campaigns page, already on its Webinars view.
  onOpenWebinars: () => void;
  // Opens the Big Rocks page on that rock (or UNATTRIBUTED for the work
  // on no rock).
  onOpenBigRocks: (rockId: string) => void;
};

export function Dashboard({ workspace, campaigns, events, socialPosts, bigRocks, onOpenCampaign, onOpenEvent, onOpenSocialPost, onOpenBoard, onOpenView, onOpenWebinars, onOpenBigRocks }: Props) {
  const today = todayIso();
  const in7 = shiftIso(today, 7);
  const in30 = shiftIso(today, 30);
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const lastMonth = shiftIso(`${month}-01`, -1).slice(0, 7);

  const designers = workspace.designers;
  const workspaces = useMemo(() => workspace.workspaces.slice().sort((a, b) => a.name.localeCompare(b.name)), [workspace.workspaces]);
  const designerName = (id: string) => designers.find((d) => d.id === id)?.name ?? "";

  // ── Projects ────────────────────────────────────────────────────────────
  const projects = useMemo(() => workspace.projects.filter((p) => !p.archived), [workspace.projects]);
  const live = useMemo(() => projects.filter((p) => (p.status ?? "active") === "active"), [projects]);
  const overdueProjects = live.filter((p) => p.dueDate && p.dueDate < today);
  const dueWeekProjects = live.filter((p) => p.dueDate && p.dueDate >= today && p.dueDate <= in7);
  const reviewProjects = live.filter((p) => reviewState(p) === "pending");
  const urgentProjects = live.filter((p) => p.priority === "Urgent");
  const unassigned = live.filter((p) => p.assigneeIds.length === 0);

  // ── Campaigns and webinars ─────────────────────────────────────────────
  const campaignRows = useMemo(() => campaigns.map((c) => ({ c, phase: campaignPhase(c, today), kit: kitOf(c) })), [campaigns, today]);
  const liveCampaigns = campaignRows.filter((r) => r.phase === "live" && !r.kit);
  const upcomingCampaigns = campaignRows.filter((r) => r.phase === "upcoming" && r.c.startDate <= in30 && !r.kit).sort((a, b) => a.c.startDate.localeCompare(b.c.startDate));
  const webinars = useMemo(() => campaignRows.filter((r) => r.kit).map((r) => ({ c: r.c, kit: r.kit!, st: kitState(r.kit!, today) })), [campaignRows, today]);
  const activeWebinars = webinars.filter((w) => !w.st.parked);
  const nextGoLive = activeWebinars.filter((w) => w.kit.goLive && w.kit.goLive >= today).sort((a, b) => a.kit.goLive.localeCompare(b.kit.goLive))[0];
  const stageCounts = useMemo(() => {
    const m = new Map<string, number>();
    activeWebinars.forEach((w) => m.set(w.kit.stage, (m.get(w.kit.stage) ?? 0) + 1));
    return m;
  }, [activeWebinars]);

  // ── Events ──────────────────────────────────────────────────────────────
  const eventRows = useMemo(() => events.map((e) => ({ e, phase: eventPhase(e, today) })), [events, today]);
  const liveEvents = eventRows.filter((r) => r.phase === "live");
  const upcomingEvents = eventRows.filter((r) => r.phase !== "cancelled" && r.e.startDate && r.e.startDate > today && r.e.startDate <= in30).sort((a, b) => a.e.startDate.localeCompare(b.e.startDate));
  const followUps = eventRows.map((r) => ({ ...r, missing: followUpMissing(r.e, today) })).filter((r) => r.missing.length > 0);
  const yearEvents = eventRows.filter((r) => r.phase !== "cancelled" && (r.e.startDate ? r.e.startDate.startsWith(year) : r.e.year === Number(year)));
  const spendYtd = yearEvents.reduce((s, r) => s + (r.e.investmentUsd ?? 0), 0);
  const comms = yearEvents.reduce((s, r) => s + (r.e.comms ?? 0), 0);
  const opps = yearEvents.reduce((s, r) => s + (r.e.opps ?? 0), 0);

  // ── Social ──────────────────────────────────────────────────────────────
  const monthPosts = useMemo(() => socialPosts.filter((p) => !(p.evergreen && !p.date) && (p.date ? p.date.slice(0, 7) : p.month) === month), [socialPosts, month]);
  const lastMonthPublished = socialPosts.filter((p) => p.status === "published" && (p.date ? p.date.slice(0, 7) : p.month) === lastMonth).length;
  const postsThisWeek = socialPosts.filter((p) => p.date && p.date >= today && p.date <= in7 && p.status !== "cancelled" && p.status !== "published").sort((a, b) => a.date.localeCompare(b.date));
  const openPosts = monthPosts.filter((p) => !["published", "cancelled", "onHold"].includes(p.status));
  const noDate = openPosts.filter((p) => !p.date);
  const noAsset = openPosts.filter((p) => !p.asset.trim());
  const socialByStatus = useMemo(() => {
    const m = new Map<string, number>();
    monthPosts.forEach((p) => m.set(p.status, (m.get(p.status) ?? 0) + 1));
    return m;
  }, [monthPosts]);

  // ── Teams ───────────────────────────────────────────────────────────────
  const teamRows = useMemo(
    () =>
      workspaces.map((w) => {
        const all = projects.filter((p) => p.workspaceId === w.id);
        const act = all.filter((p) => (p.status ?? "active") === "active");
        const people = new Set(act.flatMap((p) => p.assigneeIds));
        return {
          w,
          active: act.length,
          planning: all.filter((p) => p.status === "planning").length,
          paused: all.filter((p) => p.status === "paused").length,
          completed: all.filter((p) => p.status === "completed").length,
          overdue: act.filter((p) => p.dueDate && p.dueDate < today).length,
          dueWeek: act.filter((p) => p.dueDate && p.dueDate >= today && p.dueDate <= in7).length,
          review: act.filter((p) => reviewState(p) === "pending").length,
          people: people.size,
          perPerson: people.size ? act.length / people.size : act.length,
        };
      }),
    [workspaces, projects, today, in7],
  );
  const maxActive = Math.max(1, ...teamRows.map((t) => t.active));

  const statusMix = PROJECT_STATUSES.map((s) => ({ s, n: projects.filter((p) => (p.status ?? "active") === s.value).length }));

  // ── Big Rocks ───────────────────────────────────────────────────────────
  const isLiveProject = (p: { archived?: boolean; status?: string }) => !p.archived && ["active", "planning"].includes(p.status ?? "active");
  const rockWorks = bigRocks.map((r) => rockWork(r, { projects: workspace.projects, campaigns, socialPosts, events }));
  const rockRows = rockWorks
    .filter((w) => !w.rock.retired)
    .map((w) => ({
      w,
      live: w.projects.filter(isLiveProject).length,
      open: [...w.campaigns, ...w.webinars].filter((c) => campaignPhase(c, today) !== "finished").length,
      published: w.posts.filter((p) => p.status === "published").length,
    }));
  const offRock = unattributed(rockWorks, { projects: workspace.projects, campaigns }).projects.filter(isLiveProject).length;
  const maxRockLive = Math.max(1, offRock, ...rockRows.map((r) => r.live));

  return (
    <div className="an ex">
      {/* ── Big Rocks ─────────────────────────────────────────────────── */}
      <Section
        eyebrow="What the work is for"
        title="Big Rocks"
        summary={
          bigRocks.length
            ? `${rockRows.length} in play · ${offRock} live project${offRock === 1 ? "" : "s"} on no rock`
            : "The team's strategic priorities, once they're defined"
        }
      >
        {rockRows.length === 0 ? (
          <div className="an-panel ex-rocks">
            <div className="an-panel-body">
              <Empty>No Big Rocks defined yet. A super user sets them in Settings → Big Rocks; campaigns and projects can then be tagged with the rock they serve.</Empty>
            </div>
          </div>
        ) : (
          <div className="ex-rocks">
            {rockRows.map(({ w, live, open, published }) => (
              <button
                key={w.rock.id}
                type="button"
                className="ex-rock"
                style={{ ["--rock" as string]: w.rock.color } as React.CSSProperties}
                onClick={() => onOpenBigRocks(w.rock.id)}
                title={`${w.rock.name} on the Big Rocks page`}
              >
                <span className="ex-rock-head">
                  <b>{w.rock.name}</b>
                  {w.rock.description && <span className="ex-rock-desc">{w.rock.description}</span>}
                </span>
                <span className="ex-rock-nums">
                  <RockNum n={live} label="live projects" />
                  <RockNum n={open} label="open campaigns" />
                  <RockNum n={w.webinars.length} label="webinars" />
                  <RockNum n={published} label="posts published" />
                  <RockNum n={w.events.length} label="events" />
                </span>
                <span className="ex-rock-track" aria-hidden="true">
                  <i style={{ width: `${(live / maxRockLive) * 100}%` }} />
                </span>
              </button>
            ))}
            <button type="button" className="ex-rock ex-rock-none" onClick={() => onOpenBigRocks(UNATTRIBUTED)} title="Live work on no rock, on the Big Rocks page">
              <span className="ex-rock-head">
                <b>Not on any rock</b>
                <span className="ex-rock-desc">Live work nothing claims. Tag it from its Details tab.</span>
              </span>
              <span className="ex-rock-nums">
                <RockNum n={offRock} label="live projects" alert />
              </span>
              <span className="ex-rock-track" aria-hidden="true">
                <i style={{ width: `${(offRock / maxRockLive) * 100}%` }} />
              </span>
            </button>
          </div>
        )}
      </Section>

      {/* ── The numbers ────────────────────────────────────────────────── */}
      <div className="an-stats ex-stats">
        <Stat label="Live projects" value={live.length} icon="folder" tone="sky" onClick={() => onOpenView("analytics")} />
        <Stat label="Overdue" value={overdueProjects.length} icon="clock-circle" tone="peach" alert={overdueProjects.length > 0} />
        <Stat label="Due in 7 days" value={dueWeekProjects.length} icon="calendar" tone="pale" />
        <Stat label="Awaiting review" value={reviewProjects.length} icon="checkmark" tone="violet" />
        <Stat label="Live campaigns" value={liveCampaigns.length} icon="target" tone="mint" onClick={() => onOpenView("campaigns")} />
        <Stat label="Webinars in flight" value={activeWebinars.length} icon="presentation-board-chart-graph" tone="violet" onClick={onOpenWebinars} />
        <Stat label="Events in 30 days" value={upcomingEvents.length + liveEvents.length} icon="calendar" tone="sky" onClick={() => onOpenView("events")} />
        <Stat label="Posts this week" value={postsThisWeek.length} icon="message-chat" tone="pale" onClick={() => onOpenView("socialCalendar")} />
      </div>

      {/* ── Programmes ────────────────────────────────────────────────── */}
      <Section eyebrow="Campaigns, webinars, events and social" title="Programmes" summary={`What's live, what's next, and what's owed · ${monthPosts.length} post${monthPosts.length === 1 ? "" : "s"} planned this month, ${socialByStatus.get("published") ?? 0} published (${lastMonthPublished} all of last month)`}>
        <div className="an-grid ex-grid-4">
          <Panel title="Campaigns" aside={<button type="button" className="link-btn" onClick={() => onOpenView("campaigns")}>All campaigns</button>}>
            {liveCampaigns.length === 0 && upcomingCampaigns.length === 0 ? (
              <Empty>No campaigns live or launching in the next 30 days.</Empty>
            ) : (
              <ul className="ex-list">
                {liveCampaigns.map(({ c, phase }) => (
                  <CampaignRow key={c.id} c={c} phaseLabel={PHASE_LABEL[phase]} tone={campaignPhaseTone(phase)} today={today} ownerName={c.ownerId ? designerName(c.ownerId) : c.owner} onOpen={() => onOpenCampaign(c.id)} />
                ))}
                {upcomingCampaigns.slice(0, 5).map(({ c, phase }) => (
                  <CampaignRow key={c.id} c={c} phaseLabel={`Launches ${formatShort(c.startDate)}`} tone={campaignPhaseTone(phase)} today={today} ownerName={c.ownerId ? designerName(c.ownerId) : c.owner} onOpen={() => onOpenCampaign(c.id)} />
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Webinars"
            aside={
              <>
                {nextGoLive ? `Next go-live ${formatShort(nextGoLive.kit.goLive)} · ` : ""}
                <button type="button" className="link-btn" onClick={onOpenWebinars}>
                  All webinars
                </button>
              </>
            }
          >
            {activeWebinars.length === 0 ? (
              <Empty>No webinars in flight.</Empty>
            ) : (
              <>
                <div className="ex-stages">
                  {["proposed", "planning", "production", "promotion", "post"].map((s) => (
                    <span key={s} className={`ex-stage ${stageCounts.get(s) ? "on" : ""}`}>
                      <b className="mono">{stageCounts.get(s) ?? 0}</b>
                      {STAGE_LABEL[s]}
                    </span>
                  ))}
                </div>
                <ul className="ex-list">
                  {activeWebinars
                    .slice()
                    .sort((a, b) => (a.kit.goLive || "9999").localeCompare(b.kit.goLive || "9999"))
                    .slice(0, 6)
                    .map(({ c, kit, st }) => (
                      <li key={c.id}>
                        <button type="button" className="ex-row" onClick={() => onOpenCampaign(c.id)}>
                          <span className="ex-row-main">
                            <b>{kitName(c)}</b>
                            <span className="ex-row-sub">
                              {STAGE_LABEL[kit.stage]} · {st.done}/{st.total} sections
                              {kit.goLive ? ` · go-live ${formatShort(kit.goLive)}` : " · no go-live date"}
                              {kit.lead ? ` · ${designerName(kit.lead)}` : ""}
                            </span>
                          </span>
                          {st.health && <StatusChip status={st.health.k === "bad" ? "blocked" : st.health.k === "warn" ? "scheduled" : "live"}>{st.health.label}</StatusChip>}
                        </button>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </Panel>

          <Panel title="Events" aside={<button type="button" className="link-btn" onClick={() => onOpenView("events")}>All events</button>}>
            <div className="ex-minis">
              <Mini label={`Spend ${year}`} value={spendYtd ? `US$${formatUsd(spendYtd)}` : "—"} />
              <Mini label="Conversations" value={comms ? comms.toLocaleString() : "—"} />
              <Mini label="Opportunities" value={opps ? opps.toLocaleString() : "—"} />
              <Mini label="Follow-ups owed" value={String(followUps.length)} alert={followUps.length > 0} />
            </div>
            {liveEvents.length === 0 && upcomingEvents.length === 0 ? (
              <Empty>No events on or coming up in the next 30 days.</Empty>
            ) : (
              <ul className="ex-list">
                {[...liveEvents, ...upcomingEvents].slice(0, 6).map(({ e, phase }) => {
                  const done = checklistDone(e);
                  return (
                    <li key={e.id}>
                      <button type="button" className="ex-row" onClick={() => onOpenEvent(e.id)}>
                        <span className="ex-row-main">
                          <b>{e.name}</b>
                          <span className="ex-row-sub">
                            {formatEventDates(e)}
                            {e.location ? ` · ${e.location}` : ""} · checklist {done}/{EVENT_CHECKLIST.length}
                            {e.marketingLead ? ` · ${e.marketingLead}` : ""}
                          </span>
                        </span>
                        <StatusChip status={eventStatusTone(phase)}>{eventStatusMeta(phase).label}</StatusChip>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Social calendar" aside={<button type="button" className="link-btn" onClick={() => onOpenView("socialCalendar")}>Open the calendar</button>}>
            <div className="ex-minis">
              <Mini label="Published" value={String(socialByStatus.get("published") ?? 0)} />
              <Mini label="Scheduled" value={String(socialByStatus.get("scheduled") ?? 0)} />
              <Mini label="Ready" value={String(socialByStatus.get("pending") ?? 0)} />
              <Mini label="Draft" value={String(socialByStatus.get("draft") ?? 0)} />
              <Mini label="No date" value={String(noDate.length)} alert={noDate.length > 0} />
              <Mini label="No asset" value={String(noAsset.length)} alert={noAsset.length > 0} />
            </div>
            {postsThisWeek.length === 0 ? (
              <Empty>Nothing going out in the next 7 days.</Empty>
            ) : (
              <ul className="ex-list">
                {postsThisWeek.slice(0, 6).map((p) => (
                  <li key={p.id}>
                    <button type="button" className="ex-row" onClick={() => onOpenSocialPost(p.id)}>
                      <span className="mono ex-date">{formatShort(p.date)}</span>
                      <span className="ex-row-main">
                        <b>{socialPostTitle(p)}</b>
                        <span className="ex-row-sub">
                          {p.channel}
                          {p.category ? ` · ${p.category}` : ""}
                          {p.owner ? ` · ${p.owner}` : ""}
                        </span>
                      </span>
                      <StatusChip status={socialStatusTone(p.status)}>{socialStatusMeta(p.status).label}</StatusChip>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </Section>

      <LinkedInDashboardSection
        socialPosts={socialPosts}
        onOpenSocialPost={onOpenSocialPost}
        onOpenCalendar={() => onOpenView("socialCalendar")}
      />

      <WebsiteDashboardSection onOpenComms={() => onOpenView("commsDashboard")} />

      {/* ── Teams ─────────────────────────────────────────────────────── */}
      <Section eyebrow="Across the teams" title="Teams and projects" summary={`${live.length} live project${live.length === 1 ? "" : "s"} across ${workspaces.length} team${workspaces.length === 1 ? "" : "s"} · ${projects.length} on the boards in all`}>
        <div className="an-grid">
          <Panel title="By team" aside="Click a team to open its board">
            <div className="an-table-wrap" tabIndex={0} role="region" aria-label="Teams and projects by team">
              <table className="an-table ex-teams">
                <thead>
                  <tr>
                    <th>Team</th>
                    <th>Live</th>
                    <th className="n">Overdue</th>
                    <th className="n">Due 7d</th>
                    <th className="n">Review</th>
                    <th className="n">Planning</th>
                    <th className="n">On hold</th>
                    <th className="n">Done</th>
                    <th className="n">Per person</th>
                  </tr>
                </thead>
                <tbody>
                  {teamRows.map((t) => (
                    <tr key={t.w.id} onClick={() => onOpenBoard(t.w.id)} className="ex-clickable">
                      <td>
                        <b>{t.w.name}</b>
                      </td>
                      <td>
                        <span className="ex-bar" title={`${t.active} live`}>
                          <i style={{ width: `${(t.active / maxActive) * 100}%` }} />
                          <span className="mono">{t.active}</span>
                        </span>
                      </td>
                      <td className={`n mono ${t.overdue ? "late" : ""}`}>{t.overdue}</td>
                      <td className="n mono">{t.dueWeek}</td>
                      <td className="n mono">{t.review}</td>
                      <td className="n mono">{t.planning}</td>
                      <td className="n mono">{t.paused}</td>
                      <td className="n mono">{t.completed}</td>
                      <td className="n mono">{t.people ? t.perPerson.toFixed(1) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Project status" aside={`${live.length} live · ${urgentProjects.length} urgent · ${unassigned.length} unassigned`}>
            <div className="ex-statusbar" role="img" aria-label="Projects by status">
              {statusMix.map(({ s, n }) => {
                if (!n) return null;
                const share = projects.length ? n / projects.length : 0;
                return (
                  <span key={s.value} className={`ex-statusbar-seg wp-status ${projectStatusTone(s.value)}`} style={{ flex: n }} title={`${n} ${projectStatusLabel(s.value)} · ${Math.round(share * 100)}%`}>
                    {share >= 0.12 ? `${n} ${s.label}` : n}
                  </span>
                );
              })}
            </div>
            <ul className="ex-statusbar-legend">
              {statusMix.map(({ s, n }) => (
                <li key={s.value}>
                  <StatusChip status={projectStatusTone(s.value)}>{s.label}</StatusChip>
                  <span className="mono">
                    {n} · {projects.length ? Math.round((n / projects.length) * 100) : 0}%
                  </span>
                </li>
              ))}
            </ul>
            <div className="ex-minis">
              <Mini label="Overdue" value={String(overdueProjects.length)} alert={overdueProjects.length > 0} />
              <Mini label="Due in 7 days" value={String(dueWeekProjects.length)} />
              <Mini label="In review" value={String(reviewProjects.length)} />
              <Mini label="Urgent" value={String(urgentProjects.length)} alert={urgentProjects.length > 0} />
              <Mini label="Unassigned" value={String(unassigned.length)} alert={unassigned.length > 0} />
            </div>
          </Panel>
        </div>
      </Section>
    </div>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────

function Section({ eyebrow, title, summary, children }: { eyebrow: string; title: string; summary: string; children: ReactNode }) {
  return (
    <section className="an-section">
      <div className="an-section-head">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h2>{title}</h2>
        </div>
        <p className="an-summary">{summary}</p>
      </div>
      {children}
    </section>
  );
}

function Panel({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`an-panel ${className ?? ""}`}>
      <div className="an-panel-head">
        <h3>{title}</h3>
        {aside && <span className="an-panel-aside">{aside}</span>}
      </div>
      <div className="an-panel-body">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="an-empty">{children}</p>;
}

function Stat({ label, value, icon, tone, alert, onClick }: { label: string; value: number; icon: IconName; tone: IconTone; alert?: boolean; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} className={`an-stat ${alert ? "alert" : ""} ${onClick ? "ex-stat-btn" : ""}`} onClick={onClick}>
      <Icon name={icon} size={18} container="tile" tone={tone} />
      <div className="an-stat-text">
        <span className="an-stat-label">{label}</span>
        <span className="an-stat-value">{value.toLocaleString()}</span>
      </div>
    </Tag>
  );
}

// One figure on a Big Rock card. A zero is shown but recedes, so the eye
// lands on the rocks with work behind them.
function RockNum({ n, label, alert }: { n: number; label: string; alert?: boolean }) {
  return (
    <span className={`ex-rock-num ${n === 0 ? "zero" : ""} ${alert && n > 0 ? "alert" : ""}`}>
      <b className="mono">{n}</b>
      <small>{label}</small>
    </span>
  );
}

function Mini({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div className={`ex-mini ${alert ? "alert" : ""}`}>
      <span className="ex-mini-value mono">{value}</span>
      <span className="ex-mini-label">{label}</span>
    </div>
  );
}

function CampaignRow({ c, phaseLabel, tone, today, ownerName, onOpen }: { c: Campaign; phaseLabel: string; tone: ReturnType<typeof campaignPhaseTone>; today: string; ownerName: string; onOpen: () => void }) {
  const done = c.milestones.filter((m) => m.done).length;
  const next = c.milestones.filter((m) => !m.done && m.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    <li>
      <button type="button" className="ex-row" onClick={onOpen}>
        <i className="an-swatch" style={{ background: c.color || brandColor(c.brand) }} />
        <span className="ex-row-main">
          <b>{c.name}</b>
          <span className="ex-row-sub">
            {c.brand} · {done}/{c.milestones.length} milestones
            {next ? ` · next ${next.label} ${formatShort(next.date)}` : ""}
            {ownerName ? ` · ${ownerName}` : ""}
          </span>
        </span>
        <StatusChip status={tone}>{phaseLabel}</StatusChip>
      </button>
    </li>
  );
}
