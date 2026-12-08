import { useEffect, useRef, useState } from "react";
import type {
  BigRock,
  Project,
  SocialCategory,
  SocialHashtag,
  SocialPost,
  SocialPostStatus,
  Workspace,
} from "../types";
import { SOCIAL_POST_STATUSES } from "../constants";
import { todayIso } from "../dates";
import {
  isHttpUrl,
  linkedInComposeUrl,
  linkedInPostText,
} from "../socialPosts";
import {
  canPostAs,
  formatCount,
  formatRate,
  LINKEDIN_FILE_ACCEPT,
  LINKEDIN_MAX_COPY_CHARS,
  LINKEDIN_MAX_IMAGES,
  linkedInFileIsImage,
  linkedInFileIsVideo,
  linkedInFileProblem,
  linkedInFilesProblem,
  type LinkedInPublishProgress,
  linkedInErrorMessage,
  linkedInPublish,
  linkedInReleasePost,
  pageForChannel,
  type LinkedInData,
} from "../linkedin";
import {
  sproutCreateDraft,
  sproutErrorMessage,
  sproutMappingForChannel,
  sproutProfileLabel,
  type SproutData,
} from "../sprout";
import { LinkedInGlyph } from "./LinkedInGlyph";
import { AssetPreview } from "./AssetPreview";
import { ProjectPicker } from "./ProjectPicker";
import { BigRockPicker } from "./BigRockPicker";
import { Icon } from "./Icon";

type Props = {
  // Everything known about the post so far. For a new post this is whatever
  // the calendar could pre-fill — the clicked date, the month in view, or
  // the copy of an evergreen post being reused.
  initial: Partial<SocialPost>;
  mode: "create" | "edit";
  // Suggestions for the free-text fields, built from what's already in use.
  channels: string[];
  owners: string[];
  // Team-managed category list and company hashtags (Settings → Social
  // calendar).
  categories: SocialCategory[];
  hashtags: SocialHashtag[];
  // Board projects a post can be linked back to, and the teams that name
  // them in the picker.
  projects: Project[];
  workspaces: Workspace[];
  // The team's Big Rocks, for the post's own rock tags.
  bigRocks: BigRock[];
  // The LinkedIn connection and the pages' statistics. Publishing straight
  // to a page is offered to admins once someone who administers the
  // LinkedIn page has connected it.
  linkedIn: LinkedInData;
  // The Sprout Social connection. Sending the post there as a draft is
  // offered to admins when its channel is linked to Sprout profiles.
  sprout: SproutData;
  isAdmin: boolean;
  onCancel: () => void;
  onSave: (post: SocialPost) => void;
  onDelete?: () => void;
  // Jump to the linked project's detail window. Closes this editor first.
  onOpenProject?: (projectId: string) => void;
};

const isUrl = isHttpUrl;

