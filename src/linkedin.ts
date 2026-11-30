// The app's side of the LinkedIn integration (functions/src/linkedin.ts):
// the calls a super user can make, and the documents the functions write
// for everyone to read. Nothing here ever holds LinkedIn's token; that
// stays in /linkedinPrivate, which the Firestore rules close to clients.

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { db, firebaseApp, firebaseConfig } from "./firebase";

const REGION = "us-central1";
const functions = getFunctions(firebaseApp, REGION);

// The address LinkedIn sends the admin back to after its consent screen. It
// has to be listed under the LinkedIn app's Auth → OAuth 2.0 settings.
export const LINKEDIN_REDIRECT_URL = `https://${REGION}-${firebaseConfig.projectId}.cloudfunctions.net/linkedinAuthCallback`;

// A LinkedIn page the connected member has a role on.
export type LinkedInOrganization = {
  id: string;
  name: string;
  vanityName?: string;
  roles: string[];
};

// /linkedin/status, written by the functions.
export type LinkedInStatus = {
  connected: boolean;
  // The LinkedIn member Waypoint acts as, and who connected them.
  memberName?: string;
  connectedByName?: string;
  connectedAt?: string;
  // ISO timestamps. Without a refresh date the sign-in simply ends at
  // accessExpiresAt and someone has to reconnect.
  accessExpiresAt?: string | null;
  refreshExpiresAt?: string | null;
  organizations?: LinkedInOrganization[];
  lastSyncAt?: string;
  lastSyncError?: string | null;
  lastSyncPosts?: number;
};

// Which LinkedIn page a Social calendar channel posts to.
export type LinkedInPageMapping = { channel: string; orgId: string };

// Keep in step with DEFAULT_PAGES in functions/src/linkedin.ts.
export const DEFAULT_LINKEDIN_PAGES: LinkedInPageMapping[] = [
  { channel: "CargoWise", orgId: "19179877" },
];

// /linkedin/page-{orgId}: a page's followers and its last 30 days.
export type LinkedInPage = {
  orgId: string;
  name: string;
  channels?: string[];
  followers?: number;
  followerGain30d?: number;
  impressions30d?: number;
  clicks30d?: number;
  reactions30d?: number;
  comments30d?: number;
  shares30d?: number;
  // Interactions over impressions, 0–1.
  engagement30d?: number;
  // One entry per day of the last 30, oldest first.
  daily?: {
    date: string;
    impressions: number;
    clicks: number;
    reactions: number;
    comments: number;
    shares: number;
  }[];
  postCount?: number;
  updatedAt?: string;
};

// /linkedinPostStats/{id}: one post on a page and how it has done so far.
export type LinkedInPostStats = {
  urn: string;
  orgId: string;
  // The Social calendar post it was matched to, if any.
  postId: string | null;
  text: string;
  kind: string;
  publishedAt: string;
  url: string;
  impressions?: number;
  uniqueImpressions?: number | null;
  clicks?: number;
  reactions?: number;
  comments?: number;
  shares?: number;
  // Clicks, reactions, comments and reposts over impressions, 0–1.
  engagement?: number;
  updatedAt?: string;
};

export type LinkedInData = {
  // null until the first read lands (or when the rules refuse it).
  status: LinkedInStatus | null;
  pages: LinkedInPage[];
  mappings: LinkedInPageMapping[];
  stats: LinkedInPostStats[];
  // Why nothing could be read, when that's the case.
  error: string | null;
};

function cleanMappings(raw: unknown): LinkedInPageMapping[] {
  if (!Array.isArray(raw)) return DEFAULT_LINKEDIN_PAGES;
  return raw
    .map((p) => ({
      channel: String((p as LinkedInPageMapping)?.channel ?? "").trim(),
      orgId: String((p as LinkedInPageMapping)?.orgId ?? "").trim(),
    }))
    .filter((p) => p.channel && /^\d+$/.test(p.orgId));
}

