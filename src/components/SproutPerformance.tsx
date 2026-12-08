import { useMemo, useState } from "react";
import type { SocialPost } from "../types";
import { formatCount, formatRate } from "../linkedin";
import {
  sproutErrorMessage,
  sproutNetworkLabel,
  sproutProfileLabel,
  sproutSyncNow,
  sproutSyncSentence,
  type SproutData,
  type SproutPostStats,
} from "../sprout";
import { socialPostTitle } from "../socialPosts";
import { Icon } from "./Icon";

type Props = {
  sprout: SproutData;
  // The calendar's posts, to name the one each Sprout post belongs to.
  posts: SocialPost[];
  isAdmin: boolean;
  // The calendar's channel filter ("" for every channel) and search box.
  channelFilter: string;
  query: string;
  onOpenPost: (postId: string) => void;
};

type SortKey = "publishedAt" | "impressions" | "clicks" | "reactions" | "comments" | "shares" | "engagement";

const COLUMNS: { key: SortKey; label: string; title?: string }[] = [
  { key: "impressions", label: "Impressions", title: "Times the post was shown" },
  { key: "clicks", label: "Clicks" },
  { key: "reactions", label: "Reactions" },
  { key: "comments", label: "Comments" },
  { key: "shares", label: "Shares" },
  {
    key: "engagement",
    label: "Engagement",
    title: "Clicks, reactions, comments and shares as a share of impressions",
  },
];

function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// The Sprout half of the Social calendar's Performance tab: every post the
// linked profiles published in the last year, with its numbers. Shown only
// once Sprout is connected and a channel is linked; the functions fill it
// in overnight.
export function SproutPerformance({ sprout, posts, isAdmin, channelFilter, query, onOpenPost }: Props) {
  const { status, mappings, stats } = sprout;
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "publishedAt", desc: true });
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  const postsById = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);

  // The profiles in view: every linked one, or those the channel filter
  // points at.
  const profileIds = useMemo(() => {
    const wanted = channelFilter.trim().toLowerCase();
    const ids = mappings
      .filter((m) => !wanted || m.channel.trim().toLowerCase() === wanted)
      .flatMap((m) => m.profileIds);
    return [...new Set(ids)];
  }, [mappings, channelFilter]);

  if (!status?.connected || profileIds.length === 0) return null;

  const q = query.trim().toLowerCase();
  const rowsFor = (profileId: number): SproutPostStats[] => {
    const rows = stats.filter((s) => {
      if (s.profileId !== profileId) return false;
      if (!q) return true;
      const linked = s.postId ? postsById.get(s.postId) : undefined;
      return (
        s.text.toLowerCase().includes(q) ||
        (linked ? socialPostTitle(linked).toLowerCase().includes(q) : false)
      );
    });
    const value = (s: SproutPostStats): number =>
      sort.key === "publishedAt" ? Date.parse(s.publishedAt) || 0 : (s[sort.key] ?? 0);
    return rows.sort((a, b) => (sort.desc ? value(b) - value(a) : value(a) - value(b)));
  };

  async function syncNow() {
    setSyncing(true);
    setSyncNote(null);
    try {
      setSyncNote(sproutSyncSentence(await sproutSyncNow()));
    } catch (err) {
      setSyncNote(sproutErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  }

  const sortButton = (key: SortKey, label: string, title?: string) => {
    const active = sort.key === key;
    return (
      <button
        type="button"
        className={`li-sort ${active ? "active" : ""}`}
        title={title}
        aria-label={`Sort by ${label}${active ? (sort.desc ? ", highest first" : ", lowest first") : ""}`}
        onClick={() => setSort({ key, desc: active ? !sort.desc : true })}
      >
        {label}
        <span aria-hidden="true">{active ? (sort.desc ? " ↓" : " ↑") : ""}</span>
      </button>
    );
  };

  return (
    <div className="li-perf sprout-perf">
      <div className="li-perf-head">
        <p className="muted small soc-summary">
          Organic results from Sprout Social for the last 12 months, refreshed every night.
          {status.lastSyncAt
            ? ` Last read ${new Date(status.lastSyncAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.`
            : " Not read yet."}
        </p>
        {isAdmin && (
          <button type="button" className="btn-mini" onClick={syncNow} disabled={syncing}>
            {syncing ? "Reading Sprout…" : "Refresh now"}
          </button>
        )}
      </div>
      {syncNote && <div className="banner soc-import-note">{syncNote}</div>}
      {!syncNote && status.lastSyncError && <div className="banner">{status.lastSyncError}</div>}

      {profileIds.map((profileId) => {
        const profile = status.profiles?.find((p) => p.id === profileId);
        const rows = rowsFor(profileId);
        const total = stats.filter((s) => s.profileId === profileId).length;
        const network = sproutNetworkLabel(profile?.network ?? "");
        return (
          <section key={profileId} className="li-page">
            <h3 className="li-page-title">{profile ? sproutProfileLabel(profile) : `Profile ${profileId}`}</h3>
            {total === 0 ? (
              <p className="muted">
                {status.lastSyncAt
                  ? "No posts on this profile in the last 12 months."
                  : `Nothing has been read for this profile yet. ${isAdmin ? "Use Refresh now, or wait for tonight's run." : "It fills in overnight."}`}
              </p>
            ) : rows.length === 0 ? (
              <p className="muted">No posts match “{query.trim()}”.</p>
            ) : (
              <div className="li-table-wrap">
                <table className="li-table">
                  <thead>
                    <tr>
                      <th scope="col">{sortButton("publishedAt", "Published")}</th>
                      <th scope="col">Post</th>
                      {COLUMNS.map((c) => (
                        <th key={c.key} scope="col" className="num">
                          {sortButton(c.key, c.label, c.title)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((s) => {
                      const linked = s.postId ? postsById.get(s.postId) : undefined;
                      return (
                        <tr key={s.guid}>
                          <td className="li-td-date">{day(s.publishedAt)}</td>
                          <td className="li-td-post">
                            {linked ? (
                              <button
                                type="button"
                                className="li-post-link"
                                onClick={() => onOpenPost(linked.id)}
                                title="Open this post on the calendar"
                              >
                                {socialPostTitle(linked)}
                              </button>
                            ) : (
                              <span className="li-post-text">{s.text || "(no text)"}</span>
                            )}
                            <span className="li-post-meta">
                              {!linked && "Not on the calendar"}
                              {s.url && (
                                <>
                                  {!linked && " · "}
                                  <a href={s.url} target="_blank" rel="noreferrer">
                                    View on {network} <Icon name="external-link" size={11} />
                                  </a>
                                </>
                              )}
                            </span>
                          </td>
                          <td className="num">{formatCount(s.impressions)}</td>
                          <td className="num">{formatCount(s.clicks)}</td>
                          <td className="num">{formatCount(s.reactions)}</td>
                          <td className="num">{formatCount(s.comments)}</td>
                          <td className="num">{formatCount(s.shares)}</td>
                          <td className="num">{formatRate(s.engagement)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
