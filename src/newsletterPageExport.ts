import template from "./newsletterPage.template.html?raw";
import appIconSvg from "../public/logos/waypoint-app-icon.svg?raw";
import { firebaseConfig } from "./firebase";

// The Newsletter planner as a standalone page for SharePoint, so teams
// outside Waypoint can plan the newsletters too. Like the other SharePoint
// pages it's downloaded as .aspx and uploaded once; unlike them it's an
// editor. It reads and writes the planner's own issues
// (/newsletterPages/{shareToken}/issues) through Firestore's REST API, so
// a change made on the page shows in Waypoint and the other way round.
//
// The page isn't signed in. Holding it is what lets someone edit: the
// share token is in the address it talks to, and the rules let that
// address be read and written (never deleted) while the token is the
// planner's current one.
//
// src/newsletterPage.template.html carries its own copy of the layout and
// following rules in src/newsletter.ts, in plain JavaScript. Change both
// together.
//
// The page stands alone, so nothing in the template names Waypoint.

function issuesUrl(shareToken: string): string {
  const { projectId } = firebaseConfig;
  return (
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)` +
    `/documents/newsletterPages/${shareToken}/issues`
  );
}

export function newsletterPageHtml(shareToken: string): string {
  const fill: Record<string, string> = {
    __NEWSLETTER_TITLE__: "Newsletter planner",
    __NEWSLETTER_ISSUES_URL__: issuesUrl(shareToken),
    // The app icon, inline, so the tab shows the mark wherever the file
    // is hosted.
    __NEWSLETTER_FAVICON__: "data:image/svg+xml," + encodeURIComponent(appIconSvg.trim()),
  };
  return template.replace(/__NEWSLETTER_[A-Z_]+__/g, (key) => fill[key] ?? key);
}

export const NEWSLETTER_PAGE_FILE_NAME = "newsletter-planner.aspx";

export function downloadNewsletterPage(shareToken: string): void {
  const blob = new Blob([newsletterPageHtml(shareToken)], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = NEWSLETTER_PAGE_FILE_NAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