function newPostId(): string {
  return `sp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// A file chosen to go out with the post.
type Attachment = { id: string; file: File; altText: string };

function megabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function AttachmentThumb({ file }: { file: File }) {
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (img.current) img.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={img} className="soc-direct-thumb" alt="" />;
}

export function SocialPostModal({
  initial,
  mode,
  channels,
  owners,
  categories,
  hashtags,
  projects,
  workspaces,
  bigRocks,
  linkedIn,
  sprout,
  isAdmin,
  onCancel,
  onSave,
  onDelete,
  onOpenProject,
}: Props) {
  const [topic, setTopic] = useState(initial.topic ?? "");
  const [channel, setChannel] = useState(initial.channel ?? channels[0] ?? "");
  // The channel picker is a <select> over the known channels with an
  // "Other…" option that swaps in a free-text box. A post whose channel
  // isn't in the list (typed in earlier) opens straight in that mode.
  const [channelIsCustom, setChannelIsCustom] = useState(
    () => !!initial.channel && !channels.includes(initial.channel),
  );
  const [category, setCategory] = useState(initial.category ?? "");
  const [owner, setOwner] = useState(initial.owner ?? "");
  const [date, setDate] = useState(initial.date ?? "");
  const [status, setStatus] = useState<SocialPostStatus>(
    initial.status ?? (initial.evergreen ? "backlog" : "draft"),
  );
  const [copy, setCopy] = useState(initial.copy ?? "");
  const [asset, setAsset] = useState(initial.asset ?? "");
  const [screenshot, setScreenshot] = useState(initial.screenshot ?? "");
  const [ctaLink, setCtaLink] = useState(initial.ctaLink ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [evergreen, setEvergreen] = useState(initial.evergreen ?? false);
  const [postUrl, setPostUrl] = useState(initial.postUrl ?? "");
  const [projectId, setProjectId] = useState(initial.projectId ?? "");
  const [bigRockIds, setBigRockIds] = useState<string[]>(initial.bigRockIds ?? []);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Feedback after handing off to LinkedIn — whether the copy made it onto
  // the clipboard, mostly.
  const [shareNote, setShareNote] = useState<string | null>(null);
  // Publishing straight to the page: the files going with the post (one
  // video or document, or several images in order) with their alt text,
  // the "are you sure" step, and how the call went.
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [confirmingPublish, setConfirmingPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishStage, setPublishStage] = useState<LinkedInPublishProgress | null>(null);
  // Republishing a post that was deleted on LinkedIn: whether LinkedIn has
  // confirmed it's gone, the check in flight, and what it said if not.
  const [released, setReleased] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [releaseNote, setReleaseNote] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Sprout: the drafts this post was sent as (kept here so a save carries
  // them), the time of day they should go out, and how the call went.
  const [sproutSent, setSproutSent] = useState(() => ({
    sproutPostIds: initial.sproutPostIds,
    sproutUrl: initial.sproutUrl,
    sproutSentAt: initial.sproutSentAt,
    sproutScheduledAt: initial.sproutScheduledAt,
  }));
  const [sproutTime, setSproutTime] = useState("09:00");
  // When the editor opened, to tell whether the post's date is still ahead.
  const [openedAt] = useState(() => Date.now());
  const [sproutBusy, setSproutBusy] = useState(false);
  const [sproutNote, setSproutNote] = useState<{ text: string; bad: boolean } | null>(null);
  // A new post needs one id for both the publish call and the save after it.
  const [postId] = useState(() => initial.id ?? newPostId());

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const canSave = topic.trim().length > 0 || copy.trim().length > 0;

  // Company hashtag chips. A tag counts as present when it appears as a
  // whole token in the copy; clicking a present chip removes it, clicking an
  // absent one appends it — onto the existing hashtag line if the copy ends
  // with one, otherwise on a fresh line.
  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function hasTag(tag: string): boolean {
    return new RegExp(`(^|\\s)${escapeRe(tag)}(?=\\s|$)`, "i").test(copy);
  }
  function toggleTag(tag: string) {
    if (hasTag(tag)) {
      setCopy(
        copy.replace(new RegExp(`[ \\t]*${escapeRe(tag)}(?=\\s|$)`, "gi"), "").trimEnd(),
      );
      return;
    }
    const base = copy.trimEnd();
    if (!base) {
      setCopy(tag);
      return;
    }
    const lastLine = base.slice(base.lastIndexOf("\n") + 1).trim();
    const endsWithTags = /^#\S+(\s+#\S+)*$/.test(lastLine);
    setCopy(endsWithTags ? `${base} ${tag}` : `${base}\n\n${tag}`);
  }

  // The post as the form currently describes it. `overrides` lets "Mark as
  // published" flip a couple of fields on the way out without a render in
  // between.
  function buildPost(overrides: Partial<SocialPost> = {}): SocialPost {
    const finalDate = overrides.date ?? date;
    const trimmedUrl = postUrl.trim();
    return {
      id: postId,
      // A dated post lives in its date's month. An undated one keeps the
      // month it was filed under so it stays visible in that month's tray.
      month: finalDate
        ? finalDate.slice(0, 7)
        : initial.month || todayIso().slice(0, 7),
      date: finalDate,
      channel: channel.trim(),
      category: category || undefined,
      topic: topic.trim(),
      copy: copy.trimEnd(),
      screenshot: screenshot.trim(),
      asset: asset.trim(),
      ctaLink: ctaLink.trim(),
      status,
      notes: notes.trimEnd(),
      owner: owner.trim(),
      evergreen,
      // Firestore is configured to drop undefined fields, so clearing the
      // link removes it from the document rather than storing "".
      postUrl: trimmedUrl || undefined,
      projectId: projectId || undefined,
      bigRockIds: bigRockIds.length ? bigRockIds : undefined,
      publishedAt: released ? undefined : initial.publishedAt,
      // Set by the LinkedIn functions; carried through so a save doesn't
      // drop them. Gone once the post has been released for republishing.
      linkedinUrn: released ? undefined : initial.linkedinUrn,
      linkedinOrgId: released ? undefined : initial.linkedinOrgId,
      // Set by the Sprout functions; carried through the same way.
      sproutPostIds: sproutSent.sproutPostIds,
      sproutUrl: sproutSent.sproutUrl || undefined,
      sproutSentAt: sproutSent.sproutSentAt,
      sproutScheduledAt: sproutSent.sproutScheduledAt || undefined,
      createdAt: initial.createdAt ?? new Date().toISOString(),
      source: initial.source ?? "manual",
      ...overrides,
    };
  }

  function submit() {
    if (!canSave) return;
    onSave(buildPost());
  }

  // Hand off to LinkedIn's composer. The text goes on the clipboard first so
  // an empty composer (LinkedIn occasionally ignores the pre-fill) is a
  // paste away, then the composer opens in a new tab.
  function openLinkedIn() {
    const text = linkedInPostText({ copy, ctaLink });
    if (!text) return;
    const url = linkedInComposeUrl(text);
    const copyToClipboard = navigator.clipboard?.writeText(text);
    (copyToClipboard ?? Promise.reject(new Error("no clipboard")))
      .then(() =>
        setShareNote(
          "LinkedIn opened in a new tab with the copy pre-filled. It's on your clipboard too, in case the composer came up empty.",
        ),
      )
      .catch(() =>
        setShareNote(
          "LinkedIn opened in a new tab with the copy pre-filled. Copy it from the box above if the composer came up empty.",
        ),
      );
    window.open(url, "_blank", "noopener");
  }

  // Once it's live: status published, stamped now, and an undated post
  // lands on today so it shows on the calendar. Saves straight away — this
  // is the last thing you do with a post, and a "remember to hit Save"
  // step here is how a published post stays pending.
  function markPublished() {
    if (!canSave) return;
    onSave(
      buildPost({
        status: "published",
        publishedAt: new Date().toISOString(),
        date: date || todayIso(),
      }),
    );
  }

  // ── Sending to Sprout Social as a draft ───────────────────────────────
  const sproutMapping = sprout.status?.connected
    ? sproutMappingForChannel(channel, sprout.mappings)
    : undefined;
  const sproutProfiles = (sproutMapping?.profileIds ?? [])
    .map((id) => sprout.status?.profiles?.find((p) => p.id === id))
    .filter((p) => p !== undefined);
  const sproutSentAlready = (sproutSent.sproutPostIds?.length ?? 0) > 0;
  // The moment the drafts are set to go out: the post's date at the chosen
  // time, in this computer's time zone. Sprout only takes a time that's
  // still ahead, so a post with no date or a past one goes as a plain draft.
  const sproutWhen = date && sproutTime ? new Date(`${date}T${sproutTime}`) : null;
  const sproutScheduled =
    sproutWhen && sproutWhen.getTime() > openedAt + 10 * 60_000 ? sproutWhen : null;

  async function sendToSprout() {
    setSproutBusy(true);
    setSproutNote(null);
    try {
      const r = await sproutCreateDraft({
        postId,
        channel: channel.trim(),
        text: linkedInPostText({ copy, ctaLink }),
        scheduledAt: sproutScheduled?.toISOString(),
        again: sproutSentAlready,
      });
      setSproutSent({
        sproutPostIds: r.sproutPostIds,
        sproutUrl: r.sproutUrl,
        sproutSentAt: r.sproutSentAt,
        sproutScheduledAt: r.sproutScheduledAt,
      });
      setSproutNote({
        text: [
          `Draft created in Sprout for ${r.profiles.join(", ")}.`,
          r.skipped.length > 0
            ? `Sprout left out ${r.skipped.join(", ")}, usually because the post doesn't suit that network as it is.`
            : "",
          "Add the asset and approve it there.",
          mode === "create" ? "Save this post to keep the link to it." : "",
        ]
          .filter(Boolean)
          .join(" "),
        bad: false,
      });
    } catch (err) {
      setSproutNote({ text: sproutErrorMessage(err), bad: true });
    } finally {
      setSproutBusy(false);
    }
  }

  // ── Publishing straight to the LinkedIn page ──────────────────────────
  const page = pageForChannel(channel, linkedIn.mappings);
  const org = page
    ? linkedIn.status?.organizations?.find((o) => o.id === page.orgId)
    : undefined;
  const connected = linkedIn.status?.connected === true;
  const alreadyLive = !!initial.linkedinUrn && !released;
  const pageName = org?.name ?? channel.trim();
  const memberName = linkedIn.status?.memberName ?? "The connected account";
  const liveStats = released
    ? undefined
    : initial.linkedinUrn
      ? linkedIn.stats.find((s) => s.urn === initial.linkedinUrn)
      : linkedIn.stats.find((s) => s.postId === postId);

  // The post was deleted on LinkedIn and should go out again. LinkedIn is
  // asked first; only if it confirms the post is gone does the editor drop
  // back to its unpublished state, with the Publish button available.
  async function checkDeleted() {
    setReleasing(true);
    setReleaseNote(null);
    try {
      if (await linkedInReleasePost(postId)) {
        setReleased(true);
        setPostUrl("");
        if (status === "published") setStatus("pending");
        setConfirmingPublish(false);
        setPublishError(null);
      } else {
        setReleaseNote(
          "LinkedIn still has this post on the page. Delete it there first, then check again.",
        );
      }
    } catch (err) {
      setReleaseNote(linkedInErrorMessage(err));
    } finally {
      setReleasing(false);
    }
  }
  const onlyImages = attachments.length > 0 && attachments.every((a) => linkedInFileIsImage(a.file));
  const linkCard = attachments.length === 0 && isUrl(ctaLink);
  const copyLength = copy.trim().length;

  // Why the Publish button can't be used, or null when it can.
  let publishBlocker: string | null = null;
  if (copyLength === 0) {
    publishBlocker = "Add some copy first.";
  } else if (copyLength > LINKEDIN_MAX_COPY_CHARS) {
    publishBlocker = `LinkedIn takes ${LINKEDIN_MAX_COPY_CHARS.toLocaleString()} characters at most; this is ${copyLength.toLocaleString()}.`;
  } else if (!page) {
    publishBlocker = `The "${channel.trim() || "(no channel)"}" channel isn't linked to a LinkedIn page yet. Link it in Settings → Integrations.`;
  } else if (!org) {
    publishBlocker = `${memberName} has no role on that LinkedIn page, so someone who administers it needs to connect in Settings → Integrations.`;
  } else if (!canPostAs(org)) {
    publishBlocker = `${memberName} isn't allowed to post as ${org.name}.`;
  }

  // Images add to the ones already attached; a video or document replaces
  // a lone file, since it has to be the post's only attachment.
  function addFiles(picked: File[]) {
    setPublishError(null);
    if (picked.length === 0) return;
    const problem = picked.map(linkedInFileProblem).find(Boolean) ?? linkedInFilesProblem(picked);
    if (problem) {
      setPublishError(problem);
      return;
    }
    const fresh = picked.map((file) => ({ id: crypto.randomUUID(), file, altText: "" }));
    if (!picked.every(linkedInFileIsImage)) {
      if (attachments.length > 1) {
        setPublishError("Remove the images first: a video or document has to be the post's one attachment.");
        return;
      }
      setAttachments(fresh);
      return;
    }
    const next = [...(onlyImages ? attachments : []), ...fresh];
    const setProblem = linkedInFilesProblem(next.map((a) => a.file));
    if (setProblem) {
      setPublishError(setProblem);
      return;
    }
    setAttachments(next);
  }

  function removeAttachment(id: string) {
    setPublishError(null);
    setAttachments((list) => list.filter((a) => a.id !== id));
  }

  function moveAttachmentUp(index: number) {
    setAttachments((list) => {
      const next = [...list];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
  }

  function setAttachmentAlt(id: string, altText: string) {
    setAttachments((list) => list.map((a) => (a.id === id ? { ...a, altText } : a)));
  }

  const fileIsVideo = attachments.length === 1 && linkedInFileIsVideo(attachments[0].file);
  const attachedBytes = attachments.reduce((sum, a) => sum + a.file.size, 0);
  // What the confirm strip says while a publish is under way.
  const publishingLabel =
    publishStage?.stage === "uploading"
      ? `Uploading the video… ${Math.round(publishStage.fraction * 100)}%. Keep this window open.`
      : fileIsVideo
        ? `Posting to ${pageName}. LinkedIn is processing the video, which can take a few minutes.`
        : `Publishing to ${pageName}…`;

  // Post it to the page, then save the post as published with its live
  // link. The save happens here, not behind a "remember to save", because
  // by then the post is public whatever the form says.
  async function publishNow() {
    setPublishing(true);
    setPublishError(null);
    setPublishStage(null);
    try {
      const result = await linkedInPublish(
        {
          postId,
          channel: channel.trim(),
          text: copy.trim(),
          link: isUrl(ctaLink) ? ctaLink.trim() : undefined,
          title: topic.trim(),
          files: attachments.map(({ file, altText }) => ({ file, altText })),
        },
        setPublishStage,
      );
      onSave(
        buildPost({
          status: "published",
          publishedAt: result.publishedAt,
          date: date || todayIso(),
          postUrl: result.url || undefined,
          linkedinUrn: result.urn || undefined,
          linkedinOrgId: result.orgId,
        }),
      );
    } catch (err) {
      setPublishError(linkedInErrorMessage(err));
      setPublishing(false);
      setPublishStage(null);
      setConfirmingPublish(false);
    }
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static">
              {mode === "create" ? "New social post" : "Edit social post"}
            </h2>
            {initial.source === "sprout" && (
              <div className="modal-sub">Added from Sprout Social when it was published there</div>
            )}
            {initial.source === "import" && (
              <div className="modal-sub">
                Imported from the 2026 social media calendar spreadsheet
              </div>
            )}
          </div>
          <button className="icon-btn" onClick={onCancel} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="modal-body">
          <label className="field">
            <span>Topic</span>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What the post is about"
              autoFocus
            />
          </label>

          <div className="modal-grid">
            <label className="field">
              <span>Channel</span>
              <select
                value={channelIsCustom ? "__other__" : channel}
                onChange={(e) => {
                  if (e.target.value === "__other__") {
                    setChannelIsCustom(true);
                    setChannel("");
                  } else {
                    setChannelIsCustom(false);
                    setChannel(e.target.value);
                  }
                }}
              >
                {channels.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="__other__">New channel…</option>
              </select>
              {channelIsCustom && (
                <input
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  placeholder="Channel name"
                  autoFocus
                />
              )}
            </label>
            <label className="field">
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.label}>
                    {c.label}
                  </option>
                ))}
                {category && !categories.some((c) => c.label === category) && (
                  <option value={category}>{category} (no longer in the list)</option>
                )}
              </select>
            </label>
            <label className="field">
              <span>Owner</span>
              <input
                list="soc-owner-options"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="Who's driving it"
              />
              <datalist id="soc-owner-options">
                {owners.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span>Publish date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <span className="field-hint">
                Leave blank to park it in the month's Unscheduled tray.
              </span>
            </label>
            <label className="field">
              <span>Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SocialPostStatus)}
              >
                {SOCIAL_POST_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span>Copy</span>
            <textarea
              className="soc-copy-input"
              value={copy}
              onChange={(e) => setCopy(e.target.value)}
              rows={8}
              placeholder="The post text, as it will be published"
            />
          </label>
          {hashtags.length > 0 && (
            <div className="soc-hashtags" role="group" aria-label="Company hashtags">
              <span className="soc-hashtags-label">Company hashtags</span>
              {hashtags.map((h) => {
                const on = hasTag(h.tag);
                return (
                  <button
                    key={h.id}
                    type="button"
                    className={`soc-hashtag-chip ${on ? "on" : ""}`}
                    onClick={() => toggleTag(h.tag)}
                    aria-pressed={on}
                    title={
                      (h.note ? `${h.note} · ` : "") +
                      (on ? "In the copy — click to remove" : "Click to add to the copy")
                    }
                  >
                    {h.tag}
                  </button>
                );
              })}
            </div>
          )}

          <div className="modal-grid">
            <div className="asset-field">
              <label className="field">
                <span>Asset</span>
                <textarea
                  value={asset}
                  onChange={(e) => setAsset(e.target.value)}
                  placeholder="Link to the image, video or PDF — one per line"
                  rows={2}
                />
              </label>
              <AssetPreview text={asset} />
            </div>
            <div className="asset-field">
              <label className="field">
                <span>Screenshot</span>
                <textarea
                  value={screenshot}
                  onChange={(e) => setScreenshot(e.target.value)}
                  placeholder="Link to a preview of the post"
                  rows={2}
                />
              </label>
              <AssetPreview text={screenshot} />
            </div>
            <label className="field" style={{ gridColumn: "1 / -1" }}>
              <span>CTA link</span>
              <input
                value={ctaLink}
                onChange={(e) => setCtaLink(e.target.value)}
                placeholder="https://…"
              />
              {isUrl(ctaLink) && (
                <a
                  className="brief-link"
                  href={ctaLink.trim()}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open link <Icon name="external-link" size={12} />
                </a>
              )}
            </label>
          </div>

          <label className="field">
            <span>Notes</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Timing, tags, anything the poster needs to know"
            />
          </label>

          <div className="asset-field">
            <label className="field">
              <span>Linked project</span>
            </label>
            <ProjectPicker
              projects={projects}
              workspaces={workspaces}
              value={projectId ? [projectId] : []}
              onChange={(ids) => setProjectId(ids[0] ?? "")}
              single
            />
            <div className="soc-project-row">
              <span className="field-hint">
                The board project this post promotes. The project's window
                lists every post linked to it.
              </span>
              {projectId &&
                projects.some((p) => p.id === projectId) &&
                onOpenProject && (
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={() => onOpenProject(projectId)}
                    title="Close this post and open the project"
                  >
                    Open project <Icon name="external-link" size={12} />
                  </button>
                )}
            </div>
          </div>

          <div className="asset-field">
            <label className="field">
              <span>Big Rocks</span>
            </label>
            <BigRockPicker rocks={bigRocks} value={bigRockIds} onChange={setBigRockIds} />
            <span className="field-hint">
              Which of the team's Big Rocks this post serves. It also counts towards
              the rocks of its linked project, or of the campaign whose milestone
              created it.
            </span>
          </div>

          <label className="soc-check">
            <input
              type="checkbox"
              checked={evergreen}
              onChange={(e) => setEvergreen(e.target.checked)}
            />
            <span>
              Keep in the evergreen library
              <span className="soc-check-hint">
                Reusable copy with no event dependency. Shows under Evergreen so it can be scheduled again later.
              </span>
            </span>
          </label>

          <div className="modal-section soc-publish">
            <h3>Publish</h3>

            {sproutMapping && (
              <div className="soc-direct soc-sprout">
                <h4>Sprout Social</h4>
                {sproutSentAlready && (
                  <p className="soc-publish-note">
                    Sent to Sprout as a draft
                    {sproutSent.sproutSentAt
                      ? ` on ${new Date(sproutSent.sproutSentAt).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}`
                      : ""}
                    {sproutSent.sproutScheduledAt
                      ? `, set to go out ${new Date(sproutSent.sproutScheduledAt).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}`
                      : ""}
                    . Edits here don't change the draft.{" "}
                    {isUrl(sproutSent.sproutUrl ?? "") && (
                      <a href={sproutSent.sproutUrl} target="_blank" rel="noreferrer">
                        Open in Sprout <Icon name="external-link" size={12} />
                      </a>
                    )}
                  </p>
                )}
                {isAdmin ? (
                  <>
                    <div className="soc-publish-actions">
                      {date && (
                        <label className="field soc-sprout-time">
                          <span>Time to go out</span>
                          <input
                            type="time"
                            value={sproutTime}
                            onChange={(e) => setSproutTime(e.target.value)}
                            disabled={sproutBusy}
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={sendToSprout}
                        disabled={sproutBusy || !copy.trim()}
                        title={copy.trim() ? "Create a draft of this post in Sprout" : "Add some copy first"}
                      >
                        {sproutBusy
                          ? "Sending to Sprout…"
                          : sproutSentAlready
                            ? "Send to Sprout again"
                            : "Send to Sprout as a draft"}
                      </button>
                    </div>
                    <span className="field-hint">
                      Creates a draft for {sproutProfiles.map(sproutProfileLabel).join(", ") || "the linked profiles"}
                      {sproutScheduled
                        ? `, set to go out ${sproutScheduled.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} your time`
                        : date
                          ? ", with no time set because that date and time have passed"
                          : ", with no time set because the post has no date"}
                      . Nothing is public until someone approves it in Sprout. The copy
                      {isUrl(ctaLink) ? " and CTA link go" : " goes"} across; the asset is added in Sprout.
                      {sproutSentAlready && " Sending again makes new drafts and leaves the old ones in Sprout."}
                    </span>
                  </>
                ) : (
                  !sproutSentAlready && (
                    <p className="field-hint">An admin can send this to Sprout as a draft from here.</p>
                  )
                )}
                {sproutNote && (
                  <p
                    className={sproutNote.bad ? "soc-publish-error" : "soc-publish-note"}
                    role={sproutNote.bad ? "alert" : "status"}
                  >
                    {sproutNote.text}
                  </p>
                )}
              </div>
            )}

            {alreadyLive ? (
              <p className="soc-publish-note">
                On the {pageName} page
                {initial.publishedAt
                  ? ` since ${new Date(initial.publishedAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}`
                  : ""}
                . Edits here don't change the live post.
              </p>
            ) : null}
            {alreadyLive && connected && isAdmin && (
              <div className="soc-publish-actions">
                <button type="button" className="btn-mini" onClick={checkDeleted} disabled={releasing}>
                  {releasing ? "Checking LinkedIn…" : "Deleted it on LinkedIn? Publish again"}
                </button>
                <span className="field-hint">
                  Checks the post is gone from the page, then lets you publish it again from here.
                </span>
              </div>
            )}
            {alreadyLive && releaseNote && (
              <p className="soc-publish-error" role="alert">
                {releaseNote}
              </p>
            )}
            {released && (
              <p className="soc-publish-note">
                LinkedIn confirms the post is gone. It's back to Ready and can be published again.
              </p>
            )}
            {alreadyLive ? null : connected && isAdmin ? (
              <div className="soc-direct">
                <div className="soc-direct-file">
                  <input
                    ref={fileInput}
                    type="file"
                    accept={LINKEDIN_FILE_ACCEPT}
                    hidden
                    multiple
                    onChange={(e) => {
                      addFiles(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={() => fileInput.current?.click()}
                    disabled={publishing || (onlyImages && attachments.length >= LINKEDIN_MAX_IMAGES)}
                  >
                    <Icon name="upload" size={13} />{" "}
                    {attachments.length === 0
                      ? "Attach images, a video or a document"
                      : onlyImages
                        ? "Add images"
                        : "Change file"}
                  </button>
                  {attachments.length === 0 ? (
                    <span className="field-hint">
                      {linkCard
                        ? "No file: the CTA link goes out as a link card, with the title and image read from its page."
                        : `Optional. Up to ${LINKEDIN_MAX_IMAGES} images (JPG, PNG, GIF; 20 MB together), one document (PDF, PowerPoint, Word) up to 20 MB, or one MP4 video up to 500 MB. The asset links above aren't uploaded for you.`}
                    </span>
                  ) : attachments.length > 1 ? (
                    <span className="field-hint">
                      {attachments.length} images, {megabytes(attachedBytes)} of 20 MB. They appear on
                      LinkedIn in this order.
                    </span>
                  ) : null}
                </div>
                {attachments.length > 0 && (
                  <ul className="soc-direct-files">
                    {attachments.map((a, i) => {
                      const isImage = linkedInFileIsImage(a.file);
                      return (
                        <li key={a.id}>
                          {isImage && <AttachmentThumb file={a.file} />}
                          <div className="soc-direct-file-body">
                            <span className="soc-direct-filename">
                              {a.file.name} · {megabytes(a.file.size)}
                            </span>
                            {isImage && (
                              <label className="field">
                                <input
                                  value={a.altText}
                                  onChange={(e) => setAttachmentAlt(a.id, e.target.value)}
                                  placeholder="Alt text: what the image shows, for screen readers"
                                  aria-label={`Alt text for ${a.file.name}`}
                                  maxLength={300}
                                  disabled={publishing}
                                />
                              </label>
                            )}
                          </div>
                          {i > 0 && (
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => moveAttachmentUp(i)}
                              disabled={publishing}
                              aria-label={`Move ${a.file.name} up`}
                            >
                              Move up
                            </button>
                          )}
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => removeAttachment(a.id)}
                            disabled={publishing}
                            aria-label={`Remove ${a.file.name}`}
                          >
                            Remove
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {confirmingPublish ? (
                  <div className="soc-direct-confirm" role="group" aria-label="Confirm publishing">
                    <span>
                      {publishing
                        ? publishingLabel
                        : `This posts publicly as ${pageName} straight away${
                            attachments.length > 1
                              ? `, with ${attachments.length} images`
                              : attachments.length === 1
                                ? `, with ${attachments[0].file.name}`
                                : linkCard
                                  ? ", with a link card"
                                  : ""
                          }.`}
                    </span>
                    <button
                      type="button"
                      className="btn-mini soc-linkedin-btn"
                      onClick={publishNow}
                      disabled={publishing}
                    >
                      {publishing ? "Publishing…" : "Yes, publish"}
                    </button>
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={() => setConfirmingPublish(false)}
                      disabled={publishing}
                    >
                      Not yet
                    </button>
                  </div>
                ) : (
                  <div className="soc-publish-actions">
                    <button
                      type="button"
                      className="btn-mini soc-linkedin-btn"
                      onClick={() => {
                        setPublishError(null);
                        setConfirmingPublish(true);
                      }}
                      disabled={!!publishBlocker}
                      title={publishBlocker ?? `Post this to the ${pageName} page now`}
                    >
                      <LinkedInGlyph />
                      Publish to {pageName || "LinkedIn"}
                    </button>
                    <span className="field-hint">
                      Posts as the page, then marks this published with its live link.
                    </span>
                  </div>
                )}
                {publishBlocker && copyLength > 0 && (
                  <p className="field-hint warn">{publishBlocker}</p>
                )}
                {publishError && (
                  <p className="soc-publish-error" role="alert">
                    {publishError}
                  </p>
                )}
              </div>
            ) : connected ? (
              <p className="field-hint">
                An admin can publish this straight to the {pageName || "LinkedIn"} page from
                here. Otherwise post it by hand below.
              </p>
            ) : null}

            {!alreadyLive && (
              <details className="soc-manual" open={!(connected && isAdmin) || undefined}>
                <summary>{connected && isAdmin ? "Or post it by hand" : "Post it by hand"}</summary>
                <div className="soc-publish-actions">
                  <button
                    type="button"
                    className="btn-mini"
                    onClick={openLinkedIn}
                    disabled={!copy.trim()}
                    title={
                      copy.trim()
                        ? "Open LinkedIn's composer with this copy"
                        : "Add some copy first"
                    }
                  >
                    <LinkedInGlyph />
                    Open LinkedIn's composer
                  </button>
                  {status !== "published" && (
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={markPublished}
                      disabled={!canSave}
                      title="Set the status to Published and save"
                    >
                      Mark as published
                    </button>
                  )}
                </div>
                {shareNote && <p className="soc-publish-note">{shareNote}</p>}
                <ol className="soc-publish-steps">
                  <li>
                    In the composer, click the name at the top and choose the{" "}
                    <strong>{channel.trim() || "brand"}</strong> page as the author.
                  </li>
                  <li>
                    Check the copy came through (it's on your clipboard if not),
                    then attach the asset from the link above.
                  </li>
                  <li>
                    Post it, paste the live link below and mark it published.
                  </li>
                </ol>
              </details>
            )}

            <label className="field">
              <span>Live post link</span>
              <input
                value={postUrl}
                onChange={(e) => setPostUrl(e.target.value)}
                placeholder="https://www.linkedin.com/posts/…"
                readOnly={alreadyLive}
              />
              {isUrl(postUrl) && (
                <a
                  className="brief-link"
                  href={postUrl.trim()}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open on LinkedIn <Icon name="external-link" size={12} />
                </a>
              )}
            </label>
            {initial.publishedAt && !alreadyLive && !released && (
              <p className="field-hint">
                Marked published{" "}
                {new Date(initial.publishedAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
                .
              </p>
            )}

            {liveStats && liveStats.impressions !== undefined && (
              <div className="soc-post-stats">
                <h4>Performance on LinkedIn</h4>
                <dl>
                  {(
                    [
                      ["Impressions", formatCount(liveStats.impressions)],
                      ["Clicks", formatCount(liveStats.clicks)],
                      ["Reactions", formatCount(liveStats.reactions)],
                      ["Comments", formatCount(liveStats.comments)],
                      ["Reposts", formatCount(liveStats.shares)],
                      ["Engagement", formatRate(liveStats.engagement)],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
                {liveStats.updatedAt && (
                  <p className="field-hint">
                    Organic only, as of{" "}
                    {new Date(liveStats.updatedAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    . Refreshed every night.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <footer className="modal-foot">
          {mode === "edit" && onDelete && (
            confirmingDelete ? (
              <>
                <span className="delete-confirm-prompt">Delete this post?</span>
                <button className="danger" onClick={onDelete}>
                  Yes, delete
                </button>
                <button onClick={() => setConfirmingDelete(false)}>Keep</button>
              </>
            ) : (
              <button
                className="danger"
                style={{ marginRight: "auto" }}
                onClick={() => setConfirmingDelete(true)}
              >
                Delete
              </button>
            )
          )}
          <button onClick={onCancel}>Cancel</button>
          <button className="primary" onClick={submit} disabled={!canSave}>
            {mode === "create" ? "Add post" : "Save changes"}
          </button>
        </footer>
      </div>
    </div>
  );
}
