// The app's side of the Sprout Social integration (functions/src/sprout.ts):
// the calls an admin can make, and the documents the functions write for
// everyone to read. Sprout's API token never reaches the app; it's a
// secret only the functions hold.

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { db, firebaseApp } from "./firebase";

const functions = getFunctions(firebaseApp, "us-central1");

// A social profile in the Sprout account.
export type SproutProfile = {
  id: number;
  // Sprout's name for the network: "linkedin_company", "twitter"…
  network: string;
  name: string;
  nativeName: string;
  // The Sprout groups it belongs to.
  groups: number[];
};

export type SproutGroup = { id: number; name: string };

// /sprout/status, written by the functions.
export type SproutStatus = {
  connected: boolean;
  customerId?: number;
  customerName?: string;
  profiles?: SproutProfile[];
  groups?: SproutGroup[];
  lastSyncAt?: string;
  lastSyncError?: string | null;
  lastSyncPosts?: number;
};

// Which Sprout group and profiles a Social calendar channel goes to. A
// draft is created in one group, on profiles that belong to it.
export type SproutChannelMapping = { channel: string; groupId: number; profileIds: number[] };

// /sproutPostStats/{id}: one published post on a profile and how it has
// done so far. A number is null when Sprout doesn't report it for that
// network.
export type SproutPostStats = {
  guid: string;
  profileId: number;
  network: string;
  kind: string;
  // The Social calendar post it was matched to, if any.
  postId: string | null;
  text: string;
  publishedAt: string;
  url: string;
  impressions?: number | null;
  reactions?: number | null;
  comments?: number | null;
  shares?: number | null;
  clicks?: number | null;
  videoViews?: number | null;
  // Reactions, comments, shares and clicks over impressions, 0–1.
  engagement?: number | null;
  updatedAt?: string;
};

export type SproutData = {
  // null until the first read lands (or when the rules refuse it).
  status: SproutStatus | null;
  mappings: SproutChannelMapping[];
  stats: SproutPostStats[];
  // Why nothing could be read, when that's the case.
  error: string | null;
};

function cleanMappings(raw: unknown): SproutChannelMapping[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((m) => {
      const entry = (m ?? {}) as Partial<SproutChannelMapping>;
      return {
        channel: String(entry.channel ?? "").trim(),
        groupId: Number(entry.groupId),
        profileIds: (Array.isArray(entry.profileIds) ? entry.profileIds : [])
          .map(Number)
          .filter((n) => Number.isSafeInteger(n) && n > 0),
      };
    })
    .filter((m) => m.channel && Number.isSafeInteger(m.groupId) && m.groupId > 0 && m.profileIds.length > 0);
}

// Everything the functions publish about Sprout, live. `withStats` is off
// where only the connection matters (Settings), to skip the per-post
// collection.
export function useSprout(withStats: boolean): SproutData {
  const [status, setStatus] = useState<SproutStatus | null>(null);
  const [mappings, setMappings] = useState<SproutChannelMapping[]>([]);
  const [stats, setStats] = useState<SproutPostStats[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: Error) => {
      console.warn("Sprout data not read", err);
      setError(err.message);
    };
    const stops = [
      onSnapshot(
        doc(db, "sprout", "status"),
        (snap) => {
          setError(null);
          setStatus(snap.exists() ? (snap.data() as SproutStatus) : { connected: false });
        },
        fail,
      ),
      onSnapshot(
        doc(db, "settings", "sprout"),
        (snap) => setMappings(cleanMappings(snap.exists() ? snap.data().channels : undefined)),
        fail,
      ),
    ];
    if (withStats) {
      stops.push(
        onSnapshot(
          collection(db, "sproutPostStats"),
          (snap) => setStats(snap.docs.map((d) => d.data() as SproutPostStats)),
          fail,
        ),
      );
    }
    return () => stops.forEach((stop) => stop());
  }, [withStats]);

  return { status, mappings, stats, error };
}

export async function saveSproutChannels(channels: SproutChannelMapping[]): Promise<void> {
  await setDoc(doc(db, "settings", "sprout"), { channels: cleanMappings(channels) }, { merge: true });
}

