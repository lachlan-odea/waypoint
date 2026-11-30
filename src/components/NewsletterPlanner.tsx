import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  Designer,
  NewsletterArticle,
  NewsletterArticleStatus,
  NewsletterAudience,
  NewsletterIssue,
  NewsletterShare,
} from "../types";
import { Icon } from "./Icon";
import { AssetPreview } from "./AssetPreview";
import { parseAssetLinks } from "../assetLinks";
import {
  claimNewsletterToken,
  copyLegacyNewsletters,
  deleteNewsletter,
  setNewsletter,
  setNewsletterShare,
  subscribeNewsletterShare,
  subscribeNewsletters,
} from "../firestore";
import { newShareToken } from "../campaignExport";
import { NEWSLETTER_PAGE_FILE_NAME, downloadNewsletterPage } from "../newsletterPageExport";
import { SharePointGuideModal } from "./SharePointGuideModal";
import { monthTitle } from "../events";
import { downloadNewsletters } from "../newsletterExport";
import { hostOf, normaliseUrl } from "../tools";
import {
  ACADEMY_SLOTS,
  ARTICLE_STATUSES,
  AUDIENCES,
  FIXED_ARTICLES,
  FOLLOWS,
  HIGHLIGHT_AFTER,
  PARTNER_SLOTS,
  articleAt,
  articleSlots,
  audienceLabel,
  backToFollowing,
  copyLink,
  copyParts,
  currentMonth,
  hasAcademy,
  hasPartnerSlots,
  issueToStore,
  monthKey,
  newArticleId,
  parseSlot,
  placeArticle,
  plannedArticles,
  removeArticle,
  resolveIssue,
  shiftMonth,
  slotLabel,
  statusMeta,
  tagsInUse,
  type NewsletterSlot,
} from "../newsletter";

type Props = {
  designers: Designer[];
  currentDesignerName: string;
  onBack: () => void;
  onWriteError: (err: unknown) => void;
};

const MONTH_SHORT = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleDateString(undefined, { month: "short" }),
);

