// The Newsletter planner's layout and the edits made to an issue
// (NewsletterIssue in types.ts). A newsletter always reads in the same
// order: Overview, Article 1, Article 2, the highlighted article, Article 3,
// Article 4, then any further articles the month needs. Each month has
// three versions (Customer, Prospect, Partner); Prospect and Partner follow
// Customer until they're changed. Customer and Partner close with Academy 1 and 2, and
// Partner opens with Partner 1 and 2 straight under its overview.

import type {
  NewsletterArticle,
  NewsletterAudience,
  NewsletterArticleStatus,
  NewsletterIssue,
} from "./types";

export const AUDIENCES: { value: NewsletterAudience; label: string }[] = [
  { value: "customer", label: "Customer" },
  { value: "prospect", label: "Prospect" },
  { value: "partner", label: "Partner" },
];

export function audienceLabel(audience: NewsletterAudience): string {
  return AUDIENCES.find((a) => a.value === audience)?.label ?? audience;
}

// The version another one shows until it has been changed.
export const FOLLOWS: Partial<Record<NewsletterAudience, NewsletterAudience>> = {
  prospect: "customer",
  partner: "customer",
};

export function issueId(month: string, audience: NewsletterAudience): string {
  return `${month}_${audience}`;
}

// The issue to show for a month and version, and whether it's a version
// showing the one it follows. A following version takes the sections the
// two share from the followed one, and keeps the sections that are only
// its own (Partner 1 and 2). It stops following the first time one of the
// shared sections is changed on it.
export function resolveIssue(
  issues: NewsletterIssue[],
  month: string,
  audience: NewsletterAudience,
): { issue: NewsletterIssue; following: boolean } {
  const id = issueId(month, audience);
  const own = issues.find((i) => i.id === id);
  const source = FOLLOWS[audience];
  if (!source || (own && !own.followsCustomer)) {
    return { issue: own ?? emptyIssue(month, audience), following: false };
  }
  const followed =
    issues.find((i) => i.id === issueId(month, source)) ?? emptyIssue(month, source);
  return {
    issue: {
      ...followed,
      id,
      month,
      audience,
      // Academy articles carry over only to a version that has them.
      academy: hasAcademy(audience) ? academySlots(followed) : [null, null],
      partner: own ? partnerSlots(own) : [null, null],
      followsCustomer: true,
    },
    following: true,
  };
}

// The sections a following version shares with the one it follows, as one
// comparable string.
function sharedSections(issue: NewsletterIssue): string {
  return JSON.stringify([
    issue.overviewTitle ?? "",
    issue.overview ?? "",
    issue.highlight ?? null,
    articleSlots(issue),
    hasAcademy(issue.audience) ? academySlots(issue) : null,
  ]);
}

// What a following version stores: only the sections that are its own.
function followingDoc(issue: NewsletterIssue): NewsletterIssue {
  return {
    id: issue.id,
    month: issue.month,
    audience: issue.audience,
    overview: "",
    highlight: null,
    articles: [],
    partner: partnerSlots(issue),
    followsCustomer: true,
    updatedAt: issue.updatedAt,
  };
}

// The document to save after an edit took `current` to `next`. A version
// that's following keeps following when the edit only touched its own
// sections; once a shared section changes it's saved whole, as its own.
export function issueToStore(
  current: NewsletterIssue,
  next: NewsletterIssue,
  following: boolean,
): NewsletterIssue {
  if (following && sharedSections(next) === sharedSections(current)) {
    return followingDoc(next);
  }
  return { ...next, followsCustomer: false };
}

// Going back to following: the document to keep, when the version has
// sections of its own worth keeping, or null when its document can go.
export function backToFollowing(issue: NewsletterIssue): NewsletterIssue | null {
  if (!hasPartnerSlots(issue.audience)) return null;
  if (partnerSlots(issue).every((a) => a == null)) return null;
  return followingDoc(issue);
}

// Article 1 to 4 are always on the page, filled or not.
export const FIXED_ARTICLES = 4;

// The highlighted article sits after this many articles.
export const HIGHLIGHT_AFTER = 2;