// The Sprout profiles a channel goes to, if it's linked to any.
export function sproutMappingForChannel(
  channel: string,
  mappings: SproutChannelMapping[],
): SproutChannelMapping | undefined {
  const key = channel.trim().toLowerCase();
  return mappings.find((m) => m.channel.trim().toLowerCase() === key);
}

const NETWORK_LABELS: Record<string, string> = {
  twitter: "X",
  facebook: "Facebook",
  fb_instagram_account: "Instagram",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  linkedin_company: "LinkedIn",
  linkedin_personal: "LinkedIn (personal)",
  youtube: "YouTube",
  tiktok: "TikTok",
  pinterest: "Pinterest",
  threads: "Threads",
  bluesky: "Bluesky",
  google_my_business: "Google Business",
};

// "linkedin_company" → "LinkedIn". An unknown network reads as Sprout
// names it, without the underscores.
export function sproutNetworkLabel(network: string): string {
  const key = network.trim().toLowerCase();
  return NETWORK_LABELS[key] ?? (key ? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Profile");
}

export function sproutProfileLabel(p: SproutProfile): string {
  return `${p.name} · ${sproutNetworkLabel(p.network)}`;
}

// ── Calls ──────────────────────────────────────────────────────────────

// What a failed call should say on screen. The functions already phrase
// their errors for people, so the message is used as it comes.
export function sproutErrorMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  const message = err instanceof Error ? err.message : String(err);
  // A function that doesn't exist answers 404 with no CORS headers, which
  // the browser hides, so the SDK can only say a bare "internal".
  const bareInternal = code === "functions/internal" && /^internal$/i.test(message.trim());
  if (code === "functions/not-found" || code === "functions/unavailable" || bareInternal) {
    return "The Sprout functions couldn't be reached. They probably haven't been deployed yet: set the SPROUT_API_TOKEN secret, then run firebase deploy --only functions,firestore:rules from this branch.";
  }
  if (code === "functions/deadline-exceeded") {
    return "That took too long to answer. Check Sprout before trying again, in case it went through.";
  }
  return message;
}

export type SproutSyncSummary = {
  profiles: number;
  posts: number;
  linked: number;
  // Published posts put on the calendar because they weren't there yet.
  added: number;
  warnings: string[];
};

// Reads the account's profiles and groups, then every linked profile's
// posts. Also how the connection is checked the first time.
export async function sproutSyncNow(): Promise<SproutSyncSummary> {
  const call = httpsCallable<void, SproutSyncSummary>(functions, "sproutSyncNow", { timeout: 540_000 });
  return (await call()).data;
}

export function sproutSyncSentence(r: SproutSyncSummary): string {
  return [
    r.profiles === 0
      ? "Sprout answered. No channel is linked to a profile yet, so no posts were read."
      : `Read ${r.posts} post${r.posts === 1 ? "" : "s"} from ${r.profiles} profile${r.profiles === 1 ? "" : "s"}.`,
    r.added > 0 ? `${r.added} added to the calendar as published posts.` : "",
    r.linked > 0 ? `${r.linked} newly matched to calendar posts.` : "",
    ...r.warnings,
  ]
    .filter(Boolean)
    .join(" ");
}

export type SproutDraftInput = {
  postId: string;
  channel: string;
  // The copy as it should read on the networks.
  text: string;
  // ISO time the drafts should be set to go out at, if any.
  scheduledAt?: string;
  // Send again although the post already has drafts in Sprout.
  again?: boolean;
};

export type SproutDraftResult = {
  sproutPostIds: string[];
  sproutUrl: string;
  sproutSentAt: string;
  sproutScheduledAt: string | null;
  // Names of the profiles a draft was made on, and of any Sprout left out
  // because the post didn't suit them.
  profiles: string[];
  skipped: string[];
};

export async function sproutCreateDraft(input: SproutDraftInput): Promise<SproutDraftResult> {
  const call = httpsCallable<SproutDraftInput, SproutDraftResult>(functions, "sproutCreateDraft", {
    timeout: 120_000,
  });
  return (await call(input)).data;
}
