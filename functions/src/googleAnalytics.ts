// Google Analytics for the Comms and Executive dashboards: each website's
// last 30 days (visitors, sessions, page views, engagement), the 30 days
// before for comparison, a day-by-day series, its top pages and where the
// visits came from. Read from the GA4 Data API and written to Firestore for
// the app to show, the same arrangement as LinkedIn's statistics.
//
// There is no sign-in and no secret. The functions call Google as their own
// service account, so the set-up is to give that account the Viewer role
// on each GA4 property (Admin → Property access management) and to switch
// on the Google Analytics Data API for the Firebase project. Which
// properties to read is /settings/googleAnalytics, edited by super users in
// Settings → Google Analytics, which also shows the account's address once
// a first read has been tried.
//
// What's stored: /googleAnalytics/status (when it last ran, what went
// wrong, the service account's address) and /googleAnalytics/site-{id},
// one per website. Both are read-only to the app (firestore.rules).

import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import { getFirestore } from "firebase-admin/firestore";
import { GoogleAuth } from "google-auth-library";
import { ALLOWED_ORIGINS, SUPER_USER_EMAILS } from "./linkedin";

const REGION = "us-central1";
const API = "https://analyticsdata.googleapis.com/v1beta";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

const db = () => getFirestore();
const statusRef = () => db().doc("googleAnalytics/status");

// Keep in step with WebsiteSiteConfig in src/googleAnalytics.ts.
type SiteConfig = {
  id: string;
  name: string;
  // The GA4 property's number, as in Admin → Property details.
  propertyId: string;
  // Only count this hostname, for a property that covers several sites.
  hostName?: string;
};

type Totals = {
  users: number;
  newUsers: number;
  sessions: number;
  views: number;
  // Engaged sessions over sessions, 0–1.
  engagementRate: number;
  avgSessionSeconds: number;
};

type SyncSummary = { sites: number; warnings: string[] };

// Pages left out of the top-pages list: ones every visitor passes through
// that say nothing about what people came to read. Matched on the start of
// the page title, so "Newsletter Subscription | CargoWise" and
// "Newsletter Subscription | WiseTech Global" both go. They still count
// towards a site's totals. Keep in step with HIDDEN_PAGE_TITLES in
// src/googleAnalytics.ts, which hides them from numbers already stored.
const HIDDEN_PAGE_TITLES = ["Newsletter Subscription"];

// ── Who may run it ─────────────────────────────────────────────────────

async function requireSuperUser(req: CallableRequest<unknown>): Promise<void> {
  const auth = req.auth;
  if (!auth || auth.token.firebase?.sign_in_provider === "anonymous") {
    throw new HttpsError("unauthenticated", "Sign in to Waypoint first.");
  }
  const snap = await db().collection("designers").doc(auth.uid).get();
  const designer = (snap.data() ?? {}) as { isSuperUser?: boolean };
  const email = String(auth.token.email ?? "").toLowerCase();
  if (designer.isSuperUser !== true && !SUPER_USER_EMAILS.includes(email)) {
    throw new HttpsError("permission-denied", "Only super users can read Google Analytics from Waypoint.");
  }
}

// ── Settings ───────────────────────────────────────────────────────────

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

async function configuredSites(): Promise<SiteConfig[]> {
  const snap = await db().doc("settings/googleAnalytics").get();
  const raw = snap.exists ? (snap.data() as { sites?: unknown }).sites : undefined;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const sites: SiteConfig[] = [];
  for (const entry of raw) {
    const s = (entry ?? {}) as Partial<SiteConfig>;
    const name = String(s.name ?? "").trim();
    const propertyId = String(s.propertyId ?? "").trim();
    const id = slug(String(s.id ?? "") || name);
    if (!name || !id || !/^\d+$/.test(propertyId) || seen.has(id)) continue;
    seen.add(id);
    const hostName = String(s.hostName ?? "").trim().toLowerCase();
    sites.push({ id, name, propertyId, ...(hostName ? { hostName } : {}) });
  }
  return sites;
}

