import type { Campaign, CampaignMilestone, CampaignSuspension, SocialPost, WebinarKit } from "./types";
import { isOutstanding } from "./socialPosts";
import { addActivity, withKit } from "./webinarKit";

// Suspending and resuming a campaign or a webinar. Pure functions: App
// saves the campaign and deletes or recreates the posts they name.
//
// Suspending takes the work that hasn't happened yet off every calendar
// without losing it. The open milestones move from `milestones` to
// `suspended.milestones`, and the posts they drafted move from /socialPosts
// to `suspended.posts`. Everything that draws milestones or posts reads
// those two places, so nothing else needs to know about suspension. Done
// milestones and published posts stay where they are.
//
// A webinar's sections take their dates from its go-live, so suspending
// blanks the go-live and recording dates (kept in the suspension for
// reference), drops hand-set due dates on sections that aren't done, and
// parks the kit On hold.

// The kit keeps a milestone with this label on the go-live date
// (syncWebinarMilestone), so it follows the new go-live on resume.
const WEBINAR_MILESTONE = "Webinar";

export function suspendCampaign(
  c: Campaign,
  posts: SocialPost[],
  by?: string,
): { campaign: Campaign; removePostIds: string[] } {
  if (c.suspended) return { campaign: c, removePostIds: [] };
  const held = c.milestones.filter((m) => !m.done);
  const byId = new Map(posts.map((p) => [p.id, p]));
  const heldPosts = held
    .map((m) => (m.socialPostId ? byId.get(m.socialPostId) : undefined))
    .filter((p): p is SocialPost => !!p && isOutstanding(p));
  const suspended: CampaignSuspension = {
    at: new Date().toISOString(),
    milestones: held,
    posts: heldPosts,
  };
  const next: Campaign = { ...c, milestones: c.milestones.filter((m) => m.done), suspended };
  const kit = c.webinar;
  if (kit) {
    suspended.stage = kit.stage;
    suspended.goLive = kit.goLive;
    suspended.recordDate = kit.recordDate;
    const sec = Object.fromEntries(
      Object.entries(kit.sec).map(([k, s]) => {
        if (s.status === "done" || !s.due) return [k, s];
        const rest = { ...s };
        delete rest.due;
        return [k, rest];
      }),
    );
    const parked: WebinarKit = { ...kit, stage: "hold", goLive: "", recordDate: "", sec };
    next.webinar = addActivity(parked, "", "suspended the webinar", "", by);
  }
  return { campaign: next, removePostIds: heldPosts.map((p) => p.id) };
}

// The held milestones the person resuming has to date, oldest first. A
// webinar's own "Webinar" milestone isn't one: it follows the go-live.
export function milestonesToDate(c: Campaign): CampaignMilestone[] {
  return (c.suspended?.milestones ?? [])
    .filter((m) => !(c.webinar && m.label === WEBINAR_MILESTONE))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// The new dates a campaign resumes on: one per held milestone id, and for
// a webinar its go-live (and recording date, when it is pre-recorded).
export type ResumeDates = {
  milestones: Record<string, string>;
  goLive?: string;
  recordDate?: string;
};

// Put the held milestones back on their new dates, and hand back the held
// posts moved to their milestone's new date for App to write.
export function resumeCampaign(
  c: Campaign,
  dates: ResumeDates,
  by?: string,
): { campaign: Campaign; restorePosts: SocialPost[] } {
  const s = c.suspended;
  if (!s) return { campaign: c, restorePosts: [] };
  const kit = c.webinar;
  // Someone may have set a go-live on the suspended kit, which makes a
  // fresh Webinar milestone. Don't bring a second one back.
  const hasWebinarMilestone = c.milestones.some((m) => m.label === WEBINAR_MILESTONE);
  const back = s.milestones
    .filter((m) => !(kit && m.label === WEBINAR_MILESTONE && hasWebinarMilestone))
    .map((m) => {
      const date = kit && m.label === WEBINAR_MILESTONE ? dates.goLive : dates.milestones[m.id];
      return { ...m, date: date || m.date };
    });
  const dateOfPost = new Map(back.filter((m) => m.socialPostId).map((m) => [m.socialPostId!, m.date]));
  const restorePosts = s.posts
    .filter((p) => dateOfPost.has(p.id))
    .map((p) => {
      const date = dateOfPost.get(p.id)!;
      return { ...p, date, month: date.slice(0, 7) };
    });
  const next: Campaign = {
    ...c,
    milestones: [...c.milestones, ...back].sort((a, b) => a.date.localeCompare(b.date)),
  };
  delete next.suspended;
  if (!kit) return { campaign: next, restorePosts };
  const resumed = addActivity<WebinarKit>(
    {
      ...kit,
      // Back to the stage it was suspended from, unless someone has moved
      // it on since.
      stage: kit.stage === "hold" ? (s.stage ?? "planning") : kit.stage,
      goLive: dates.goLive || kit.goLive,
      recordDate: dates.recordDate || kit.recordDate,
    },
    "",
    "resumed the webinar",
    "",
    by,
  );
  return { campaign: withKit(next, resumed), restorePosts };
}
