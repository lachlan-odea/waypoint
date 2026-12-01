// The app's side of Google Analytics (functions/src/googleAnalytics.ts):
// which GA4 properties to read, the call a super user can make to read
// them now, and the documents the functions write for everyone to see.
// The app never talks to Google itself.

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { db, firebaseApp } from "./firebase";

const functions = getFunctions(firebaseApp, "us-central1");

// A website to report on. Keep in step with SiteConfig in
// functions/src/googleAnalytics.ts.
export type WebsiteSiteConfig = {
  id: string;
  name: string;
  // The GA4 property's number (Admin → Property details). "" until set.
  propertyId: string;
  // Only count this hostname, for a property that covers several sites.
  hostName?: string;
};

// The two sites the dashboards are for, offered in Settings until a super
// user saves their own list. Property IDs are entered there, not here.
export const DEFAULT_WEBSITE_SITES: WebsiteSiteConfig[] = [
  { id: "cargowise", name: "CargoWise", propertyId: "" },
  { id: "wisetech-global", name: "WiseTech Global", propertyId: "" },
];

export type WebsiteTotals = {
  users: number;
  newUsers: number;
  sessions: number;
  views: number;
  // Engaged sessions over sessions, 0–1.
  engagementRate: number;
  avgSessionSeconds: number;
};

// /googleAnalytics/site-{id}: a website's last 30 whole days.
export type WebsiteSite = {
  id: string;
  name: string;
  propertyId: string;
  hostName?: string | null;
  current: WebsiteTotals | null;
  // The 30 days before, for the change on each figure.
  previous: WebsiteTotals | null;
  // One entry per day, oldest first.
  daily: { date: string; sessions: number; users: number; views: number }[];
  topPages: { path: string; title: string; views: number; users: number }[];
  channels: { channel: string; sessions: number }[];
  updatedAt?: string;
};

// /googleAnalytics/status.
export type WebsiteStatus = {
  // The account the functions call Google as; it needs Viewer on each
  // property.
  serviceAccount?: string;
  lastSyncAt?: string;
  lastSyncSites?: number;
  lastSyncError?: string | null;
};

export type WebsiteData = {
  // null until the first read lands (or when the rules refuse it).
  status: WebsiteStatus | null;
  sites: WebsiteSite[];
  config: WebsiteSiteConfig[];
  error: string | null;
};

// Pages left out of the top-pages lists (matched on the start of the
// title). The sync already skips them; this hides them from numbers stored
// before it did. Keep in step with HIDDEN_PAGE_TITLES in
// functions/src/googleAnalytics.ts.
const HIDDEN_PAGE_TITLES = ["Newsletter Subscription"];

function withoutHiddenPages(site: WebsiteSite): WebsiteSite {
  const hidden = (title: string) => HIDDEN_PAGE_TITLES.some((t) => title.trim().toLowerCase().startsWith(t.toLowerCase()));
  return { ...site, topPages: (site.topPages ?? []).filter((p) => !hidden(p.title ?? "")) };
}

export function siteId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function cleanConfig(raw: unknown): WebsiteSiteConfig[] {
  if (!Array.isArray(raw)) return DEFAULT_WEBSITE_SITES;
  return raw
    .map((s) => {
      const site = (s ?? {}) as Partial<WebsiteSiteConfig>;
      const name = String(site.name ?? "").trim();
      const hostName = String(site.hostName ?? "").trim().toLowerCase();
      return {
        id: siteId(String(site.id ?? "") || name),
        name,
        propertyId: String(site.propertyId ?? "").replace(/\D/g, ""),
        ...(hostName ? { hostName } : {}),
      };
    })
    .filter((s) => s.name && s.id);
}

// Everything the functions publish about the websites, live, in the order
// the sites are listed in Settings.
export function useWebsiteAnalytics(): WebsiteData {
  const [status, setStatus] = useState<WebsiteStatus | null>(null);
  const [sites, setSites] = useState<WebsiteSite[]>([]);
  const [config, setConfig] = useState<WebsiteSiteConfig[]>(DEFAULT_WEBSITE_SITES);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: Error) => {
      console.warn("Google Analytics data not read", err);
      setError(err.message);
    };
    const stops = [
      onSnapshot(
        collection(db, "googleAnalytics"),
        (snap) => {
          setError(null);
          let nextStatus: WebsiteStatus = {};
          const nextSites: WebsiteSite[] = [];
          snap.docs.forEach((d) => {
            if (d.id === "status") nextStatus = d.data() as WebsiteStatus;
            else if (d.id.startsWith("site-")) nextSites.push(withoutHiddenPages(d.data() as WebsiteSite));
          });
          setStatus(nextStatus);
          setSites(nextSites);
        },
        fail,
      ),
      onSnapshot(
        doc(db, "settings", "googleAnalytics"),
        (snap) => setConfig(cleanConfig(snap.exists() ? snap.data().sites : undefined)),
        fail,
      ),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  const order = new Map(config.map((c, i) => [c.id, i]));
  const ordered = sites
    .slice()
    .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || a.name.localeCompare(b.name));
  return { status, sites: ordered, config, error };
}

export async function saveWebsiteSites(sites: WebsiteSiteConfig[]): Promise<void> {
  await setDoc(doc(db, "settings", "googleAnalytics"), { sites: cleanConfig(sites) });
}

export type WebsiteSyncSummary = { sites: number; warnings: string[] };

export async function websiteSyncNow(): Promise<WebsiteSyncSummary> {
  const call = httpsCallable<void, WebsiteSyncSummary>(functions, "googleAnalyticsSyncNow", { timeout: 120_000 });
  return (await call()).data;
}

// What a failed call should say on screen; the function phrases its own
// errors for people, so only the can't-reach-it case needs words here.
export function websiteErrorMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  const message = err instanceof Error ? err.message : String(err);
  const bareInternal = code === "functions/internal" && /^internal$/i.test(message.trim());
  if (code === "functions/not-found" || code === "functions/unavailable" || bareInternal) {
    return "The Google Analytics functions couldn't be reached. They probably haven't been deployed yet: run firebase deploy --only functions,firestore:rules.";
  }
  return message;
}

// ── Formatting ─────────────────────────────────────────────────────────

// 95 → "1m 35s".
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "–";
  const s = Math.round(seconds);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

// How a figure moved against the 30 days before: "+12.4%", or "" when
// there's nothing to compare with.
export function formatChange(now: number | undefined, before: number | undefined): string {
  if (now === undefined || before === undefined || before === 0) return "";
  const change = (now - before) / before;
  return `${change > 0 ? "+" : ""}${(change * 100).toFixed(1)}%`;
}