// ── Talking to Google ──────────────────────────────────────────────────

const auth = new GoogleAuth({ scopes: [SCOPE] });

async function serviceAccountEmail(): Promise<string> {
  try {
    return (await auth.getCredentials()).client_email ?? "";
  } catch {
    return "";
  }
}

type ReportRow = {
  dimensionValues?: { value?: string }[];
  metricValues?: { value?: string }[];
};
type Report = { rows?: ReportRow[] };

class AnalyticsError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`Google Analytics answered ${status}: ${detail}`);
  }
}

async function batchRunReports(propertyId: string, requests: object[]): Promise<Report[]> {
  const token = await auth.getAccessToken();
  const res = await fetch(`${API}/properties/${propertyId}:batchRunReports`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      detail = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? detail;
    } catch {
      // Not JSON: keep the start of whatever came back.
    }
    throw new AnalyticsError(res.status, detail);
  }
  return ((JSON.parse(text) as { reports?: Report[] }).reports ?? []) as Report[];
}

// What a failed read should say in Settings, in terms of what to fix.
function explain(err: unknown, site: SiteConfig, account: string): string {
  const who = account || "the functions' service account";
  if (err instanceof AnalyticsError) {
    if (err.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(err.detail)) {
      return "The Google Analytics Data API isn't switched on for the Firebase project. Enable it in the Google Cloud console (APIs & Services → Library), then read again.";
    }
    if (err.status === 403) {
      return `${site.name}: ${who} can't read property ${site.propertyId}. Add it as a Viewer in Google Analytics under Admin → Property access management.`;
    }
    if (err.status === 400 || err.status === 404) {
      return `${site.name}: Google Analytics didn't accept property ${site.propertyId} (${err.detail}). Check the number in Admin → Property details.`;
    }
    if (err.status === 429) {
      return `${site.name}: the property's Google Analytics quota is used up for now. It reads again tonight.`;
    }
    return `${site.name}: ${err.message}`;
  }
  return `${site.name}: ${err instanceof Error ? err.message : String(err)}`;
}

// ── Reading a site ─────────────────────────────────────────────────────

const num = (row: ReportRow, i: number): number => Number(row.metricValues?.[i]?.value ?? 0) || 0;
const dim = (row: ReportRow, i: number): string => row.dimensionValues?.[i]?.value ?? "";

function totalsOf(row: ReportRow | undefined): Totals | null {
  if (!row) return null;
  return {
    users: num(row, 0),
    newUsers: num(row, 1),
    sessions: num(row, 2),
    views: num(row, 3),
    engagementRate: num(row, 4),
    avgSessionSeconds: num(row, 5),
  };
}