// Everything the functions publish about LinkedIn, live. `withStats` is off
// where only the connection matters (Settings), to skip the per-post
// collection.
export function useLinkedIn(withStats: boolean): LinkedInData {
  const [status, setStatus] = useState<LinkedInStatus | null>(null);
  const [pages, setPages] = useState<LinkedInPage[]>([]);
  const [mappings, setMappings] = useState<LinkedInPageMapping[]>(DEFAULT_LINKEDIN_PAGES);
  const [stats, setStats] = useState<LinkedInPostStats[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: Error) => {
      console.warn("LinkedIn data not read", err);
      setError(err.message);
    };
    const stops = [
      onSnapshot(
        collection(db, "linkedin"),
        (snap) => {
          setError(null);
          let nextStatus: LinkedInStatus = { connected: false };
          const nextPages: LinkedInPage[] = [];
          snap.docs.forEach((d) => {
            if (d.id === "status") nextStatus = d.data() as LinkedInStatus;
            else if (d.id.startsWith("page-")) nextPages.push(d.data() as LinkedInPage);
          });
          setStatus(nextStatus);
          setPages(nextPages.sort((a, b) => a.name.localeCompare(b.name)));
        },
        fail,
      ),
      onSnapshot(
        doc(db, "settings", "linkedin"),
        (snap) => setMappings(cleanMappings(snap.exists() ? snap.data().pages : undefined)),
        fail,
      ),
    ];
    if (withStats) {
      stops.push(
        onSnapshot(
          collection(db, "linkedinPostStats"),
          (snap) => setStats(snap.docs.map((d) => d.data() as LinkedInPostStats)),
          fail,
        ),
      );
    }
    return () => stops.forEach((stop) => stop());
  }, [withStats]);

  return { status, pages, mappings, stats, error };
}

export async function saveLinkedInPages(pages: LinkedInPageMapping[]): Promise<void> {
  await setDoc(doc(db, "settings", "linkedin"), { pages: cleanMappings(pages) });
}

// The page a channel posts to, if it's linked to one.
export function pageForChannel(
  channel: string,
  mappings: LinkedInPageMapping[],
): LinkedInPageMapping | undefined {
  const key = channel.trim().toLowerCase();
  return mappings.find((m) => m.channel.trim().toLowerCase() === key);
}

// Roles that may post as a page. Keep in step with POSTING_ROLES in
// functions/src/linkedin.ts.
const POSTING_ROLES = [
  "ADMINISTRATOR",
  "CONTENT_ADMINISTRATOR",
  "CONTENT_ADMIN",
  "DIRECT_SPONSORED_CONTENT_POSTER",
];

export function canPostAs(org: LinkedInOrganization | undefined): boolean {
  return !!org && org.roles.some((r) => POSTING_ROLES.includes(r));
}

// LinkedIn only gives a page's statistics to its Super admin.
export function canReadStats(org: LinkedInOrganization | undefined): boolean {
  return !!org && org.roles.includes("ADMINISTRATOR");
}

const ROLE_LABELS: Record<string, string> = {
  ADMINISTRATOR: "Super admin",
  CONTENT_ADMINISTRATOR: "Content admin",
  CONTENT_ADMIN: "Content admin",
  DIRECT_SPONSORED_CONTENT_POSTER: "Sponsored content poster",
  ANALYST: "Analyst",
  CURATOR: "Curator",
  RECRUITING_POSTER: "Recruiting poster",
  LEAD_CAPTURE_ADMINISTRATOR: "Lead capture admin",
  LEAD_GEN_FORMS_MANAGER: "Lead gen forms manager",
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role.toLowerCase().replace(/_/g, " ");
}

// ── Calls ──────────────────────────────────────────────────────────────

// What a failed call should say on screen. The functions already phrase
// their errors for people, so the message is used as it comes.
export function linkedInErrorMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  const message = err instanceof Error ? err.message : String(err);
  // A function that doesn't exist answers 404 with no CORS headers, which
  // the browser hides, so the SDK can only say a bare "internal". The
  // functions' own internal errors always carry a sentence.
  const bareInternal = code === "functions/internal" && /^internal$/i.test(message.trim());
  if (code === "functions/not-found" || code === "functions/unavailable" || bareInternal) {
    return "The LinkedIn functions couldn't be reached. They probably haven't been deployed yet: set the LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET secrets, then run firebase deploy --only functions from this branch.";
  }
  if (code === "functions/deadline-exceeded") {
    return "That took too long to answer. Check the page on LinkedIn before trying again, in case it went through.";
  }
  return err instanceof Error ? err.message : String(err);
}

// Start connecting: returns the address of LinkedIn's consent screen.
export async function linkedInConnectUrl(): Promise<string> {
  const call = httpsCallable<void, { url: string }>(functions, "linkedinConnect");
  return (await call()).data.url;
}

export async function linkedInDisconnect(): Promise<void> {
  await httpsCallable(functions, "linkedinDisconnect")();
}

