import { useMemo, useState } from "react";
import type { BigRock, Campaign, Designer, EventStatus, MarketingEvent, Project, TradeEventKit, Workspace } from "../../types";
import { eventPhase, eventStatusMeta, fiscalYear, followUpMissing, formatEventDates, formatUsd } from "../../events";
import { keepTradeKit, setTradeRoot, tradeRoot, withTradeKit } from "../../tradeEvent";
import { TRADE_DEF } from "../../tradeEventKit";
import { STATUS, kitState } from "../../webinarKit";
import { formatShort, todayIso } from "../../dates";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { ActivityPortalLink } from "../ActivityPortalLink";
import { LinkifiedText } from "../LinkifiedText";
import { EventModal } from "../EventModal";
import { ItineraryModal } from "../ItineraryModal";
import { ItemPage, KeyValues, SideCard, StatusChip, type StripCell, type WpStatus } from "../pages/ItemPage";
import { eventCountdown } from "../pages/countdown";
import { EventItineraryTab, EventProjectsTab, EventResultsTab } from "../pages/eventTabs";
import { EventWebsiteTab } from "../pages/EventWebsiteTab";
import { useKitCore, type KitHost } from "../webinar/kitApi";
import { KitSection } from "../webinar/KitSection";
import { KitActivityTab, KitFilesTab, KitOverview } from "../webinar/KitOverview";
import { pad } from "../webinar/kitUi";

// The page of every event that is not a WiseTech Global Major Event: the
// Trade Events Workflow's nine sections across the strip, each opening to
// its tasks, with the Overview, Files and Activity a webinar has. The
// event's own details (presence, people, linked campaign and projects,
// spend and results) stay on the Details tab, in the editor every event
// uses, the Website tab holds its listing on the public website, and the
// Itinerary and Results tabs are as they were.