// The Newsletter planner: the month's newsletter in its three versions
// (Customer, Prospect, Partner), each laid out the way it reads. Overview,
// Article 1 and 2, the highlighted article, Article 3 and 4, then any more
// the month needs; Customer and Partner close with Academy 1 and 2, and
// Partner has Partner 1 and 2 under its overview.
// Prospect and Partner show the Customer version until something they
// share with it is changed. Everyone on the team plans the same issues, so every
// change saves straight away. The planner can also be put on SharePoint as
// a page teams outside Waypoint edit (src/newsletterPageExport.ts); it
// works on these same issues.
export function NewsletterPlanner({
  designers,
  currentDesignerName,
  onBack,
  onWriteError,
}: Props) {
  const [month, setMonth] = useState(currentMonth);
  const [audience, setAudience] = useState<NewsletterAudience>("customer");
  // Armed by the first click on "Follow … again", which discards a version.
  const [armFollow, setArmFollow] = useState(false);
  // null until the first snapshot arrives.
  const [issues, setIssues] = useState<NewsletterIssue[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  // The slot whose article is being added or edited.
  const [editing, setEditing] = useState<NewsletterSlot | null>(null);
  const [editingOverview, setEditingOverview] = useState(false);
  // Where the issues live (their share token) and where the planner's
  // SharePoint page is. null until it has loaded.
  const [share, setShare] = useState<NewsletterShare | null>(null);
  const [sharing, setSharing] = useState(false);
  const shareToken = share?.shareToken;
  const claiming = useRef(false);
  const copying = useRef(false);

  useEffect(() => {
    return subscribeNewsletterShare(setShare, (err) => {
      console.warn("Couldn't load the newsletter planner's settings", err);
      setLoadError(true);
    });
  }, []);

  // The first time the planner is ever opened it has no token yet.
  useEffect(() => {
    if (!share || share.shareToken || claiming.current) return;
    claiming.current = true;
    claimNewsletterToken(newShareToken()).catch((err) => {
      console.warn("Couldn't set up the newsletter planner", err);
      setLoadError(true);
    });
  }, [share]);

  // Bring across what was planned before the issues moved under the token.
  // Tried on every opening until it has worked once.
  const legacyCopied = share?.legacyCopied;
  useEffect(() => {
    if (!shareToken || legacyCopied || copying.current) return;
    copying.current = true;
    copyLegacyNewsletters(shareToken).catch((err) => {
      console.warn("Couldn't bring the earlier newsletter plans across", err);
      setLoadError(true);
    });
  }, [shareToken, legacyCopied]);

  useEffect(() => {
    if (!shareToken) return;
    return subscribeNewsletters(
      shareToken,
      (next) => {
        setIssues(next);
        setLoadError(false);
      },
      (err) => {
        console.warn("Couldn't load the newsletter plans", err);
        setLoadError(true);
      },
    );
  }, [shareToken]);

  useEffect(() => {
    if (!armFollow) return;
    const t = setTimeout(() => setArmFollow(false), 4000);
    return () => clearTimeout(t);
  }, [armFollow]);

  const { issue, following } = useMemo(
    () => resolveIssue(issues ?? [], month, audience),
    [issues, month, audience],
  );
  // The version this one follows by default, if it's one that does.
  const follows = FOLLOWS[audience];
  const slots = articleSlots(issue);
  const planned = plannedArticles(issue);
  const ready = planned.filter((a) => a.status === "ready").length;
  const year = Number(month.slice(0, 4));

  // How many articles each month of this year has, for the month strip.
  const countByMonth = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < 12; i++) {
      const key = monthKey(year, i);
      map.set(key, plannedArticles(resolveIssue(issues ?? [], key, audience).issue).length);
    }
    return map;
  }, [issues, year, audience]);

  function stamp(doc: NewsletterIssue): NewsletterIssue {
    return {
      ...doc,
      updatedAt: new Date().toISOString(),
      updatedByName: currentDesignerName,
    };
  }

  // A following version stays following while only its own sections
  // (Partner 1 and 2) change; any other change saves it as its own.
  function save(next: NewsletterIssue) {
    if (!shareToken) return;
    setNewsletter(shareToken, stamp(issueToStore(issue, next, following))).catch(onWriteError);
  }

  // Back to following: drops what was changed here, keeping Partner 1 and 2.
  function followAgain() {
    if (!shareToken) return;
    const keep = backToFollowing(issue);
    (keep
      ? setNewsletter(shareToken, stamp(keep))
      : deleteNewsletter(shareToken, issue.id)
    ).catch(onWriteError);
  }

  const tags = useMemo(() => tagsInUse(issues ?? []), [issues]);

  function renderSlot(slot: NewsletterSlot) {
    return (
      <ArticleSlot
        key={slot}
        slot={slot}
        article={articleAt(issue, slot)}
        designers={designers}
        onOpen={() => setEditing(slot)}
      />
    );
  }

  return (
    <section className="workspace-section nl">
      <div className="nl-crumbs">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <Icon name="chevron-left" size={14} /> Tools
        </button>
        <span className="eyebrow">Newsletter planner</span>
      </div>

      <div className="soc-toolbar">
        <div className="soc-monthnav">
          <button
            type="button"
            className="btn-mini"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Previous month"
          >
            <Icon name="chevron-left" size={16} />
          </button>
          <h2 className="soc-month-title">{monthTitle(month)}</h2>
          <button
            type="button"
            className="btn-mini"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            aria-label="Next month"
          >
            <Icon name="chevron-right" size={16} />
          </button>
          {month !== currentMonth() && (
            <button
              type="button"
              className="btn-mini"
              onClick={() => setMonth(currentMonth())}
            >
              This month
            </button>
          )}
        </div>
        <div className="soc-toolbar-right">
          <span className="muted small">
            {planned.length === 0
              ? "Nothing planned yet"
              : `${planned.length} article${planned.length === 1 ? "" : "s"} planned · ${ready} ready`}
          </span>
          <button
            type="button"
            className="btn-mini"
            disabled={issues === null}
            title={`Download ${monthTitle(month)}'s Customer, Prospect and Partner newsletters as an Excel file, one sheet each`}
            onClick={() => downloadNewsletters(issues ?? [], month)}
          >
            <Icon name="download" size={14} /> Export to Excel
          </button>
          {share?.sharePointUrl && (
            <a
              className="btn-mini"
              href={share.sharePointUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="The planner's page on SharePoint, where teams outside Waypoint edit the newsletters"
            >
              <Icon name="external-link" size={14} /> Open on SharePoint
            </a>
          )}
          <button
            type="button"
            className="btn-mini"
            disabled={!shareToken}
            title="A SharePoint page of this planner that teams outside Waypoint can edit without signing in. Anyone who can open the page can change the newsletters."
            onClick={() => setSharing(true)}
          >
            <Icon name="browser" size={14} />{" "}
            {share?.sharePointUrl ? "Update SharePoint page" : "Share on SharePoint"}
          </button>
        </div>
      </div>

      <div className="nl-versions">
        <div className="soc-tabs" role="tablist" aria-label="Newsletter version">
          {AUDIENCES.map((a) => (
            <button
              type="button"
              role="tab"
              key={a.value}
              aria-selected={audience === a.value}
              className={audience === a.value ? "active" : ""}
              onClick={() => {
                setAudience(a.value);
                setArmFollow(false);
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
        {follows && issues !== null && !loadError && (
          <div className="nl-follow muted small">
            {following ? (
              <span>
                Following the {audienceLabel(follows)} newsletter. Change
                anything here and {audienceLabel(audience)} becomes its own
                version for {monthTitle(month)}.
                {hasPartnerSlots(audience) &&
                  " Partner 1 and Partner 2 are its own either way."}
              </span>
            ) : (
              <>
                <span>
                  {audienceLabel(audience)} has its own version this month, so{" "}
                  {audienceLabel(follows)} changes no longer carry over.
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${armFollow ? "btn-danger" : "btn-ghost"}`}
                  onClick={() => {
                    if (!armFollow) {
                      setArmFollow(true);
                      return;
                    }
                    setArmFollow(false);
                    followAgain();
                  }}
                >
                  {armFollow
                    ? `Click again to discard the ${audienceLabel(audience)} changes`
                    : `Follow ${audienceLabel(follows)} again`}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="nl-months" role="group" aria-label={`Months of ${year}`}>
        {MONTH_SHORT.map((label, i) => {
          const key = monthKey(year, i);
          const count = countByMonth.get(key) ?? 0;
          return (
            <button
              type="button"
              key={key}
              className={`nl-month ${key === month ? "active" : ""}`}
              aria-pressed={key === month}
              aria-label={`${monthTitle(key)}, ${count} article${count === 1 ? "" : "s"}`}
              onClick={() => setMonth(key)}
            >
              <span>{label}</span>
              <span className="nl-month-count mono">{count || "–"}</span>
            </button>
          );
        })}
      </div>

      {loadError ? (
        <p className="nl-note">
          The newsletter plans couldn't be loaded. If the planner has just
          been updated, its Firestore rules may not be deployed yet.
        </p>
      ) : issues === null ? (
        <p className="nl-note">Loading the plan…</p>
      ) : (
        <div className="nl-issue">
          <div className="nl-slot">
            <div className="nl-slot-label eyebrow">Overview</div>
            {issue.overviewTitle || issue.overview ? (
              <div className="nl-article">
                <div className="nl-article-body">
                  <div className="nl-article-head">
                    <span className="nl-article-title">
                      {issue.overviewTitle || "Untitled overview"}
                    </span>
                    <button
                      type="button"
                      className="icon-btn nl-article-edit"
                      title="Edit"
                      aria-label="Edit the overview"
                      onClick={() => setEditingOverview(true)}
                    >
                      <Icon name="edit" size={15} />
                    </button>
                  </div>
                  {issue.overview && (
                    <p className="nl-article-summary">
                      <CopyText copy={issue.overview} />
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="nl-empty"
                onClick={() => setEditingOverview(true)}
              >
                <Icon name="add-plus" size={16} />
                Add the overview
              </button>
            )}
          </div>

          {hasPartnerSlots(audience) && PARTNER_SLOTS.map((slot) => renderSlot(slot))}

          {slots.slice(0, HIGHLIGHT_AFTER).map((_, i) => renderSlot(i))}
          {renderSlot("highlight")}
          {slots.slice(HIGHLIGHT_AFTER).map((_, i) => renderSlot(i + HIGHLIGHT_AFTER))}

          <button
            type="button"
            className="nl-add-more"
            onClick={() => setEditing(slots.length)}
          >
            <Icon name="add-plus" size={16} /> Add another article
          </button>

          {hasAcademy(audience) && ACADEMY_SLOTS.map((slot) => renderSlot(slot))}

          {issue.updatedAt && (
            <p className="muted small nl-updated">
              Last changed {new Date(issue.updatedAt).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
              })}
              {issue.updatedByName ? ` by ${issue.updatedByName}` : ""}
            </p>
          )}
        </div>
      )}

      {sharing && shareToken && (
        <SharePointGuideModal
          fileName={NEWSLETTER_PAGE_FILE_NAME}
          initialUrl={share?.sharePointUrl}
          subject="newsletter planner"
          onDownload={() => downloadNewsletterPage(shareToken)}
          onSave={(url) => {
            setNewsletterShare({ sharePointUrl: url }).catch(onWriteError);
            setSharing(false);
          }}
          onCancel={() => setSharing(false)}
        />
      )}

      {editingOverview && (
        <OverviewModal
          issue={issue}
          onCancel={() => setEditingOverview(false)}
          onSave={(overviewTitle, overview) => {
            save({ ...issue, overviewTitle, overview });
            setEditingOverview(false);
          }}
        />
      )}

      {editing !== null && (
        <ArticleModal
          issue={issue}
          origin={editing}
          designers={designers}
          tags={tags}
          onCancel={() => setEditing(null)}
          onSave={(article, target) => {
            save(placeArticle(issue, editing, target, article));
            setEditing(null);
          }}
          onRemove={() => {
            save(removeArticle(issue, editing));
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

// The overview's form: a title and its copy, opened from the overview card
// the same way an article is.
function OverviewModal({
  issue,
  onSave,
  onCancel,
}: {
  issue: NewsletterIssue;
  onSave: (title: string, copy: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(issue.overviewTitle ?? "");
  const [copy, setCopy] = useState(issue.overview ?? "");
  const existing = !!(issue.overviewTitle || issue.overview);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  function save() {
    onSave(title.trim(), copy.trim());
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div
        className="modal tool-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nl-overview-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static" id="nl-overview-title">
              {existing ? "Edit the overview" : "Add the overview"}
            </h2>
            <div className="modal-sub">
              {monthTitle(issue.month)} {audienceLabel(issue.audience)} newsletter · Overview
            </div>
          </div>
          <button className="icon-btn" onClick={onCancel} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="modal-body">
          <label className="field">
            <span>Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="The overview's headline"
              maxLength={140}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
              }}
            />
          </label>

          <CopyField
            label="Copy"
            value={copy}
            onChange={setCopy}
            placeholder="The few lines that open this month's newsletter"
            rows={6}
          />
        </div>

        <footer className="modal-foot">
          <div />
          <div className="tool-modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={save}>
              {existing ? "Save changes" : "Add overview"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

// Copy as it reads, with its [words](address) links as real links.
function CopyText({ copy }: { copy: string }) {
  return (
    <>
      {copyParts(copy).map((part, i) =>
        part.url ? (
          <a key={i} href={part.url} target="_blank" rel="noopener noreferrer">
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </>
  );
}

const COPY_MAX = 2000;

// A copy box with an Add link button. Select some words and click it (or
// click it with nothing selected), give the address, and the link is
// written into the copy as [words](address).
function CopyField({
  label,
  value,
  onChange,
  placeholder,
  rows,
}: {
  label: ReactNode;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  rows: number;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  // The link being added: where it goes in the copy, its words and address.
  const [link, setLink] = useState<{
    start: number;
    end: number;
    text: string;
    url: string;
  } | null>(null);

  function startLink() {
    const el = box.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    setLink({ start, end, text: value.slice(start, end), url: "" });
  }

  function insertLink() {
    if (!link || !link.url.trim()) return;
    const markdown = copyLink(link.text, normaliseUrl(link.url));
    onChange(
      (value.slice(0, link.start) + markdown + value.slice(link.end)).slice(0, COPY_MAX),
    );
    setLink(null);
    box.current?.focus();
  }

  return (
    <div className="field nl-copy-field">
      <div className="nl-copy-head">
        <span>{label}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={startLink}>
          <Icon name="link" size={13} /> Add link
        </button>
      </div>
      <textarea
        ref={box}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        maxLength={COPY_MAX}
      />
      {link && (
        <div className="nl-copy-link">
          <input
            value={link.text}
            onChange={(e) => setLink({ ...link, text: e.target.value })}
            placeholder="Words to link"
            aria-label="Words to link"
          />
          <input
            value={link.url}
            onChange={(e) => setLink({ ...link, url: e.target.value })}
            placeholder="https://…"
            aria-label="Link address"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                insertLink();
              }
            }}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={insertLink}
            disabled={!link.url.trim()}
          >
            Insert
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLink(null)}>
            Cancel
          </button>
        </div>
      )}
      <span className="field-hint">
        Links are written as [words](address) and show as links on the newsletter.
      </span>
    </div>
  );
}

// The article's image, when its link is something the browser can show.
// Links it can't load (a page, or a file that needs a sign-in this browser
// doesn't have) show nothing here; the Image link is still on the card.
function ArticleThumb({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const link = parseAssetLinks(url)[0];
  return (
    <a
      className="nl-thumb"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title="Open the image"
    >
      <img
        src={link?.previewUrl ?? link?.url ?? url}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </a>
  );
}

function ArticleSlot({
  slot,
  article,
  designers,
  onOpen,
}: {
  slot: NewsletterSlot;
  article: NewsletterArticle | null;
  designers: Designer[];
  onOpen: () => void;
}) {
  const label = slotLabel(slot);
  const highlight = slot === "highlight";
  // Blue for the highlighted article, peach for the Partner and Academy ones.
  const tone = highlight ? "highlight" : typeof slot === "string" ? "peach" : "";

  if (!article) {
    return (
      <div className={`nl-slot ${tone}`}>
        <div className="nl-slot-label eyebrow">
          <span>{label}</span>
        </div>
        <button type="button" className="nl-empty" onClick={onOpen}>
          <Icon name="add-plus" size={16} />
          {highlight
            ? "Add the highlighted article"
            : typeof slot === "string"
              ? `Add ${label}`
              : "Add an article"}
        </button>
      </div>
    );
  }

  const status = statusMeta(article.status);
  const owner = designers.find((d) => d.id === article.ownerId);

  return (
    <div className={`nl-slot ${tone}`}>
      <div className="nl-slot-label eyebrow">
          <span>{label}</span>
        </div>
      <div className="nl-article">
        {article.imageUrl && (
          <ArticleThumb key={article.imageUrl} url={normaliseUrl(article.imageUrl)} />
        )}
        <div className="nl-article-body">
        <div className="nl-article-head">
          <span className="nl-article-title">{article.title}</span>
          {article.tag && <span className="nl-tag">{article.tag}</span>}
          <span className={`wp-status ${status.tone}`}>{status.label}</span>
          <button
            type="button"
            className="icon-btn nl-article-edit"
            title="Edit"
            aria-label={`Edit ${article.title}`}
            onClick={onOpen}
          >
            <Icon name="edit" size={15} />
          </button>
        </div>
        {article.summary && (
          <p className="nl-article-summary">
            <CopyText copy={article.summary} />
          </p>
        )}
        {(owner || article.url || article.imageUrl) && (
          <div className="nl-article-meta">
            {owner && (
              <span>
                <Icon name="user-profile" size={13} /> {owner.name}
              </span>
            )}
            {article.url && (
              <a href={normaliseUrl(article.url)} target="_blank" rel="noopener noreferrer">
                <Icon name="external-link" size={13} /> Article · {hostOf(article.url)}
              </a>
            )}
            {article.imageUrl && (
              <a href={normaliseUrl(article.imageUrl)} target="_blank" rel="noopener noreferrer">
                <Icon name="file" size={13} /> Image · {hostOf(article.imageUrl)}
              </a>
            )}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

function ArticleModal({
  issue,
  origin,
  designers,
  tags,
  onSave,
  onRemove,
  onCancel,
}: {
  issue: NewsletterIssue;
  // The slot that was clicked: the article's current place, or where a new
  // one will go.
  origin: NewsletterSlot;
  designers: Designer[];
  // Content tags already in use, offered as suggestions.
  tags: string[];
  onSave: (article: NewsletterArticle, target: NewsletterSlot) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const existing = articleAt(issue, origin);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [summary, setSummary] = useState(existing?.summary ?? "");
  const [url, setUrl] = useState(existing?.url ?? "");
  const [imageUrl, setImageUrl] = useState(existing?.imageUrl ?? "");
  const [tag, setTag] = useState(existing?.tag ?? "");
  const [ownerId, setOwnerId] = useState(existing?.ownerId ?? "");
  const [status, setStatus] = useState<NewsletterArticleStatus>(existing?.status ?? "idea");
  const [target, setTarget] = useState<NewsletterSlot>(origin);
  const [armRemove, setArmRemove] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  useEffect(() => {
    if (!armRemove) return;
    const t = setTimeout(() => setArmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [armRemove]);

  // Every place the article could go, in reading order: the slots on the
  // page, plus the next new one when this article is being added there.
  const positions = useMemo(() => {
    const count = Math.max(
      articleSlots(issue).length,
      typeof origin === "number" ? origin + 1 : 0,
    );
    const list: NewsletterSlot[] = Array.from({ length: count }, (_, i) => i);
    list.splice(HIGHLIGHT_AFTER, 0, "highlight");
    if (hasPartnerSlots(issue.audience)) list.unshift(...PARTNER_SLOTS);
    if (hasAcademy(issue.audience)) list.push(...ACADEMY_SLOTS);
    return list;
  }, [issue, origin]);

  const valid = title.trim().length > 0;

  function save() {
    if (!valid) return;
    onSave(
      {
        id: existing?.id ?? newArticleId(),
        title: title.trim(),
        summary: summary.trim() || undefined,
        url: url.trim() ? normaliseUrl(url) : undefined,
        imageUrl: imageUrl.trim() ? normaliseUrl(imageUrl) : undefined,
        tag: tag.trim() || undefined,
        ownerId: ownerId || undefined,
        status,
      },
      target,
    );
  }

  const displaced = target === origin ? null : articleAt(issue, target);
  const sortedDesigners = useMemo(
    () => [...designers].sort((a, b) => a.name.localeCompare(b.name)),
    [designers],
  );

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div
        className="modal tool-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nl-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static" id="nl-modal-title">
              {existing ? "Edit article" : "Add an article"}
            </h2>
            <div className="modal-sub">
              {monthTitle(issue.month)} {audienceLabel(issue.audience)} newsletter · {slotLabel(origin)}
            </div>
          </div>
          <button className="icon-btn" onClick={onCancel} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="modal-body">
          <label className="field">
            <span>Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="The article's headline, or a working title"
              maxLength={140}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && valid) save();
              }}
            />
          </label>

          <CopyField
            label={<>Copy <span className="muted">(optional)</span></>}
            value={summary}
            onChange={setSummary}
            placeholder="The article's copy for the email"
            rows={4}
          />

          <label className="field">
            <span>Link to webpage <span className="muted">(optional)</span></span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="The draft, the source or the published piece"
            />
          </label>

          <label className="field">
            <span>Image link <span className="muted">(optional)</span></span>
            <input
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="Where the article's image is saved"
            />
          </label>
          {imageUrl.trim() && (
            <div className="nl-image-preview">
              <AssetPreview text={normaliseUrl(imageUrl)} />
            </div>
          )}

          <label className="field">
            <span>Content tag <span className="muted">(optional)</span></span>
            <input
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="e.g. Product update, Case study, Event"
              maxLength={40}
              list="nl-tag-options"
            />
            <datalist id="nl-tag-options">
              {tags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>

          <div className="nl-modal-row">
            <label className="field">
              <span>Owner</span>
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Nobody yet</option>
                {sortedDesigners.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as NewsletterArticleStatus)}
              >
                {ARTICLE_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="field">
            <span>Position</span>
            <select
              value={String(target)}
              onChange={(e) =>
                setTarget(parseSlot(e.target.value))
              }
            >
              {positions.map((p) => (
                <option key={p} value={String(p)}>
                  {slotLabel(p)}
                </option>
              ))}
            </select>
            {displaced && (
              <span className="field-hint">
                “{displaced.title}” is there now and will move to {slotLabel(origin)}.
              </span>
            )}
            {typeof target === "number" && target >= FIXED_ARTICLES && !existing && target === origin && (
              <span className="field-hint">Added after the articles already on the newsletter.</span>
            )}
          </label>
        </div>

        <footer className="modal-foot">
          <div>
            {existing && (
              <button
                type="button"
                className={`btn btn-sm ${armRemove ? "btn-danger" : "btn-ghost"}`}
                onClick={() => (armRemove ? onRemove() : setArmRemove(true))}
              >
                <Icon name="trash" size={13} />{" "}
                {armRemove ? "Click again to remove" : "Remove"}
              </button>
            )}
          </div>
          <div className="tool-modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={!valid}>
              {existing ? "Save changes" : "Add article"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
