// The month's newsletters as an Excel workbook, for whoever builds the
// emails: one sheet per version (Customer, Prospect, Partner), each a row
// per section in reading order under Position, Tag, Title, Copy and Link
// to webpage. A version that's following Customer exports what it shows.
// A link inside the copy is written as its words, then the address in
// brackets, since a cell can't hold a link on part of its text.

import type { NewsletterArticle, NewsletterIssue } from "./types";
import { monthTitle } from "./events";
import {
  ACADEMY_SLOTS,
  AUDIENCES,
  HIGHLIGHT_AFTER,
  PARTNER_SLOTS,
  articleAt,
  articleSlots,
  copyAsText,
  hasAcademy,
  hasPartnerSlots,
  resolveIssue,
  slotLabel,
  type NewsletterSlot,
} from "./newsletter";
import { buildXlsx, type XlsxCell, type XlsxSheet } from "./xlsx";

const HEADER = ["Position", "Tag", "Title", "Copy", "Link to webpage"];
const WIDTHS = [14, 18, 42, 62, 52];

// The sheet's short names for the positions: A1, A2, Highlight, A3…
function positionName(slot: NewsletterSlot): string {
  if (slot === "highlight") return "Highlight";
  return typeof slot === "number" ? `A${slot + 1}` : slotLabel(slot);
}

function row(position: string, article: NewsletterArticle | null): XlsxCell[] {
  return [
    { text: position },
    { text: article?.tag ?? "", bold: true },
    { text: article?.title ?? "", bold: true },
    { text: copyAsText(article?.summary ?? "") },
    { text: article?.url ?? "", link: article?.url },
  ];
}

// Every position on the issue, top to bottom, filled or not.
export function issueSlots(issue: NewsletterIssue): NewsletterSlot[] {
  const articles: NewsletterSlot[] = articleSlots(issue).map((_, i) => i);
  articles.splice(HIGHLIGHT_AFTER, 0, "highlight");
  return [
    ...(hasPartnerSlots(issue.audience) ? PARTNER_SLOTS : []),
    ...articles,
    ...(hasAcademy(issue.audience) ? ACADEMY_SLOTS : []),
  ];
}

function issueSheet(name: string, issue: NewsletterIssue): XlsxSheet {
  return {
    name,
    widths: WIDTHS,
    header: HEADER,
    rows: [
      [
        { text: "Overview" },
        { text: "" },
        { text: issue.overviewTitle ?? "", bold: true },
        { text: copyAsText(issue.overview ?? "") },
        { text: "" },
      ],
      ...issueSlots(issue).map((slot) => row(positionName(slot), articleAt(issue, slot))),
    ],
  };
}

export function newsletterWorkbook(issues: NewsletterIssue[], month: string): Blob {
  return buildXlsx(
    AUDIENCES.map((a) => issueSheet(a.label, resolveIssue(issues, month, a.value).issue)),
  );
}

// "Newsletters December 2026.xlsx"
export function newsletterFileName(month: string): string {
  return `Newsletters ${monthTitle(month)}.xlsx`;
}

export function downloadNewsletters(issues: NewsletterIssue[], month: string): void {
  const url = URL.createObjectURL(newsletterWorkbook(issues, month));
  const a = document.createElement("a");
  a.href = url;
  a.download = newsletterFileName(month);
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before freeing it.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
