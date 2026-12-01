import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_MONO, useChartTheme } from "../chartTheme";
import { formatCount, formatRate } from "../linkedin";
import {
  formatChange,
  formatDuration,
  useWebsiteAnalytics,
  type WebsiteSite,
  type WebsiteTotals,
} from "../googleAnalytics";
import { Icon, type IconName, type IconTone } from "./Icon";

// Google Analytics on the Executive and Comms dashboards. Both read what
// the nightly sync wrote (functions/src/googleAnalytics.ts): each website's
// last 30 whole days, the 30 before for comparison, its top pages and
// where the visits came from. As fresh as the last sync.

function shortDay(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function asOf(sites: WebsiteSite[]): string {
  const latest = sites.map((s) => s.updatedAt ?? "").sort().pop();
  if (!latest) return "";
  return new Date(latest).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

// Sites the sync has read at least once.
function sitesWithNumbers(sites: WebsiteSite[]): WebsiteSite[] {
  return sites.filter((s) => s.current);
}

function sum(sites: WebsiteSite[], pick: (t: WebsiteTotals) => number): number {
  return sites.reduce((t, s) => t + (s.current ? pick(s.current) : 0), 0);
}

// A page's title, or its path when the site gives every page the same one.
function pageName(p: WebsiteSite["topPages"][number]): string {
  return p.title && p.title !== "(not set)" ? p.title : p.path;
}

// ── Executive Dashboard ────────────────────────────────────────────────

type DashboardProps = {
  // The Comms Dashboard, where each site has its chart and full tables.
  onOpenComms: () => void;
};

// One panel per website: six numbers for the last 30 days and its three
// most-viewed pages. Before Google Analytics has been read the section is
// still there, saying where it has got to, so it's clear the numbers are
// on their way and where they'll be.
export function WebsiteDashboardSection({ onOpenComms }: DashboardProps) {
  const { status, sites, config, error } = useWebsiteAnalytics();
  const shown = sitesWithNumbers(sites);
  const configured = config.some((c) => c.propertyId);

  return (
    <section className="an-section">
      <div className="an-section-head">
        <div>
          <div className="eyebrow">Last 30 days · Google Analytics</div>
          <h2>Websites</h2>
        </div>
        <p className="an-summary">
          {shown.length > 0
            ? `${formatCount(sum(shown, (t) => t.users))} visitors · ${formatCount(sum(shown, (t) => t.views))} page views · as of ${asOf(shown)}`
            : "Visitors and page views for the CargoWise and WiseTech Global sites"}
        </p>
      </div>
      {shown.length === 0 && (
        <section className="an-panel">
          <div className="an-panel-body">
            <p className="an-empty">
              {error
                ? `Google Analytics couldn't be read (${error}).`
                : status === null
                  ? "Loading Google Analytics…"
                  : status.lastSyncError
                    ? status.lastSyncError
                    : configured
                      ? "The websites are set up but haven't been read yet. They fill in overnight, or a super user can read them now from Settings → Google Analytics."
                      : "Google Analytics isn't set up yet. A super user adds each website's GA4 property ID in Settings → Google Analytics."}{" "}
              <button type="button" className="link-btn" onClick={onOpenComms}>
                Open the Comms Dashboard
              </button>
            </p>
          </div>
        </section>
      )}
      <div className="an-grid">
        {shown.map((site) => {
          const now = site.current!;
          const before = site.previous ?? undefined;
          return (
            <section key={site.id} className="an-panel">
              <div className="an-panel-head">
                <h3>{site.name}</h3>
                <span className="an-panel-aside">
                  <button type="button" className="link-btn" onClick={onOpenComms}>
                    Open the Comms Dashboard
                  </button>
                </span>
              </div>
              <div className="an-panel-body">
                <div className="ex-minis">
                  <Mini label="Visitors" value={formatCount(now.users)} change={formatChange(now.users, before?.users)} />
                  <Mini label="New visitors" value={formatCount(now.newUsers)} change={formatChange(now.newUsers, before?.newUsers)} />
                  <Mini label="Sessions" value={formatCount(now.sessions)} change={formatChange(now.sessions, before?.sessions)} />
                  <Mini label="Page views" value={formatCount(now.views)} change={formatChange(now.views, before?.views)} />
                  <Mini label="Engagement rate" value={formatRate(now.engagementRate)} />
                  <Mini label="Average session" value={formatDuration(now.avgSessionSeconds)} />
                </div>
                {site.topPages.length > 0 && (
                  <>
                    <h4 className="li-ins-subhead">Top pages by views</h4>
                    <ul className="ex-list">
                      {site.topPages.slice(0, 3).map((p, i) => (
                        <li key={`${p.path}:${i}`}>
                          <div className="ex-row web-row">
                            <span className="ex-row-main">
                              <b>{pageName(p)}</b>
                              <span className="ex-row-sub">
                                {p.path} · {formatCount(p.users)} visitors
                              </span>
                            </span>
                            <span className="mono li-ins-figure">{formatCount(p.views)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function Mini({ label, value, change }: { label: string; value: string; change?: string }) {
  return (
    <div className="ex-mini">
      <span className="ex-mini-value mono">{value}</span>
      <span className="ex-mini-label">
        {label}
        {change ? ` · ${change}` : ""}
      </span>
    </div>
  );
}

// ── Comms Dashboard ────────────────────────────────────────────────────

type CommsProps = {
  // Super users are pointed at Settings to set it up; everyone else is
  // told who can.
  isSuperUser: boolean;
  onOpenSettings: () => void;
};

export function WebsiteCommsSection({ isSuperUser, onOpenSettings }: CommsProps) {
  const { status, sites, config, error } = useWebsiteAnalytics();
  const shown = sitesWithNumbers(sites);
  const configured = config.filter((c) => c.propertyId);

  return (
    <section className="an-section web-section">
      <div className="an-section-head">
        <div>
          <div className="eyebrow">Last 30 days · Google Analytics</div>
          <h2>Websites</h2>
        </div>
        <p className="an-summary">
          {shown.length > 0
            ? `${shown.map((s) => s.name).join(" and ")} · against the 30 days before · as of ${asOf(shown)}`
            : "Visitors, page views and where they came from, for the CargoWise and WiseTech Global sites"}
        </p>
      </div>

      {shown.length > 0 && status?.lastSyncError && isSuperUser && (
        <p className="field-hint warn">{status.lastSyncError}</p>
      )}

      {shown.length === 0 ? (
        <section className="an-panel">
          <div className="an-panel-body">
            <p className="an-empty">
              {error
                ? `Google Analytics couldn't be read (${error}).`
                : status === null
                  ? "Loading Google Analytics…"
                  : status.lastSyncError
                    ? status.lastSyncError
                    : configured.length > 0
                      ? "The websites are set up but haven't been read yet. They fill in overnight, or a super user can read them now from Settings → Google Analytics."
                      : "Google Analytics isn't set up yet. A super user adds each website's GA4 property ID in Settings → Google Analytics."}{" "}
              {isSuperUser && !error && status !== null && (
                <button type="button" className="link-btn" onClick={onOpenSettings}>
                  Open Settings
                </button>
              )}
            </p>
          </div>
        </section>
      ) : (
        shown.map((site) => <SiteBlock key={site.id} site={site} named={shown.length > 1} />)
      )}
    </section>
  );
}

function SiteBlock({ site, named }: { site: WebsiteSite; named: boolean }) {
  const now = site.current!;
  const before = site.previous ?? undefined;
  const maxChannel = Math.max(1, ...site.channels.map((c) => c.sessions));
  const channelTotal = site.channels.reduce((t, c) => t + c.sessions, 0);

  return (
    <div className="li-ins-page">
      {named && <h3 className="li-ins-pagename">{site.name}</h3>}
      <div className="an-stats">
        <Tile label="Visitors" value={formatCount(now.users)} change={formatChange(now.users, before?.users)} icon="group-user-people" tone="sky" />
        <Tile label="New visitors" value={formatCount(now.newUsers)} change={formatChange(now.newUsers, before?.newUsers)} icon="trending-up" tone="mint" />
        <Tile label="Sessions" value={formatCount(now.sessions)} change={formatChange(now.sessions, before?.sessions)} icon="graph-chart" tone="violet" />
        <Tile label="Page views" value={formatCount(now.views)} change={formatChange(now.views, before?.views)} icon="browser" tone="pale" />
        <Tile label="Engagement rate" value={formatRate(now.engagementRate)} icon="target" tone="peach" />
        <Tile label="Average session" value={formatDuration(now.avgSessionSeconds)} icon="clock-circle" tone="pale" />
      </div>
      <div className="an-grid">
        <Panel title="Sessions per day" aside={`${site.name} · last 30 days`}>
          {site.daily.length > 0 ? <DailySessions data={site.daily} /> : <p className="an-empty">No daily figures yet.</p>}
        </Panel>
        <Panel title="Where visits came from" aside="Sessions by channel">
          {site.channels.length === 0 ? (
            <p className="an-empty">No sessions in the last 30 days.</p>
          ) : (
            <ul className="ex-status-rows web-channels">
              {site.channels.map((c) => (
                <li key={c.channel}>
                  <span>{c.channel}</span>
                  <span className="ex-bar" title={`${c.sessions.toLocaleString()} sessions`}>
                    <i style={{ width: `${(c.sessions / maxChannel) * 100}%` }} />
                    <span className="mono">{formatCount(c.sessions)}</span>
                  </span>
                  <span className="ex-status-pct mono">{channelTotal ? Math.round((c.sessions / channelTotal) * 100) : 0}%</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Top pages by views" aside="Last 30 days">
        {site.topPages.length === 0 ? (
          <p className="an-empty">No page views in the last 30 days.</p>
        ) : (
          <div className="an-table-wrap" tabIndex={0} role="region" aria-label={`${site.name}: top pages by views`}>
            <table className="an-table li-ins-table">
              <thead>
                <tr>
                  <th>Page</th>
                  <th className="num">Views</th>
                  <th className="num">Visitors</th>
                </tr>
              </thead>
              <tbody>
                {site.topPages.map((p, i) => (
                  <tr key={`${p.path}:${i}`}>
                    <td>
                      <b>{pageName(p)}</b>
                      <span className="li-ins-meta">{p.path}</span>
                    </td>
                    <td className="num mono">{formatCount(p.views)}</td>
                    <td className="num mono">{formatCount(p.users)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function Panel({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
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

// A stat tile whose figure can carry its change on the 30 days before.
function Tile({ label, value, change, icon, tone }: { label: string; value: string; change?: string; icon: IconName; tone: IconTone }) {
  return (
    <div className="an-stat">
      <Icon name={icon} size={18} container="tile" tone={tone} />
      <div className="an-stat-text">
        <span className="an-stat-label">{label}</span>
        <span className="an-stat-value">
          {value}
          {change && <span className="an-stat-sub"> {change}</span>}
        </span>
      </div>
    </div>
  );
}

// One bar per day, one measure, so no legend: the panel's title names it.
function DailySessions({ data }: { data: WebsiteSite["daily"] }) {
  const theme = useChartTheme();
  const rows = data.map((d) => ({ ...d, label: shortDay(d.date) }));
  return (
    <div className="an-chart" style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -8 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={theme.grid} />
          <XAxis
            dataKey="label"
            interval={Math.max(0, Math.ceil(rows.length / 6) - 1)}
            tick={{ fontSize: 11, fill: theme.axisTick, fontFamily: CHART_MONO }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tickFormatter={(v: number) => formatCount(v)}
            tick={{ fontSize: 11, fill: theme.axisTick, fontFamily: CHART_MONO }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: theme.cursorFill }}
            contentStyle={theme.tooltipContentStyle}
            labelStyle={theme.tooltipLabelStyle}
            itemStyle={theme.tooltipItemStyle}
            formatter={(value, name) => [Number(value).toLocaleString(), name]}
          />
          <Bar dataKey="sessions" name="Sessions" fill={theme.bar} maxBarSize={16} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