export type LinkedInSyncSummary = {
  pages: number;
  posts: number;
  linked: number;
  warnings: string[];
};

export async function linkedInSyncNow(): Promise<LinkedInSyncSummary> {
  const call = httpsCallable<void, LinkedInSyncSummary>(functions, "linkedinSyncNow", {
    timeout: 300_000,
  });
  return (await call()).data;
}

// Ask LinkedIn whether a published post is still up. If it has been deleted
// there, the function clears its live link so it can be published again
// and this resolves true; false means it's still live and nothing changed.
export async function linkedInReleasePost(postId: string): Promise<boolean> {
  const call = httpsCallable<{ postId: string }, { released: boolean }>(functions, "linkedinReleasePost");
  return (await call({ postId })).data.released;
}

export type LinkedInPublishInput = {
  postId: string;
  channel: string;
  // The copy as it should read on LinkedIn.
  text: string;
  // The CTA link: becomes a link card when no file is attached, otherwise
  // it's added to the end of the copy if it isn't in there already.
  link?: string;
  // The post's topic: names a document, and titles a link card whose page
  // doesn't give one.
  title?: string;
  // What goes with the post: one video or document, or up to
  // LINKEDIN_MAX_IMAGES images in the order they should appear.
  files?: LinkedInAttachment[];
};

// A file going with a post. Alt text only applies to an image.
export type LinkedInAttachment = { file: File; altText?: string };

export type LinkedInPublishResult = {
  urn: string;
  url: string;
  publishedAt: string;
  orgId: string;
  pageName: string;
};

export const LINKEDIN_MAX_FILE_BYTES = 20 * 1024 * 1024;
// LinkedIn's own limits for a video: MP4, 75 KB to 500 MB.
export const LINKEDIN_MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const LINKEDIN_MIN_VIDEO_BYTES = 75 * 1024;
export const LINKEDIN_MAX_COPY_CHARS = 3000;
// LinkedIn's limit for a multi-image post.
export const LINKEDIN_MAX_IMAGES = 20;

// What LinkedIn takes as a post's attachment.
export const LINKEDIN_FILE_ACCEPT =
  ".jpg,.jpeg,.png,.gif,.mp4,.pdf,.ppt,.pptx,.doc,.docx,image/jpeg,image/png,image/gif,video/mp4,application/pdf";

export const LINKEDIN_FILE_KINDS =
  "LinkedIn takes a JPG, PNG or GIF image, an MP4 video, or a PDF, PowerPoint or Word document.";

const TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  mp4: "video/mp4",
  pdf: "application/pdf",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

// A file's MIME type, from its extension when the browser didn't supply one
// (Windows often doesn't for Office files). "" when it isn't a kind
// LinkedIn takes here.
export function linkedInFileType(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const known = Object.values(TYPE_BY_EXTENSION);
  if (known.includes(file.type)) return file.type;
  return TYPE_BY_EXTENSION[ext] ?? "";
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("The file couldn't be read."));
    reader.onload = () => {
      const url = String(reader.result ?? "");
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function linkedInFileIsVideo(file: File): boolean {
  return linkedInFileType(file) === "video/mp4";
}

// Why a file can't go with a post, or null when it can.
export function linkedInFileProblem(file: File): string | null {
  if (!linkedInFileType(file)) return LINKEDIN_FILE_KINDS;
  if (linkedInFileIsVideo(file)) {
    if (file.size > LINKEDIN_MAX_VIDEO_BYTES) return "That video is over 500 MB, LinkedIn's limit. Use a smaller export.";
    if (file.size < LINKEDIN_MIN_VIDEO_BYTES) return "That video is under 75 KB, too small for LinkedIn.";
    return null;
  }
  return file.size > LINKEDIN_MAX_FILE_BYTES ? "That file is over 20 MB. Use a smaller export." : null;
}

export function linkedInFileIsImage(file: File): boolean {
  return linkedInFileType(file).startsWith("image/");
}

// Why a set of files can't go out as one post, or null when it can. Each
// file is assumed to have passed linkedInFileProblem already.
export function linkedInFilesProblem(files: File[]): string | null {
  if (files.length < 2) return null;
  if (!files.every(linkedInFileIsImage)) {
    return "Only images can go out together. A video or document has to be the post's one attachment.";
  }
  if (files.length > LINKEDIN_MAX_IMAGES) {
    return `LinkedIn takes ${LINKEDIN_MAX_IMAGES} images in a post at most.`;
  }
  // They travel to the functions in one call, which has a size limit.
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > LINKEDIN_MAX_FILE_BYTES) {
    return `Those images come to ${(total / 1024 / 1024).toFixed(1)} MB together, and a post's images can total 20 MB. Use smaller exports or fewer images.`;
  }
  return null;
}

