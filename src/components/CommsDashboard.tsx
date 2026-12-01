import type { ReactNode } from "react";
import type { SocialPost } from "../types";
import type { SidebarView } from "./Sidebar";
import { socialStatusMeta } from "../constants";
import { socialPostTitle } from "../socialPosts";
import { formatShort, shiftIso, todayIso } from "../dates";
import { socialStatusTone } from "../statusTone";
import { Icon, type IconName, type IconTone } from "./Icon";
import { StatusChip } from "./pages/ItemPage";
import { LinkedInAnalyticsSection } from "./LinkedInInsights";
import { WebsiteCommsSection } from "./WebsiteInsights";

// The Comms Dashboard, opened from the Comms team's row in the sidebar:
// how the team's communications are landing, on one page.
// The Social calendar's month, LinkedIn's last 30 days for each company
// page, and the CargoWise and WiseTech Global websites from Google
// Analytics.

type Props = {
  socialPosts: SocialPost[];
  isSuperUser: boolean;
  onOpenSocialPost: (id: string) => void;
  onOpenView: (view: SidebarView) => void;
};

const OPEN_STATUSES = ["draft", "pending", "scheduled"];

export function CommsDashboard({ socialPosts, isSuperUser, onOpenSocialPost, onOpenView }: Props) {
  const today = todayIso();
  const in7 = shiftIso(today, 7);
  const month = today.slice(0, 7);
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: "long" });

  // ── Social calendar ────────────────────────────────────────────────────
  const monthPosts = socialPosts.filter(
    (p) => !(p.evergreen && !p.date) && (p.date ? p.date.slice(0, 7) : p.month) === month && p.status !== "cancelled",
  );
  const count = (status: string) => monthPosts.filter((p) => p.status === status).length;
  const goingOut = socialPosts
    .filter((p) => p.date && p.date >= today && p.date <= in7 && p.status !== "cancelled" && p.status !== "published")
    .sort((a, b) => a.date.localeCompare(b.date));
  const openPosts = monthPosts.filter((p) => OPEN_STATUSES.includes(p.status));
  const noDate = openPosts.filter((p) => !p.date).length;
  const noAsset = openPosts.filter((p) => !p.asset.trim()).length;

  const channels = new Map<string, SocialPost[]>();
  monthPosts.forEach((p) => channels.set(p.channel || "No channel", [...(channels.get(p.channel || "No channel") ?? []), p]));
  const byChannel = [...channels.entries()].sort((a, b) => b[1].length - a[1].length);
  const categories = new Map<string, number>();
  monthPosts.forEach((p) => categories.set(p.category || "No category", (categories.get(p.category || "No category") ?? 0) + 1));
  const byCategory = [...categories.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxCategory = Math.max(1, ...byCategory.map(([, n]) => n));

  return (
    <div className="an ex cd">
      {/* ── Social calendar ───────────────────────────────────────────── */}
      <Section
        eyebrow={`${monthName} · the plan`}
        title="Social calendar"
        summary={`${monthPosts.length} post${monthPosts.length === 1 ? "" : "s"} planned this month · ${count("published")} published · ${goingOut.length} going out in the next 7 days`}
      >
        <div className="an-stats ex-stats cd-stats">
          <Stat label="Planned this month" value={monthPosts.length} icon="calendar" tone="sky" onClick={() => onOpenView("socialCalendar")} />
          <Stat label="Published" value={count("published")} icon="checkmark" tone="mint" />
          <Stat label="Scheduled" value={count("scheduled")} icon="clock-circle" tone="violet" />
          <Stat label="Ready" value={count("pending")} icon="message-chat" tone="pale" />
          <Stat label="Draft" value={count("draft")} icon="file" tone="pale" />
          <Stat label="No date" value={noDate} icon="calendar" tone="peach" alert={noDate > 0} />
          <Stat label="No asset" value={noAsset} icon="folder" tone="peach" alert={noAsset > 0} />
        </div>
        <div className="an-grid ex-grid-3">
          <Panel
            title="Going out in the next 7 days"
            aside={
              <button type="button" className="link-btn" onClick={() => onOpenView("socialCalendar")}>
                Open the calendar
              </button>
            }
          >
            {goingOut.length === 0 ? (
              <Empty>Nothing going out in the next 7 days.</Empty>
            ) : (
              <ul className="ex-list">
                {goingOut.slice(0, 8).map((p) => (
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
            {goingOut.length > 8 && <p className="ex-more">and {goingOut.length - 8} more on the calendar</p>}
          </Panel>

          <Panel title="By channel" aside={`${monthName}, cancelled posts left out`}>
            {byChannel.length === 0 ? (
              <Empty>No posts planned this month.</Empty>
            ) : (
              <div className="an-table-wrap" tabIndex={0} role="region" aria-label="This month's posts by channel">
                <table className="an-table">
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th className="n">Planned</th>
                      <th className="n">Published</th>
                      <th className="n">Scheduled</th>
                      <th className="n">Ready</th>
                      <th className="n">Draft</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byChannel.map(([channel, posts]) => {
                      const n = (status: string) => posts.filter((p) => p.status === status).length;
                      return (
                        <tr key={channel}>
                          <td>
                            <b>{channel}</b>
                          </td>
                          <td className="n mono">{posts.length}</td>
                          <td className="n mono">{n("published")}</td>
                          <td className="n mono">{n("scheduled")}</td>
                          <td className="n mono">{n("pending")}</td>
                          <td className="n mono">{n("draft")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="By category" aside={`${monthName}'s posts`}>
            {byCategory.length === 0 ? (
              <Empty>No posts planned this month.</Empty>
            ) : (
              <ul className="ex-status-rows cd-categories">
                {byCategory.map(([category, n]) => (
                  <li key={category}>
                    <span title={category}>{category}</span>
                    <span className="ex-bar">
                      <i style={{ width: `${(n / maxCategory) * 100}%` }} />
                    </span>
                    <span className="ex-status-pct mono">{n}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </Section>

      {/* ── LinkedIn ──────────────────────────────────────────────────── */}
      <LinkedInAnalyticsSection socialPosts={socialPosts} from={shiftIso(today, -30)} to={today} rangeLabel="in the last 30 days" />

      {/* ── Websites ──────────────────────────────────────────────────── */}
      <WebsiteCommsSection isSuperUser={isSuperUser} onOpenSettings={() => onOpenView("settings")} />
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

function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="an-panel">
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