// The two Academy articles at the foot of the Customer and Partner versions.
export const ACADEMY_SLOTS = ["academy1", "academy2"] as const;
export type AcademySlot = (typeof ACADEMY_SLOTS)[number];

export function hasAcademy(audience: NewsletterAudience): boolean {
  return audience !== "prospect";
}

function isAcademy(slot: NewsletterSlot): slot is AcademySlot {
  return slot === "academy1" || slot === "academy2";
}

// The two sections under the overview on the Partner version.
export const PARTNER_SLOTS = ["partner1", "partner2"] as const;
export type PartnerSlot = (typeof PARTNER_SLOTS)[number];

export function hasPartnerSlots(audience: NewsletterAudience): boolean {
  return audience === "partner";
}

function isPartner(slot: NewsletterSlot): slot is PartnerSlot {
  return slot === "partner1" || slot === "partner2";
}

// Where an article sits: the highlighted spot, a Partner or Academy spot,
// or its index in `articles` (0 is Article 1).
export type NewsletterSlot = "highlight" | PartnerSlot | AcademySlot | number;

// A slot back from the text a <select> holds.
export function parseSlot(value: string): NewsletterSlot {
  return /^\d+$/.test(value) ? Number(value) : (value as NewsletterSlot);
}

export const ARTICLE_STATUSES: {
  value: NewsletterArticleStatus;
  label: string;
  // The .wp-status modifier it's drawn with.
  tone: string;
}[] = [
  { value: "idea", label: "Idea", tone: "draft" },
  { value: "drafting", label: "Drafting", tone: "in-progress" },
  { value: "review", label: "In review", tone: "review" },
  { value: "ready", label: "Ready", tone: "live" },
];

export function statusMeta(status: NewsletterArticleStatus) {
  return ARTICLE_STATUSES.find((s) => s.value === status) ?? ARTICLE_STATUSES[0];
}

export function slotLabel(slot: NewsletterSlot): string {
  if (slot === "highlight") return "Highlighted article";
  if (isAcademy(slot)) return `Academy ${ACADEMY_SLOTS.indexOf(slot) + 1}`;
  if (isPartner(slot)) return `Partner ${PARTNER_SLOTS.indexOf(slot) + 1}`;
  return `Article ${slot + 1}`;
}

// "2026-11" for today.
export function currentMonth(): string {
  const now = new Date();
  return monthKey(now.getFullYear(), now.getMonth());
}

// monthIndex is 0-based and may run past either end of the year.
export function monthKey(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  return monthKey(y, m - 1 + delta);
}

export function emptyIssue(
  month: string,
  audience: NewsletterAudience,
): NewsletterIssue {
  return {
    id: issueId(month, audience),
    month,
    audience,
    overview: "",
    highlight: null,
    articles: Array.from({ length: FIXED_ARTICLES }, () => null),
    academy: [null, null],
    partner: [null, null],
    updatedAt: "",
  };
}

// The first four slots always exist; past them, only articles that have
// been added (an emptied extra closes up rather than leaving a gap).
function tidy(articles: (NewsletterArticle | null)[]): (NewsletterArticle | null)[] {
  const fixed = Array.from(
    { length: FIXED_ARTICLES },
    (_, i) => articles[i] ?? null,
  );
  const extras = articles.slice(FIXED_ARTICLES).filter((a) => a != null);
  return [...fixed, ...extras];
}

// The issue's articles as the page lists them: at least Article 1 to 4.
export function articleSlots(issue: NewsletterIssue): (NewsletterArticle | null)[] {
  return tidy(issue.articles ?? []);
}

// Academy 1 and 2, filled or not.
export function academySlots(issue: NewsletterIssue): (NewsletterArticle | null)[] {
  return ACADEMY_SLOTS.map((_, i) => issue.academy?.[i] ?? null);
}

// Partner 1 and 2, filled or not.
export function partnerSlots(issue: NewsletterIssue): (NewsletterArticle | null)[] {
  return PARTNER_SLOTS.map((_, i) => issue.partner?.[i] ?? null);
}

