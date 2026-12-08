import { Suspense, lazy, useMemo } from "react";
import type { BigRock, Campaign, Designer, MarketingEvent, Project, Workspace } from "../../types";
import { majorKitOf } from "../../majorEvent";
import { tradeKitOf } from "../../tradeEvent";

type Props = {
  event: MarketingEvent;
  events: MarketingEvent[];
  campaigns: Campaign[];
  designers: Designer[];
  projects: Project[];
  workspaces: Workspace[];
  bigRocks: BigRock[];
  currentDesignerId: string;
  tab: string;
  onTab: (tab: string) => void;
  onBack: () => void;
  onSave: (event: MarketingEvent) => void;
  onDelete: () => void;
  onOpenProject: (projectId: string) => void;
  onOpenCampaign: (campaignId: string) => void;
};

// Each page and the workflow's tasks behind it, fetched the first time one
// is opened, not with the app.
const MajorEventPage = lazy(() => import("../major/MajorEventPage").then((m) => ({ default: m.MajorEventPage })));
const TradeEventPage = lazy(() => import("../trade/TradeEventPage").then((m) => ({ default: m.TradeEventPage })));

// An event is worked through a workflow's sections: a WiseTech Global
// Major Event through the Major Event Workflow (MajorEventPage), every
// other event through the Trade Events Workflow (TradeEventPage).
export function EventPage(props: Props) {
  const { event } = props;
  const major = useMemo(() => majorKitOf(event), [event]);
  const trade = useMemo(() => tradeKitOf(event), [event]);
  return (
    <Suspense fallback={null}>
      {major ? <MajorEventPage {...props} kit={major} /> : trade ? <TradeEventPage {...props} kit={trade} /> : null}
    </Suspense>
  );
}