type Props = {
  event: MarketingEvent;
  kit: TradeEventKit;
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

const STATUS_CHIP: Record<EventStatus, WpStatus> = {
  prospect: "draft",
  planning: "planning",
  confirmed: "scheduled",
  live: "live",
  done: "complete",
  cancelled: "blocked",
};

const OWN_TABS = ["details", "website", "itinerary", "results", "projects", "files", "activity"];

export function TradeEventPage({
  event,
  kit,
  events,
  campaigns,
  designers,
  projects,
  workspaces,
  bigRocks,
  currentDesignerId,
  tab,
  onTab,
  onBack,
  onSave,
  onDelete,
  onOpenProject,
  onOpenCampaign,
}: Props) {
  const host = useMemo<KitHost>(
    () => ({
      id: event.id,
      commit: (k) => onSave(withTradeKit(event, k)),
      root: tradeRoot(event, kit),
      setRoot: (k, key, value) => onSave(setTradeRoot(event, k, key, value)),
      rename: (k, name) => onSave(withTradeKit({ ...event, name }, k)),
    }),
    [event, kit, onSave],
  );
  const api = useKitCore(TRADE_DEF, kit, host, designers, currentDesignerId);
  const [itineraryOpen, setItineraryOpen] = useState(false);

  const today = todayIso();
  const st = kitState(kit, today, TRADE_DEF);
  const phase = eventPhase(event, today);
  const missing = followUpMissing(event, today);
  const lead = kit.lead ? designers.find((d) => d.id === kit.lead) : undefined;
  const linkedCampaign = event.campaignId ? campaigns.find((c) => c.id === event.campaignId) : undefined;
  const linkedProjects = event.projectIds.map((id) => projects.find((p) => p.id === id)).filter((p): p is Project => !!p);
  // The old Checklist tab's steps are tasks in the sections now.
  const sectionTab = TRADE_DEF.secByKey[tab] ? tab : null;
  const here = sectionTab ?? (OWN_TABS.includes(tab) ? tab : "overview");
  const name = event.name || "Untitled event";

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "details", label: "Details" },
    { id: "website", label: "Website" },
    { id: "itinerary", label: "Itinerary" },
    { id: "results", label: "Results" },
    { id: "projects", label: "Projects", count: linkedProjects.length },
    { id: "files", label: "Files & links", count: kit.files.length },
    { id: "activity", label: "Activity" },
  ];

  const strip: StripCell[] = st.infos.map((i) => ({
    key: i.s.k,
    n: pad(i.s.n),
    label: i.s.short,
    detail: i.due ? (i.late ? `Late · ${formatShort(i.due)}` : formatShort(i.due)) : i.s.timing,
    state: i.st === "done" ? "done" : i.late ? "late" : i.st === "na" ? "na" : i.st === "doing" || i.st === "review" ? "current" : "open",
    active: sectionTab === i.s.k,
    title: `${i.s.title} · ${STATUS[i.st]}${i.due ? ` · due ${formatShort(i.due)}` : ` · ${i.s.timing}`}${i.late ? " · overdue" : ""}`,
    onClick: () => onTab(i.s.k),
  }));

  const facts = [
    { label: "Dates", value: <b className="mono">{formatEventDates(event)}</b> },
    { label: "Where", value: event.location?.trim() || "Not set" },
    {
      label: "Lead",
      value: lead ? (
        <span className="item-people">
          <Avatar designer={lead} size={20} /> <span>{lead.name}</span>
        </span>
      ) : (
        event.marketingLead?.trim() || "Not set"
      ),
    },
    { label: "Workflow", value: <b className="mono">{st.done}/{st.total} sections</b> },
    {
      label: "Spend",
      value: event.investmentUsd !== undefined ? <b className="mono">US${formatUsd(event.investmentUsd)}</b> : "—",
    },
  ];

  // An event that is off or over isn't "at risk": its status says it all.
  const showHealth = phase !== "cancelled" && phase !== "done" && st.health;

  const presence = [
    event.sponsor ? `Sponsor${event.sponsorNote ? ` · ${event.sponsorNote}` : ""}` : null,
    event.booth ? `Booth${event.boothNote ? ` · ${event.boothNote}` : ""}` : null,
    event.attendAndSell ? "Attend and sell" : null,
    event.speakingOpportunity?.trim() ? `Speaking · ${event.speakingOpportunity.trim()}` : null,
  ].filter((s): s is string => !!s);

  return (
    <>
      <ItemPage
        kind="event"
        crumbs={[
          { label: "Events", onClick: onBack },
          { label: name, onClick: here === "overview" ? undefined : () => onTab("overview") },
          ...(here === "overview"
            ? []
            : [{ label: sectionTab ? `${pad(TRADE_DEF.secByKey[sectionTab].n)} · ${TRADE_DEF.secByKey[sectionTab].title}` : (tabs.find((t) => t.id === here)?.label ?? here) }]),
        ]}
        eyebrow={[event.division, event.region, event.startDate ? fiscalYear(event.startDate) : String(event.year)].filter(Boolean).join(" · ")}
        title={name}
        subtitle={event.location?.trim() || undefined}
        countdown={eventCountdown(event, phase)}
        chips={
          <>
            <StatusChip status={STATUS_CHIP[phase]}>{eventStatusMeta(phase).label}</StatusChip>
            {missing.length > 0 && <StatusChip status="blocked">Needs follow-up</StatusChip>}
            {showHealth && (
              <StatusChip status={showHealth.k === "bad" ? "blocked" : showHealth.k === "warn" ? "scheduled" : "live"}>{showHealth.label}</StatusChip>
            )}
            {event.campaignCode && <span className="item-chip mono">{event.campaignCode}</span>}
          </>
        }
        facts={facts}
        actions={
          <>
            <ActivityPortalLink kind="event" id={event.id} />
            {kit.folder && (
              <a className="btn btn-ghost btn-sm" href={kit.folder} target="_blank" rel="noopener noreferrer">
                <Icon name="folder" size={14} /> Event folder
              </a>
            )}
            {event.itinerarySharePointUrl && (
              <a className="btn btn-ghost btn-sm" href={event.itinerarySharePointUrl} target="_blank" rel="noopener noreferrer">
                <Icon name="external-link" size={14} /> Itinerary on SharePoint
              </a>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setItineraryOpen(true)}>
              <Icon name="map-path" size={14} /> {event.itinerary ? "Edit itinerary" : "Generate itinerary"}
            </button>
          </>
        }
        tabs={tabs}
        tab={here}
        onTab={onTab}
        strip={strip}
        stripLabel="Workflow sections"
      >
        {sectionTab ? (
          <KitSection sectionKey={sectionTab} api={api} />
        ) : here === "details" ? (
          <EventModal
            inline
            key={event.id}
            mode="edit"
            initial={event}
            events={events}
            campaigns={campaigns}
            designers={designers}
            projects={projects}
            workspaces={workspaces}
            bigRocks={bigRocks}
            onOpenProject={onOpenProject}
            onOpenCampaign={onOpenCampaign}
            onCancel={onBack}
            // The editor builds the event from its own fields, so the kit is
            // put back on, with the dates it may just have changed.
            onSave={(e) => onSave(keepTradeKit(e, event))}
            onDelete={onDelete}
          />
        ) : here === "website" ? (
          <EventWebsiteTab key={event.id} event={event} onSave={onSave} />
        ) : here === "itinerary" ? (
          <EventItineraryTab event={event} onEdit={() => setItineraryOpen(true)} />
        ) : here === "results" ? (
          <EventResultsTab event={event} onTab={onTab} />
        ) : here === "projects" ? (
          <EventProjectsTab linked={linkedProjects} designers={designers} workspaces={workspaces} onOpenProject={onOpenProject} onTab={onTab} />
        ) : here === "files" ? (
          <KitFilesTab api={api} />
        ) : here === "activity" ? (
          <KitActivityTab api={api} />
        ) : (
          <KitOverview
            api={api}
            onSection={onTab}
            onTab={onTab}
            more={
              <>
                <SideCard
                  title="About"
                  aside={
                    <button type="button" className="link-btn" onClick={() => onTab("details")}>
                      Edit
                    </button>
                  }
                >
                  <KeyValues
                    rows={[
                      { label: "Audience", value: event.audience?.trim() || <span className="item-hint">Not described</span> },
                      {
                        label: "Our presence",
                        value: presence.length ? (
                          <ul className="item-plain">
                            {presence.map((p) => (
                              <li key={p}>{p}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="item-hint">Not set</span>
                        ),
                      },
                      { label: "Marketing lead", value: event.marketingLead?.trim() || "—" },
                      { label: "Sales lead", value: event.salesLead?.trim() || "—" },
                      {
                        label: "Sales attendees",
                        value: event.salesAttendees?.trim()
                          ? `${event.salesAttendees}${event.salesAttendeeCount ? ` (${event.salesAttendeeCount})` : ""}`
                          : event.salesAttendeeCount
                            ? String(event.salesAttendeeCount)
                            : "—",
                      },
                      { label: "Academy", value: event.academyAttendee?.trim() || "—" },
                      { label: "Partners", value: event.partnerAttendees?.trim() || "—" },
                    ]}
                  />
                  {event.notes?.trim() && (
                    <div className="item-prose">
                      <LinkifiedText text={event.notes} designers={designers} />
                    </div>
                  )}
                </SideCard>
                <SideCard title="Linked">
                  <ul className="item-flist">
                    {linkedCampaign && (
                      <li>
                        <Icon name="target" size={16} />
                        <button type="button" className="link-btn" onClick={() => onOpenCampaign(linkedCampaign.id)}>
                          {linkedCampaign.name}
                        </button>
                      </li>
                    )}
                    {event.campaignId && !linkedCampaign && (
                      <li className="item-hint">
                        <Icon name="target" size={16} /> Deleted campaign
                      </li>
                    )}
                    {linkedProjects.map((p) => (
                      <li key={p.id}>
                        <Icon name="folder" size={16} />
                        <button type="button" className="link-btn" onClick={() => onOpenProject(p.id)}>
                          {p.title}
                        </button>
                      </li>
                    ))}
                    {event.presentation && (
                      <li>
                        <Icon name="file" size={16} /> {event.presentation}
                      </li>
                    )}
                    {event.feedbackDoc && (
                      <li>
                        <Icon name="file" size={16} /> {event.feedbackDoc}
                      </li>
                    )}
                    {!event.campaignId && linkedProjects.length === 0 && !event.presentation && !event.feedbackDoc && (
                      <li className="item-hint">Nothing linked yet.</li>
                    )}
                  </ul>
                </SideCard>
              </>
            }
            manage={<Manage onDelete={onDelete} />}
          />
        )}
      </ItemPage>
      {itineraryOpen && (
        <ItineraryModal
          key={event.id}
          event={event}
          onClose={() => setItineraryOpen(false)}
          // The live subscription brings the saved itinerary back.
          onSaved={() => {}}
        />
      )}
    </>
  );
}

function Manage({ onDelete }: { onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="item-manage">
      {confirming ? (
        <>
          <span className="item-hint">Delete the event and its whole workflow?</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirming(false)}>
            Keep
          </button>
          <button type="button" className="btn btn-danger btn-sm" onClick={onDelete}>
            Yes, delete
          </button>
        </>
      ) : (
        <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setConfirming(true)}>
          Delete event
        </button>
      )}
    </div>
  );
}