// Where a publish has got to, for the editor to show. `fraction` is how
// much of a video has gone up, 0–1.
export type LinkedInPublishProgress =
  | { stage: "uploading"; fraction: number }
  | { stage: "posting" };

function blobBase64(blob: Blob): Promise<string> {
  return readBase64(blob as File);
}

// Send a video up through the functions in the parts LinkedIn asks for,
// three at a time, each retried once. Returns the upload's id, which the
// publish call then names.
async function uploadVideo(
  file: File,
  channel: string,
  onProgress?: (p: LinkedInPublishProgress) => void,
): Promise<string> {
  type Start = { sessionId: string; parts: { firstByte: number; lastByte: number }[] };
  const start = httpsCallable<{ channel: string; fileSizeBytes: number; fileName: string }, Start>(
    functions,
    "linkedinVideoStart",
  );
  const sendPart = httpsCallable<{ sessionId: string; index: number; base64: string }, { ok: boolean }>(
    functions,
    "linkedinVideoPart",
    { timeout: 120_000 },
  );
  const { sessionId, parts } = (await start({ channel, fileSizeBytes: file.size, fileName: file.name })).data;

  let sent = 0;
  let next = 0;
  onProgress?.({ stage: "uploading", fraction: 0 });
  const worker = async () => {
    while (next < parts.length) {
      const index = next++;
      const part = parts[index];
      const base64 = await blobBase64(file.slice(part.firstByte, part.lastByte + 1));
      try {
        await sendPart({ sessionId, index, base64 });
      } catch {
        await sendPart({ sessionId, index, base64 });
      }
      sent += part.lastByte - part.firstByte + 1;
      onProgress?.({ stage: "uploading", fraction: Math.min(1, sent / file.size) });
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, parts.length) }, worker));
  return sessionId;
}

export async function linkedInPublish(
  input: LinkedInPublishInput,
  onProgress?: (p: LinkedInPublishProgress) => void,
): Promise<LinkedInPublishResult> {
  const { files = [], ...rest } = input;
  const video = files.length === 1 && linkedInFileIsVideo(files[0].file) ? files[0].file : null;
  const videoSessionId = video ? await uploadVideo(video, input.channel, onProgress) : undefined;
  onProgress?.({ stage: "posting" });
  const encoded = await Promise.all(
    (video ? [] : files).map(async ({ file, altText }) => ({
      name: file.name,
      type: linkedInFileType(file),
      base64: await readBase64(file),
      altText: altText?.trim() || undefined,
    })),
  );
  // One file goes in the shape the functions have always taken. Several go
  // as `files`, with a `file` no version of the functions accepts beside
  // them: functions deployed before multi-image posts would otherwise ignore
  // `files` and publish the copy with no images.
  const payload =
    encoded.length > 1
      ? { ...rest, videoSessionId, files: encoded, file: { name: "", type: "multiple", base64: "" } }
      : { ...rest, videoSessionId, altText: encoded[0]?.altText, file: encoded[0] ?? null };
  // A video post waits for LinkedIn to process the video first, which can
  // take a few minutes.
  const call = httpsCallable<typeof payload, LinkedInPublishResult>(functions, "linkedinPublish", {
    timeout: 540_000,
  });
  return (await call(payload)).data;
}

// ── Formatting ─────────────────────────────────────────────────────────

const compact = new Intl.NumberFormat("en-AU", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en-AU");

// 1,234 as it is; 12,345 as "12.3K".
export function formatCount(n: number | null | undefined): string {
  if (n === null || n === undefined) return "–";
  return Math.abs(n) >= 10_000 ? compact.format(n) : whole.format(n);
}

// 0.0234 → "2.3%".
export function formatRate(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return "–";
  return `${(rate * 100).toFixed(1)}%`;
}

const KIND_LABELS: Record<string, string> = {
  image: "Image",
  images: "Images",
  video: "Video",
  document: "Document",
  article: "Link",
  poll: "Poll",
  repost: "Repost",
  text: "Text",
};

export function postKindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind;
}
