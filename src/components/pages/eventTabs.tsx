import type { Designer, MarketingEvent, Project, Workspace } from "../../types";
import { EVENT_CHECKLIST, formatUsd } from "../../events";
import { formatShort } from "../../dates";
import { Icon } from "../Icon";
import { ProjectCard } from "../ProjectCard";
import { EmptyNote, ItemGrid, KeyValues, ReadyWhen, SideCard } from "./ItemPage";

// The tabs of an event's page that are about the event itself, not its
// workflow: the attendee itinerary, the results and the linked projects.

export function EventItineraryTab({ event, onEdit }: { event: MarketingEvent; onEdit: () => void }) {
  return (
    <ItemGrid
      main={
        <SideCard
          title="Attendee itinerary"
          aside={
            <button type="button" className="btn btn-primary btn-sm" onClick={onEdit}>
              {event.itinerary ? "Edit itinerary" : "Generate itinerary"}
            </button>
          }
        >
          {event.itinerary ? (
            <>
              <KeyValues
                rows={[
                  { label: "Header", value: event.itinerary.headerLine || <span className="item-hint">Not set</span> },
                  { label: "Cities", value: event.itinerary.cities.map((c) => c.name).join(", ") || "—" },
                  { label: "Attending", value: `${event.itinerary.attendees.length} ${event.itinerary.attendees.length === 1 ? "person" : "people"}` },
                  { label: "Days", value: `${event.itinerary.days.length} planned` },
                  { label: "Updated", value: event.itinerary.updatedAt ? new Date(event.itinerary.updatedAt).toLocaleString() : "—" },
                ]}
              />
              <ul className="item-days">
                {event.itinerary.days.map((d) => (
                  <li key={d.date}>
                    <span className="mono">{formatShort(d.date)}</span>
                    <span>
                      <b>{d.title || "Day"}</b>
                      {d.city ? ` · ${d.city}` : ""} · {d.items.length} item{d.items.length === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyNote>
              No itinerary yet. Generate one from the event: a day per date, the stand open on each, the speaking slot and the leads, then put it on SharePoint for attendees.
            </EmptyNote>
          )}
        </SideCard>
      }
      sideTop={
        <SideCard title="SharePoint">
          {event.itinerarySharePointUrl ? (
            <a className="btn btn-secondary btn-sm" href={event.itinerarySharePointUrl} target="_blank" rel="noopener noreferrer">
              <Icon name="external-link" size={14} /> Open the itinerary page
            </a>
          ) : (
            <p className="item-hint">Not on SharePoint yet. Use Check &amp; send inside the itinerary to put it there.</p>
          )}
        </SideCard>
      }
    />
  );
}

export function EventResultsTab({ event, onTab }: { event: MarketingEvent; onTab: (tab: string) => void }) {
  return (
    <ItemGrid
      main={
        <>
          <SideCard
            title="Results"
            aside={
              <button type="button" className="link-btn" onClick={() => onTab("details")}>
                Log results
              </button>
            }
          >
            <div className="item-stats">
              <Stat label="Conversations" value={event.comms} />
              <Stat label="Opportunities" value={event.opps} />
              <Stat label="Cost per opp" value={event.opps && event.investmentUsd ? Math.round(event.investmentUsd / event.opps) : undefined} prefix="US$" />
            </div>
            {event.oppsBreakdown && <p className="item-prose">{event.oppsBreakdown}</p>}
            {!event.comms && !event.opps && <EmptyNote>No results logged yet. Add conversations and opportunities on the Details tab once the event is over.</EmptyNote>}
          </SideCard>
          <SideCard title="Budget">
            <KeyValues
              rows={[
                {
                  label: "Investment",
                  value:
                    event.investment !== undefined ? `${event.currency ?? "USD"} ${formatUsd(event.investment)}` : <span className="item-hint">Not set</span>,
                },
                { label: "In US dollars", value: event.investmentUsd !== undefined ? `US$${formatUsd(event.investmentUsd)}` : "—" },
                { label: "Cost details", value: event.costDetails?.trim() || <span className="item-hint">—</span> },
              ]}
            />
          </SideCard>
        </>
      }
      sideTop={
        <SideCard title="After the event">
          <ReadyWhen reqs={EVENT_CHECKLIST.filter((i) => i.followUp).map((i) => [i.label, !!event.checklist?.[i.key]])} />
          <p className="item-hint">
            Ticked on the Post-event section. Once the event is over, a missing feedback form, report or logged results puts it on the needs-follow-up list.
          </p>
          <button type="button" className="link-btn" onClick={() => onTab("post")}>
            Open Post-event
          </button>
        </SideCard>
      }
    />
  );
}

export function EventProjectsTab({
  linked,
  designers,
  workspaces,
  onOpenProject,
  onTab,
}: {
  linked: Project[];
  designers: Designer[];
  workspaces: Workspace[];
  onOpenProject: (projectId: string) => void;
  onTab: (tab: string) => void;
}) {
  return (
    <ItemGrid
      main={
        <SideCard
          title="Projects for this event"
          aside={
            <button type="button" className="link-btn" onClick={() => onTab("details")}>
              Link projects
            </button>
          }
        >
          {linked.length ? (
            <div className="workspace-grid item-project-grid">
              {linked.map((p) => (
                <ProjectCard
                  key={p.id}
                  project={p}
                  designers={designers}
                  onClick={() => onOpenProject(p.id)}
                  teamBadge={workspaces.find((w) => w.id === p.workspaceId)?.name}
                  compact
                />
              ))}
            </div>
          ) : (
            <EmptyNote>No projects linked yet. Link the board projects producing work for the event (the booth graphics, the presentation, the social posts) on the Details tab.</EmptyNote>
          )}
        </SideCard>
      }
    />
  );
}

function Stat({ label, value, prefix = "" }: { label: string; value: number | undefined; prefix?: string }) {
  return (
    <div className="item-stat">
      <span className="item-stat-value mono">{value === undefined || value === null ? "—" : `${prefix}${value.toLocaleString()}`}</span>
      <span className="item-stat-label">{label}</span>
    </div>
  );
}
