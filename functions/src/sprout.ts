// Sprout Social for the Social calendar: sending a calendar post to Sprout
// as a draft, and reading back how the posts on the linked profiles did,
// through Sprout's public API (https://api.sproutsocial.com/docs/).
//
// What Sprout's API does and doesn't allow shapes all of this:
//
// - It can only create a post as a draft (optionally with a time to go out
//   at). Someone still approves or schedules it in Sprout. It can't publish
//   straight away, and a post can't be changed or deleted afterwards.
// - It can't list what's on Sprout's calendar. Only a post created from
//   here can be looked up, by its id, so posts planned in Sprout show up in
//   Waypoint once they've been published, not before. The sync adds each
//   published post that isn't on the calendar yet as a published entry.
// - Published posts and their numbers come from the analytics endpoint,
//   for every network Sprout has a profile on. There are no webhooks, so
//   sproutNightlySync (and sproutSyncNow, on demand) asks.
//
// There is no sign-in. Sprout issues an API token to a user with its "API
// Permissions" (Settings → Global Features → API in Sprout), kept as the
// SPROUT_API_TOKEN secret: `firebase functions:secrets:set SPROUT_API_TOKEN`.
// Which Sprout profiles a channel goes to is /settings/sprout, edited by
// admins in Settings → Sprout Social.
//
// What's stored: /sprout/status (the account, its profiles and groups, when
// it was last read and what went wrong) and /sproutPostStats, one document
// per published post. Both are read-only to the app. /sproutPrivate holds
// the short-lived locks that stop a post being sent twice.

import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { ADMIN_EMAILS, ALLOWED_ORIGINS, isAdminDoc } from "./linkedin";
import { matchByText } from "./linkedinText";

const SPROUT_API_TOKEN = defineSecret("SPROUT_API_TOKEN");
const SPROUT_SECRETS = [SPROUT_API_TOKEN];

const REGION = "us-central1";
const API = "https://api.sproutsocial.com/v1";
const DAY_MS = 86_400_000;
// How far back posts are read.
const WINDOW_DAYS = 365;
// Sprout's page size for posts, and the most it returns for one query.
const PAGE_SIZE = 50;
const MAX_PAGES = 200;
// Sprout's limit of profiles in one request.
const MAX_PROFILES_PER_REQUEST = 100;

function db(): Firestore {
  return getFirestore();
}

const statusRef = () => db().doc("sprout/status");

// ── Stored shapes ──────────────────────────────────────────────────────
// Keep in step with src/sprout.ts.

type Profile = {
  id: number;
  // Sprout's name for the network: "linkedin_company", "twitter"…
  network: string;
  name: string;
  nativeName: string;
  groups: number[];
};

type Group = { id: number; name: string };

// /settings/sprout.channels: the Sprout group and profiles a Social
// calendar channel goes to.
type ChannelMapping = { channel: string; groupId: number; profileIds: number[] };

type Settings = { customerId: number | null; channels: ChannelMapping[] };

type Account = { customerId: number; customerName: string; profiles: Profile[]; groups: Group[] };

// ── Who's calling ──────────────────────────────────────────────────────

type Caller = { uid: string; name: string };

async function requireAdmin(req: CallableRequest<unknown>): Promise<Caller> {
  const auth = req.auth;
  if (!auth || auth.token.firebase?.sign_in_provider === "anonymous") {
    throw new HttpsError("unauthenticated", "Sign in to Waypoint first.");
  }
  const snap = await db().collection("designers").doc(auth.uid).get();
  const designer = (snap.data() ?? {}) as { name?: string; isAdmin?: boolean; isSuperUser?: boolean };
  const email = String(auth.token.email ?? "").toLowerCase();
  if (!isAdminDoc(designer) && !ADMIN_EMAILS.includes(email)) {
    throw new HttpsError("permission-denied", "Only admins can use Sprout Social from Waypoint.");
  }
  return { uid: auth.uid, name: (designer.name ?? "").trim() || email || "An admin" };
}

// ── Settings ───────────────────────────────────────────────────────────

function wholeNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(String(v ?? "").trim() || NaN);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function loadSettings(): Promise<Settings> {
  const snap = await db().doc("settings/sprout").get();
  const raw = (snap.data() ?? {}) as { customerId?: unknown; channels?: unknown };
  const channels: ChannelMapping[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(raw.channels) ? raw.channels : []) {
    const c = (entry ?? {}) as { channel?: unknown; groupId?: unknown; profileIds?: unknown };
    const channel = String(c.channel ?? "").trim();
    const groupId = wholeNumber(c.groupId);
    const profileIds = (Array.isArray(c.profileIds) ? c.profileIds : [])
      .map(wholeNumber)
      .filter((n): n is number => n !== null);
    const key = channel.toLowerCase();
    if (!channel || !groupId || profileIds.length === 0 || seen.has(key)) continue;
    seen.add(key);
    channels.push({ channel, groupId, profileIds: [...new Set(profileIds)] });
  }
  return { customerId: wholeNumber(raw.customerId), channels };
}

function sameChannel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// ── Talking to Sprout ──────────────────────────────────────────────────

class SproutError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
    what: string,
  ) {
    super(`Sprout ${what} failed: ${status} ${body.slice(0, 600)}`);
  }

  // The sentence Sprout gave, when the body is its usual JSON.
  get detail(): string {
    try {
      const j = JSON.parse(this.body) as { error?: unknown; message?: unknown };
      const e = j.error ?? j.message;
      return (typeof e === "string" ? e : e ? JSON.stringify(e) : "").trim().slice(0, 300);
    } catch {
      return "";
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One call to Sprout. Its limit is 60 requests a minute, refilled one a
// second, and it answers 202 while a result is still being put together;
// both are waited out a few times before giving up.
async function sprout<T>(path: string, what: string, body?: unknown): Promise<T> {
  const token = SPROUT_API_TOKEN.value().trim();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if ((res.status === 429 || res.status === 202) && attempt < 5) {
      await res.text();
      await sleep(3000 * (attempt + 1));
      continue;
    }
    if (!res.ok || res.status === 202) throw new SproutError(res.status, await res.text(), what);
    return (await res.json()) as T;
  }
}

// What to tell the person in the app when Sprout says no.
function explain(err: unknown): string {
  if (err instanceof HttpsError) return err.message;
  if (err instanceof SproutError) {
    const detail = err.detail ? ` Sprout said: ${err.detail}` : "";
    if (err.status === 401) {
      return "Sprout didn't accept the saved API token. Generate a new one in Sprout (Settings → Global Features → API) and store it with firebase functions:secrets:set SPROUT_API_TOKEN, then deploy the functions again.";
    }
    if (err.status === 403) {
      return `Sprout refused this for the token's user. They need the "API Permissions" permission, and the account has to have accepted Sprout's API terms.${detail}`;
    }
    if (err.status === 429) {
      return "Sprout's request limit has been reached for now. Try again in a few minutes.";
    }
    return `Sprout couldn't do that (${err.status}).${detail}`;
  }
  return err instanceof Error ? err.message : String(err);
}

function asHttpsError(err: unknown): HttpsError {
  if (err instanceof HttpsError) return err;
  logger.error("Sprout call failed", { error: String(err) });
  if (err instanceof SproutError) {
    const code =
      err.status === 401
        ? "failed-precondition"
        : err.status === 403
          ? "permission-denied"
          : err.status === 429
            ? "resource-exhausted"
            : "internal";
    return new HttpsError(code, explain(err));
  }
  return new HttpsError("internal", explain(err));
}

// The Sprout account the token belongs to, with its profiles and groups.
// A token can see more than one account; /settings/sprout.customerId picks
// one, otherwise it's the first.
async function loadAccount(settings: Settings): Promise<Account> {
  const clients = await sprout<{ data?: { customer_id?: number; name?: string }[] }>(
    "/metadata/client",
    "account lookup",
  );
  const all = (clients.data ?? []).filter((c) => wholeNumber(c.customer_id));
  const chosen = all.find((c) => c.customer_id === settings.customerId) ?? all[0];
  if (!chosen?.customer_id) {
    throw new HttpsError("failed-precondition", "The Sprout API token isn't attached to any Sprout account.");
  }
  const customerId = chosen.customer_id;
  const [profiles, groups] = await Promise.all([
    sprout<{
      data?: {
        customer_profile_id?: number;
        network_type?: string;
        name?: string;
        native_name?: string | null;
        groups?: number[];
      }[];
    }>(`/${customerId}/metadata/customer`, "profiles lookup"),
    sprout<{ data?: { group_id?: number; name?: string }[] }>(
      `/${customerId}/metadata/customer/groups`,
      "groups lookup",
    ),
  ]);
  return {
    customerId,
    customerName: String(chosen.name ?? "").trim() || `Account ${customerId}`,
    profiles: (profiles.data ?? [])
      .filter((p) => wholeNumber(p.customer_profile_id))
      .map((p) => ({
        id: p.customer_profile_id as number,
        network: String(p.network_type ?? ""),
        name: String(p.name ?? "").trim() || String(p.native_name ?? "").trim() || `Profile ${p.customer_profile_id}`,
        nativeName: String(p.native_name ?? ""),
        groups: (p.groups ?? []).filter((g) => wholeNumber(g)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.network.localeCompare(b.network)),
    groups: (groups.data ?? [])
      .filter((g) => wholeNumber(g.group_id))
      .map((g) => ({ id: g.group_id as number, name: String(g.name ?? "").trim() || `Group ${g.group_id}` }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function accountStatus(a: Account): Record<string, unknown> {
  return {
    connected: true,
    customerId: a.customerId,
    customerName: a.customerName,
    profiles: a.profiles,
    groups: a.groups,
  };
}

// ── Reading published posts ────────────────────────────────────────────

type ApiPost = {
  guid?: string;
  customer_profile_id?: number | string;
  network?: string;
  post_type?: string;
  created_time?: string;
  perma_link?: string;
  text?: string;
  metrics?: Record<string, number | null>;
};

const BASE_FIELDS = ["guid", "customer_profile_id", "network", "post_type", "created_time", "perma_link", "text"];

// The numbers asked for, most wanted first. Sprout's reference documents
// impressions and reactions for every network; the rest exist on most. A
// request Sprout turns down for naming something it doesn't know is tried
// again with less, so a renamed metric costs a column, not the whole sync.
const REQUESTS: { fields: string[]; metrics: string[]; note: string | null }[] = [
  {
    fields: BASE_FIELDS,
    metrics: [
      "lifetime.impressions",
      "lifetime.reactions",
      "lifetime.comments_count",
      "lifetime.shares_count",
      "lifetime.post_link_clicks",
      "lifetime.post_content_clicks",
      "lifetime.video_views",
    ],
    note: null,
  },
  {
    fields: BASE_FIELDS,
    metrics: ["lifetime.impressions", "lifetime.reactions", "lifetime.comments_count", "lifetime.shares_count"],
    note: "Sprout didn't accept the full set of post numbers, so clicks and video views weren't read.",
  },
  {
    fields: BASE_FIELDS,
    metrics: ["lifetime.impressions", "lifetime.reactions"],
    note: "Sprout only accepted impressions and reactions, so the other post numbers weren't read.",
  },
];

function ymd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// Every post the profiles published in the window, newest first.
async function listPosts(
  customerId: number,
  profileIds: number[],
  warnings: string[],
): Promise<ApiPost[]> {
  const now = Date.now();
  const range = `created_time.in(${ymd(now - WINDOW_DAYS * DAY_MS)}T00:00:00..${ymd(now + DAY_MS)}T23:59:59)`;
  const out: ApiPost[] = [];
  let shape = 0;
  for (let i = 0; i < profileIds.length; i += MAX_PROFILES_PER_REQUEST) {
    const chunk = profileIds.slice(i, i + MAX_PROFILES_PER_REQUEST);
    for (let page = 1; page <= MAX_PAGES; page++) {
      let res: { data?: ApiPost[]; paging?: { total_pages?: number } };
      for (;;) {
        try {
          res = await sprout(`/${customerId}/analytics/posts`, "posts read", {
            fields: REQUESTS[shape].fields,
            metrics: REQUESTS[shape].metrics,
            filters: [`customer_profile_id.eq(${chunk.join(", ")})`, range],
            sort: ["created_time:desc"],
            timezone: "UTC",
            limit: PAGE_SIZE,
            page,
          });
          break;
        } catch (err) {
          // Only the first page can be retried with less: later pages have
          // to match the ones already read.
          if (err instanceof SproutError && err.status === 400 && page === 1 && shape < REQUESTS.length - 1) {
            logger.warn("Sprout refused the post request; asking for less", { error: err.message });
            shape++;
            continue;
          }
          throw err;
        }
      }
      const rows = res.data ?? [];
      out.push(...rows);
      if (rows.length === 0 || page >= (res.paging?.total_pages ?? 1)) break;
      if (page === MAX_PAGES) {
        warnings.push(`Only the newest ${MAX_PAGES * PAGE_SIZE} posts were read; Sprout returns no more for one request.`);
      }
    }
  }
  const note = REQUESTS[shape].note;
  if (note) warnings.push(note);
  return out;
}

type StoredPost = {
  id: string;
  copy: string;
  date: string;
  channel: string;
  status: string;
  postUrl?: string;
  sproutPostIds?: string[];
};

function statsDocId(guid: string): string {
  return guid.replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 200);
}

const metric = (p: ApiPost, key: string): number | null => {
  const v = p.metrics?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

function sameLink(a: string | undefined, b: string | undefined): boolean {
  const flat = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "");
  return !!flat(a) && flat(a) === flat(b);
}

type SyncSummary = { profiles: number; posts: number; linked: number; added: number; warnings: string[] };

// The calendar day a post went out on. The calendar keeps plain dates, so
// this takes the team's time zone, the same one the nightly runs keep.
const calendarDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Sydney",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// A calendar entry's topic from the post's own words: its first line, cut
// at a word.
function topicFrom(text: string, fallback: string): string {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  if (!line) return fallback;
  if (line.length <= 80) return line;
  const cut = line.slice(0, 80);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : 80)}…`;
}

async function syncAll(): Promise<SyncSummary> {
  const settings = await loadSettings();
  const account = await loadAccount(settings);
  const summary: SyncSummary = { profiles: 0, posts: 0, linked: 0, added: 0, warnings: [] };

  // The profiles to read: every one a channel is linked to that the account
  // still has.
  const known = new Map(account.profiles.map((p) => [p.id, p]));
  const wanted = new Set<number>();
  for (const m of settings.channels) {
    for (const id of m.profileIds) {
      if (known.has(id)) wanted.add(id);
      else summary.warnings.push(`${m.channel}: profile ${id} is no longer in the Sprout account.`);
    }
  }
  const profileIds = [...wanted];
  summary.profiles = profileIds.length;

  if (profileIds.length > 0) {
    const posts = await listPosts(account.customerId, profileIds, summary.warnings);
    summary.posts = posts.length;

    const [postsSnap, statsSnap] = await Promise.all([
      db().collection("socialPosts").get(),
      db().collection("sproutPostStats").get(),
    ]);
    const stored: StoredPost[] = postsSnap.docs.map((d) => {
      const p = d.data() as Partial<StoredPost>;
      return {
        id: d.id,
        copy: String(p.copy ?? ""),
        date: String(p.date ?? ""),
        channel: String(p.channel ?? ""),
        status: String(p.status ?? ""),
        ...(p.postUrl ? { postUrl: String(p.postUrl) } : {}),
        ...(Array.isArray(p.sproutPostIds) ? { sproutPostIds: p.sproutPostIds.map(String) } : {}),
      };
    });
    const storedById = new Map(stored.map((s) => [s.id, s]));
    // Links made on earlier nights are kept, so a post that's since been
    // reworded on the calendar stays paired.
    const linkedBefore = new Map<string, string>();
    // Posts already put on the calendar once. One whose entry has since
    // been deleted there isn't added again.
    const addedBefore = new Set<string>();
    for (const d of statsSnap.docs) {
      const stat = d.data() as { postId?: string | null; addedToCalendar?: boolean };
      if (stat.postId && storedById.has(stat.postId)) linkedBefore.set(d.id, stat.postId);
      if (stat.addedToCalendar) addedBefore.add(d.id);
    }

    // A calendar post goes to several profiles, so it can be paired with
    // one Sprout post on each, but not two on the same profile.
    const taken = new Set<string>();
    const pairKey = (postId: string, profileId: number) => `${postId}:${profileId}`;
    for (const p of posts) {
      const before = linkedBefore.get(statsDocId(String(p.guid ?? "")));
      if (before) taken.add(pairKey(before, Number(p.customer_profile_id)));
    }

    const now = new Date().toISOString();
    const writer = db().bulkWriter();
    const write = (op: Promise<unknown>): void => {
      op.catch((err) => logger.warn("Sprout sync write failed", { error: String(err) }));
    };
    const calendarUpdates = new Map<string, Record<string, unknown>>();

    // Oldest first, so when one calendar post went out on several profiles
    // its live link is the first of them.
    const ordered = [...posts].sort((a, b) => String(a.created_time).localeCompare(String(b.created_time)));
    for (const p of ordered) {
      const guid = String(p.guid ?? "");
      const profileId = Number(p.customer_profile_id);
      if (!guid || !known.has(profileId)) continue;
      const docId = statsDocId(guid);
      const publishedAtMs = Date.parse(String(p.created_time ?? "")) || Date.now();
      const text = String(p.text ?? "");
      const publishedAt = new Date(publishedAtMs).toISOString();

      // Pair it with its calendar post: by a link made before, by a pasted
      // live link, or failing those by its opening words and date. (Sprout
      // doesn't say which draft a published post was, so a post sent from
      // here is found the same way.)
      let postId = linkedBefore.get(docId) ?? null;
      let addedNow = false;
      if (!postId) {
        const channels = settings.channels.filter((m) => m.profileIds.includes(profileId)).map((m) => m.channel);
        const open = stored.filter(
          (s) => channels.some((c) => sameChannel(c, s.channel)) && !taken.has(pairKey(s.id, profileId)),
        );
        postId =
          open.find((s) => sameLink(s.postUrl, p.perma_link))?.id ??
          matchByText(text, publishedAtMs, open);
        if (postId) {
          summary.linked++;
        } else if (channels.length > 0 && !addedBefore.has(docId)) {
          // It was planned in Sprout, not here: put it on the calendar as
          // a published post. The same post on the channel's next profile
          // then pairs with this entry instead of making another.
          postId = `sprout-${docId}`;
          const date = calendarDay.format(publishedAtMs);
          const entry: StoredPost = { id: postId, copy: text, date, channel: channels[0], status: "published" };
          if (p.perma_link) entry.postUrl = p.perma_link;
          stored.push(entry);
          storedById.set(postId, entry);
          addedNow = true;
          summary.added++;
          write(
            writer.set(db().collection("socialPosts").doc(postId), {
              id: postId,
              month: date.slice(0, 7),
              date,
              channel: channels[0],
              topic: topicFrom(text, `${known.get(profileId)?.name ?? "Sprout"} post`),
              copy: text,
              screenshot: "",
              asset: "",
              ctaLink: "",
              status: "published",
              notes: "",
              owner: "",
              evergreen: false,
              ...(p.perma_link ? { postUrl: p.perma_link } : {}),
              publishedAt,
              createdAt: now,
              source: "sprout",
            }),
          );
        }
      }
      if (postId && !addedNow) {
        const match = storedById.get(postId);
        const update = calendarUpdates.get(postId) ?? {};
        if (match && !match.postUrl && !update.postUrl && p.perma_link) update.postUrl = p.perma_link;
        // A draft sent from here has now gone out, so the calendar says so.
        const sentFromHere = (match?.sproutPostIds?.length ?? 0) > 0;
        if (sentFromHere && match && match.status !== "published" && match.status !== "cancelled" && !update.status) {
          update.status = "published";
          update.publishedAt = publishedAt;
        }
        if (Object.keys(update).length > 0) calendarUpdates.set(postId, update);
      }
      if (postId) taken.add(pairKey(postId, profileId));

      const impressions = metric(p, "lifetime.impressions");
      const reactions = metric(p, "lifetime.reactions");
      const comments = metric(p, "lifetime.comments_count");
      const shares = metric(p, "lifetime.shares_count");
      const linkClicks = metric(p, "lifetime.post_link_clicks");
      const clicks = linkClicks ?? metric(p, "lifetime.post_content_clicks");
      const interactions = (reactions ?? 0) + (comments ?? 0) + (shares ?? 0) + (clicks ?? 0);
      write(
        writer.set(
          db().collection("sproutPostStats").doc(docId),
          {
            guid,
            profileId,
            network: String(p.network ?? known.get(profileId)?.network ?? ""),
            kind: String(p.post_type ?? ""),
            postId,
            ...(addedNow ? { addedToCalendar: true } : {}),
            text: text.slice(0, 300),
            publishedAt,
            url: String(p.perma_link ?? ""),
            impressions,
            reactions,
            comments,
            shares,
            clicks,
            videoViews: metric(p, "lifetime.video_views"),
            engagement: impressions && impressions > 0 ? interactions / impressions : null,
            updatedAt: now,
          },
          { merge: true },
        ),
      );
    }
    for (const [postId, update] of calendarUpdates) {
      write(writer.update(db().collection("socialPosts").doc(postId), update));
    }
    await writer.close();
  }

  await statusRef().set(
    {
      ...accountStatus(account),
      lastSyncAt: new Date().toISOString(),
      lastSyncError: summary.warnings.length > 0 ? [...new Set(summary.warnings)].join(" ") : null,
      lastSyncPosts: summary.posts,
    },
    { merge: true },
  );
  return summary;
}

async function recordFailure(err: unknown): Promise<void> {
  await statusRef().set(
    {
      lastSyncAt: new Date().toISOString(),
      lastSyncError: explain(err),
      // A token Sprout turns away isn't a connection.
      ...(err instanceof SproutError && (err.status === 401 || err.status === 403) ? { connected: false } : {}),
    },
    { merge: true },
  );
}

// ── Functions ──────────────────────────────────────────────────────────

const callable = {
  region: REGION,
  cors: ALLOWED_ORIGINS,
  secrets: SPROUT_SECRETS,
  invoker: "public" as const,
};

// "Check the connection" and "Read now" in Settings and on the Performance
// tab: reads the account's profiles and groups, then every linked profile's
// posts.
export const sproutSyncNow = onCall({ ...callable, timeoutSeconds: 540 }, async (req) => {
  await requireAdmin(req);
  try {
    return await syncAll();
  } catch (err) {
    await recordFailure(err).catch(() => undefined);
    throw asHttpsError(err);
  }
});

// Every night, Sydney time, an hour after LinkedIn's. Does nothing until
// someone has checked the connection from Settings once.
export const sproutNightlySync = onSchedule(
  {
    schedule: "every day 04:00",
    timeZone: "Australia/Sydney",
    region: REGION,
    secrets: SPROUT_SECRETS,
    timeoutSeconds: 540,
  },
  async () => {
    const status = (await statusRef().get()).data() as { connected?: boolean } | undefined;
    if (!status?.connected) return;
    try {
      const summary = await syncAll();
      logger.info("Sprout posts synced", summary);
    } catch (err) {
      logger.error("Sprout sync failed", { error: String(err) });
      await recordFailure(err);
    }
  },
);

type DraftResponse = {
  data?: {
    customer_profile_id?: number | string;
    internal?: { publishing?: { publishing_post_id?: number | string; perma_link?: string } };
  }[];
};

// Send one Social calendar post to Sprout as a draft on every profile its
// channel is linked to, optionally with the time it should go out. Sprout
// makes one draft per profile. Nothing is public until someone approves or
// schedules the drafts in Sprout.
export const sproutCreateDraft = onCall({ ...callable, timeoutSeconds: 120 }, async (req) => {
  const caller = await requireAdmin(req);
  const data = (req.data ?? {}) as Record<string, unknown>;
  const postId = String(data.postId ?? "").trim();
  const channel = String(data.channel ?? "").trim();
  const text = String(data.text ?? "").trim();
  const scheduledAt = String(data.scheduledAt ?? "").trim();
  const again = data.again === true;
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(postId)) throw new HttpsError("invalid-argument", "That isn't a Social calendar post.");
  if (!text) throw new HttpsError("invalid-argument", "Add some copy first.");

  let scheduledTime: string | null = null;
  if (scheduledAt) {
    const ms = Date.parse(scheduledAt);
    if (!Number.isFinite(ms)) throw new HttpsError("invalid-argument", "That isn't a time Sprout can schedule for.");
    if (ms < Date.now() + 5 * 60_000) {
      throw new HttpsError("invalid-argument", "The time to go out has to be at least five minutes from now.");
    }
    // Sprout rounds seconds down to the minute.
    scheduledTime = `${new Date(ms).toISOString().slice(0, 16)}:00Z`;
  }

  try {
    const settings = await loadSettings();
    const mapping = settings.channels.find((m) => sameChannel(m.channel, channel));
    if (!mapping) {
      throw new HttpsError(
        "failed-precondition",
        `The "${channel || "(no channel)"}" channel isn't linked to any Sprout profiles yet. Link it in Settings → Sprout Social.`,
      );
    }
    const account = await loadAccount(settings);
    const profiles = mapping.profileIds
      .map((id) => account.profiles.find((p) => p.id === id))
      .filter((p): p is Profile => !!p && p.groups.includes(mapping.groupId));
    if (profiles.length === 0) {
      throw new HttpsError(
        "failed-precondition",
        `None of the profiles linked to ${mapping.channel} are in its Sprout group any more. Link it again in Settings → Sprout Social.`,
      );
    }

    // One send at a time per post, and not twice without being asked: a
    // double click must not leave two sets of drafts in Sprout.
    const postRef = db().collection("socialPosts").doc(postId);
    const lockRef = db().doc(`sproutPrivate/send-${postId}`);
    await db().runTransaction(async (tx) => {
      const [postSnap, lockSnap] = [await tx.get(postRef), await tx.get(lockRef)];
      const existing = (postSnap.data() as { sproutPostIds?: unknown[] } | undefined)?.sproutPostIds;
      if (!again && Array.isArray(existing) && existing.length > 0) {
        throw new HttpsError("already-exists", "This post has already been sent to Sprout. Open it there to change it.");
      }
      const lockedAt = (lockSnap.data() as { at?: number } | undefined)?.at ?? 0;
      if (Date.now() - lockedAt < 60_000) {
        throw new HttpsError("already-exists", "This post was sent to Sprout a moment ago. Check Sprout before sending it again.");
      }
      tx.set(lockRef, { at: Date.now(), uid: caller.uid });
    });

    let res: DraftResponse;
    try {
      res = await sprout<DraftResponse>(`/${account.customerId}/publishing/posts`, "draft creation", {
        group_id: mapping.groupId,
        customer_profile_ids: profiles.map((p) => p.id),
        is_draft: true,
        text,
        ...(scheduledTime ? { delivery: { scheduled_times: [scheduledTime], type: "SCHEDULED" } } : {}),
      });
    } catch (err) {
      // Nothing was created, so the next try shouldn't be held up.
      await lockRef.delete().catch(() => undefined);
      throw err;
    }

    const drafts = (res.data ?? [])
      .map((d) => ({
        id: String(d.internal?.publishing?.publishing_post_id ?? ""),
        profileId: Number(d.customer_profile_id),
        url: String(d.internal?.publishing?.perma_link ?? ""),
      }))
      .filter((d) => d.id);
    if (drafts.length === 0) {
      throw new HttpsError("internal", "Sprout accepted the post but didn't say which drafts it made. Check Sprout's calendar before sending again.");
    }
    // Sprout quietly leaves out a profile that can't take the post as it is.
    const made = new Set(drafts.map((d) => d.profileId));
    const skipped = profiles.filter((p) => !made.has(p.id)).map((p) => p.name);

    const sent = {
      sproutPostIds: drafts.map((d) => d.id),
      sproutUrl: drafts.find((d) => d.url)?.url ?? "",
      sproutSentAt: new Date().toISOString(),
      sproutScheduledAt: scheduledTime,
    };
    // A post that hasn't been saved yet has no document; the editor carries
    // these and writes them with its own save.
    await postRef.update(sent).catch((err) => {
      logger.info("Sprout draft ids not stored on the post yet", { postId, error: String(err) });
    });
    return {
      ...sent,
      profiles: profiles.filter((p) => made.has(p.id)).map((p) => p.name),
      skipped,
    };
  } catch (err) {
    throw asHttpsError(err);
  }
});