export function articleAt(
  issue: NewsletterIssue,
  slot: NewsletterSlot,
): NewsletterArticle | null {
  if (slot === "highlight") return issue.highlight ?? null;
  if (isAcademy(slot)) return academySlots(issue)[ACADEMY_SLOTS.indexOf(slot)];
  if (isPartner(slot)) return partnerSlots(issue)[PARTNER_SLOTS.indexOf(slot)];
  return articleSlots(issue)[slot] ?? null;
}

function write(
  issue: NewsletterIssue,
  slot: NewsletterSlot,
  article: NewsletterArticle | null,
): NewsletterIssue {
  if (slot === "highlight") return { ...issue, highlight: article };
  if (isAcademy(slot)) {
    const academy = academySlots(issue);
    academy[ACADEMY_SLOTS.indexOf(slot)] = article;
    return { ...issue, academy };
  }
  if (isPartner(slot)) {
    const partner = partnerSlots(issue);
    partner[PARTNER_SLOTS.indexOf(slot)] = article;
    return { ...issue, partner };
  }
  const articles = articleSlots(issue);
  while (articles.length <= slot) articles.push(null);
  articles[slot] = article;
  return { ...issue, articles };
}

// Put an article in `target`. `origin` is where it was (or the slot the
// person clicked to add it); when the target already holds an article, the
// two trade places, so nothing is ever overwritten.
export function placeArticle(
  issue: NewsletterIssue,
  origin: NewsletterSlot,
  target: NewsletterSlot,
  article: NewsletterArticle,
): NewsletterIssue {
  const displaced = origin === target ? null : articleAt(issue, target);
  let next = write(issue, target, article);
  if (origin !== target) next = write(next, origin, displaced);
  return { ...next, articles: tidy(next.articles) };
}

export function removeArticle(
  issue: NewsletterIssue,
  slot: NewsletterSlot,
): NewsletterIssue {
  const next = write(issue, slot, null);
  return { ...next, articles: tidy(next.articles) };
}

// Every article on the issue: the highlight and, where the version has
// them, the Academy articles included.
export function plannedArticles(issue: NewsletterIssue): NewsletterArticle[] {
  return [
    ...(hasPartnerSlots(issue.audience) ? partnerSlots(issue) : []),
    ...articleSlots(issue),
    issue.highlight ?? null,
    ...(hasAcademy(issue.audience) ? academySlots(issue) : []),
  ].filter((a) => a != null);
}

// The content tags in use across every issue, for the tag field to offer.
export function tagsInUse(issues: NewsletterIssue[]): string[] {
  const seen = new Map<string, string>();
  for (const issue of issues) {
    for (const article of plannedArticles(issue)) {
      const tag = article.tag?.trim();
      if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function newArticleId(): string {
  return `nla-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// ── Links in copy ───────────────────────────────────────────────────────
// Copy (an article's, or the overview's) can carry links, written the
// Markdown way: [the words](https://where.they/go). The form's Add link
// button writes them; the card shows them as links, and the Excel export
// spells the address out after the words.

export type CopyPart = { text: string; url?: string };

const COPY_LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;

// Only addresses that are safe to put in an href become links.
function linkable(url: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(url);
}

export function copyParts(copy: string): CopyPart[] {
  const parts: CopyPart[] = [];
  let at = 0;
  for (const match of copy.matchAll(COPY_LINK)) {
    const [whole, text, url] = match;
    if (!linkable(url)) continue;
    if (match.index > at) parts.push({ text: copy.slice(at, match.index) });
    parts.push({ text, url });
    at = match.index + whole.length;
  }
  if (at < copy.length) parts.push({ text: copy.slice(at) });
  return parts;
}

// The copy for somewhere links can't live inside the text, such as a
// spreadsheet cell: "the words (https://where.they/go)".
export function copyAsText(copy: string): string {
  return copyParts(copy)
    .map((p) => (!p.url ? p.text : p.text === p.url ? p.url : `${p.text} (${p.url})`))
    .join("");
}

// The Markdown for a link, with anything that would break it taken out of
// the words.
export function copyLink(text: string, url: string): string {
  const words = text.replace(/[[\]\n]/g, " ").trim() || url;
  return `[${words}](${url})`;
}