async function syncSite(site: SiteConfig): Promise<void> {
  // The last 30 whole days, so today's part-day doesn't drag the end of
  // the chart down, and the 30 before them.
  const current = { startDate: "30daysAgo", endDate: "yesterday", name: "current" };
  const previous = { startDate: "60daysAgo", endDate: "31daysAgo", name: "previous" };
  const hostOnly = site.hostName
    ? [{ filter: { fieldName: "hostName", stringFilter: { matchType: "EXACT", value: site.hostName, caseSensitive: false } } }]
    : [];
  const dimensionFilter = hostOnly.length > 0 ? { dimensionFilter: hostOnly[0] } : {};
  const notHidden = HIDDEN_PAGE_TITLES.map((value) => ({
    notExpression: { filter: { fieldName: "pageTitle", stringFilter: { matchType: "BEGINS_WITH", value, caseSensitive: false } } },
  }));
  const pagesFilter = { dimensionFilter: { andGroup: { expressions: [...hostOnly, ...notHidden] } } };

  const [totals, daily, pages, channels] = await batchRunReports(site.propertyId, [
    {
      dateRanges: [current, previous],
      metrics: ["activeUsers", "newUsers", "sessions", "screenPageViews", "engagementRate", "averageSessionDuration"].map((name) => ({ name })),
      ...dimensionFilter,
    },
    {
      dateRanges: [current],
      dimensions: [{ name: "date" }],
      metrics: [{ name: "sessions" }, { name: "activeUsers" }, { name: "screenPageViews" }],
      orderBys: [{ dimension: { dimensionName: "date" } }],
      ...dimensionFilter,
    },
    {
      dateRanges: [current],
      dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
      metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
      limit: 10,
      ...pagesFilter,
    },
    {
      dateRanges: [current],
      dimensions: [{ name: "sessionDefaultChannelGroup" }],
      metrics: [{ name: "sessions" }],
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
      limit: 8,
      ...dimensionFilter,
    },
  ]);

  // With two date ranges, each row's last dimension names its range.
  const rangeRow = (name: string) =>
    (totals?.rows ?? []).find((r) => (r.dimensionValues ?? []).some((d) => d.value === name));

  await db()
    .doc(`googleAnalytics/site-${site.id}`)
    .set({
      id: site.id,
      name: site.name,
      propertyId: site.propertyId,
      hostName: site.hostName ?? null,
      current: totalsOf(rangeRow("current")),
      previous: totalsOf(rangeRow("previous")),
      daily: (daily?.rows ?? []).map((r) => {
        const d = dim(r, 0);
        return {
          date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
          sessions: num(r, 0),
          users: num(r, 1),
          views: num(r, 2),
        };
      }),
      topPages: (pages?.rows ?? []).map((r) => ({
        path: dim(r, 0),
        title: dim(r, 1),
        views: num(r, 0),
        users: num(r, 1),
      })),
      channels: (channels?.rows ?? []).map((r) => ({ channel: dim(r, 0), sessions: num(r, 0) })),
      updatedAt: new Date().toISOString(),
    });
}

async function syncAll(): Promise<SyncSummary> {
  const sites = await configuredSites();
  const account = await serviceAccountEmail();
  const summary: SyncSummary = { sites: 0, warnings: [] };

  for (const site of sites) {
    try {
      await syncSite(site);
      summary.sites++;
    } catch (err) {
      logger.warn("Google Analytics site not read", { site: site.id, error: String(err) });
      summary.warnings.push(explain(err, site, account));
    }
  }

  // A site taken off the list in Settings stops showing.
  const keep = new Set(sites.map((s) => `site-${s.id}`));
  const stored = await db().collection("googleAnalytics").get();
  await Promise.all(
    stored.docs.filter((d) => d.id.startsWith("site-") && !keep.has(d.id)).map((d) => d.ref.delete()),
  );

  await statusRef().set(
    {
      serviceAccount: account,
      lastSyncAt: new Date().toISOString(),
      lastSyncSites: summary.sites,
      // The same message once, when every site failed for the same reason.
      lastSyncError: summary.warnings.length > 0 ? [...new Set(summary.warnings)].join(" ") : null,
    },
    { merge: true },
  );
  return summary;
}

// ── Functions ──────────────────────────────────────────────────────────

export const googleAnalyticsSyncNow = onCall(
  { region: REGION, cors: ALLOWED_ORIGINS, invoker: "public", timeoutSeconds: 120 },
  async (req) => {
    await requireSuperUser(req);
    const sites = await configuredSites();
    if (sites.length === 0) {
      // Still record the service account, so Settings can show which
      // address to give access to before any property is entered.
      await statusRef().set({ serviceAccount: await serviceAccountEmail() }, { merge: true });
      throw new HttpsError("failed-precondition", "No website has a GA4 property ID yet. Add one, save, then read again.");
    }
    try {
      return await syncAll();
    } catch (err) {
      throw new HttpsError("internal", err instanceof Error ? err.message : String(err));
    }
  },
);

// Half an hour after LinkedIn's, so the two don't share a cold start.
export const googleAnalyticsNightlySync = onSchedule(
  { schedule: "every day 03:30", timeZone: "Australia/Sydney", region: REGION, timeoutSeconds: 120 },
  async () => {
    const summary = await syncAll();
    if (summary.warnings.length > 0) logger.warn("Google Analytics sync finished with warnings", summary);
  },
);
