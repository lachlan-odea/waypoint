import { useState } from "react";
import type { Designer, Hub, Workspace } from "../types";
import { workspaceIcon } from "../workspaceIcon";
import { HubClocks } from "./HubClocks";
import { Icon, type IconName } from "./Icon";
import { WaypointLogo } from "./brand/WaypointLogo";
import { readDraggedProjectId } from "../dnd";
import { NewMenu, type NewKind } from "./NewMenu";

export type SidebarView =
  | "myDesk"
  | "executiveDashboard"
  | "commsDashboard"
  | "executiveCalendar"
  | "bigRocks"
  | "board"
  | "campaigns"
  | "events"
  | "basecamp"
  | "socialCalendar"
  | "analytics"
  | "archived"
  | "tools"
  // Opened from the header's account menu, not a sidebar row.
  | "settings";

type Props = {
  currentDesigner: Designer;
  collapsed: boolean;
  view: SidebarView;
  workspaces: Workspace[];
  // Configured office locations, rendered as a live clock strip.
  hubs: Hub[];
  currentWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  // Fired when a project card is dropped on a workspace nav item. Receives
  // the project id and the destination workspace id.
  onDropProjectOnWorkspace: (projectId: string, workspaceId: string) => void;
  onToggleCollapsed: () => void;
  onSelectView: (view: SidebarView) => void;
  // The + New menu: a project, a campaign, an event or a social post.
  onNew: (kind: NewKind) => void;
  // Campaigns → Webinars: the Campaigns page opened straight on its
  // Webinars tab.
  onOpenWebinars: () => void;
};

// The shell nav (design system §7 "Tiles & app navigation"): plain line
// icons, no coloured tiles. Each team board is a folder. A view with
// `children` carries a caret and shows them in a flyout beside the row on
// hover, focus or →, like the + New menu's Webinar; it stays highlighted
// while a child is open. A child with `webinars` isn't a view of its own:
// it opens its parent's page on the Webinars tab.
type NavItem = { view: SidebarView; label: string; icon: IconName; hint?: string; webinars?: true; children?: NavItem[] };
const VIEW_NAV: NavItem[] = [
  {
    view: "executiveDashboard",
    label: "Executive Dashboard",
    icon: "presentation-board-chart-graph",
    children: [
      { view: "bigRocks", label: "Big Rocks", icon: "flag", hint: "The team's priorities, and what serves each" },
      { view: "executiveCalendar", label: "Calendar", icon: "calendar", hint: "Campaign dates, events and who's on leave, month by month" },
    ],
  },
  {
    view: "campaigns",
    label: "Campaigns",
    icon: "target",
    children: [{ view: "campaigns", label: "Webinars", icon: "video-camera", hint: "The webinar pipeline, worked through the 2026 kit", webinars: true }],
  },
  { view: "events", label: "Events", icon: "calendar" },
  { view: "basecamp", label: "Basecamp", icon: "group-user-people" },
  { view: "socialCalendar", label: "Social calendar", icon: "file" },
  { view: "archived", label: "Archived", icon: "archive-documents-box-big" },
  { view: "tools", label: "Tools", icon: "browser" },
];

// Views that belong to one team, shown in a flyout beside that team's
// board the same way: keyed by workspace id (SEED_WORKSPACES in
// src/constants.ts).
const TEAM_NAV: Record<string, NavItem[]> = {
  comms: [{ view: "commsDashboard", label: "Comms Dashboard", icon: "message-chat", hint: "Social, LinkedIn, the websites and social listening" }],
};

function NavIcon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <span className="nav-icon" aria-hidden>
      <Icon name={name} size={size} />
    </span>
  );
}

export function Sidebar({
  currentDesigner,
  collapsed,
  view,
  workspaces,
  hubs,
  currentWorkspaceId,
  onSelectWorkspace,
  onDropProjectOnWorkspace,
  onToggleCollapsed,
  onSelectView,
  onNew,
  onOpenWebinars,
}: Props) {
  // Which workspace item the dragged project is currently hovering over.
  // Local state so the highlight stays in sync without round-tripping through
  // the parent.
  const [dropOverWorkspaceId, setDropOverWorkspaceId] = useState<string | null>(
    null,
  );
  // The view whose flyout the keyboard has opened. Hover opens one through
  // CSS (:hover on the row keeps it open across the gap); this is for → and
  // focus, where there's nothing to hover.
  // Keyed by the row: a view's name, or "team:<id>" for a team's board.
  const [flyout, setFlyout] = useState<string | null>(null);
  // The row whose flyout was just used: clicking the row or one of its
  // children closes the flyout, even though the pointer is still over it
  // and focus is still inside. It comes back when the pointer returns to
  // the row or focus leaves it.
  const [dismissed, setDismissed] = useState<string | null>(null);

  // What a row with a flyout needs on its <li>, its button and beside it.
  // Shared by the views and by a team that has views of its own.
  const flyoutLi = (key: string, has: boolean) => ({
    className: `nav-li ${has ? "has-children" : ""} ${flyout === key ? "flyout-open" : ""} ${dismissed === key ? "flyout-dismissed" : ""}`,
    onMouseEnter: () => {
      if (dismissed === key) setDismissed(null);
    },
    // Leaving the row and its flyout altogether closes it.
    onBlur: (e: React.FocusEvent<HTMLLIElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setFlyout(null);
        setDismissed(null);
      }
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLLIElement>) => {
      if (e.key === "Escape" && flyout === key) setFlyout(null);
    },
  });
  const openFlyoutOnArrow = (key: string) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowRight") return;
    e.preventDefault();
    setFlyout(key);
    setDismissed(null);
    // The flyout is in the DOM already; it just needs a paint with the
    // class on before it can take focus.
    const row = e.currentTarget.parentElement;
    window.requestAnimationFrame(() => row?.querySelector<HTMLButtonElement>(".nav-flyout button")?.focus());
  };
  const renderFlyout = (key: string, label: string, children: NavItem[]) => (
    <ul className="new-menu-list new-menu-flyout flyout-right nav-flyout" role="menu" aria-label={`${label} views`}>
      {children.map((c) => {
        // Webinars is a tab of its parent's page, so it never shows as the
        // open view itself.
        const current = !c.webinars && view === c.view;
        return (
          <li key={c.label} role="none">
            <button
              type="button"
              role="menuitem"
              className={`new-menu-item ${current ? "active" : ""}`}
              aria-current={current ? "page" : undefined}
              onClick={() => {
                setFlyout(null);
                setDismissed(key);
                if (c.webinars) onOpenWebinars();
                else onSelectView(c.view);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setFlyout(null);
                  e.currentTarget.closest(".nav-li")?.querySelector<HTMLButtonElement>(".designer-btn")?.focus();
                }
              }}
            >
              <span className="new-menu-label">
                <Icon name={c.icon} size={14} className="nav-flyout-icon" />
                {c.label}
              </span>
              {c.hint && <span className="new-menu-hint">{c.hint}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="sidebar-head">
        <span className="brand-mark">
          {collapsed ? (
            <WaypointLogo variant="mark" color="white" height={26} />
          ) : (
            <WaypointLogo variant="horizontal" color="white" height={26} />
          )}
        </span>
        <button className="icon-btn" onClick={onToggleCollapsed} aria-label="Toggle sidebar">
          <Icon name="menu" size={18} />
        </button>
      </div>

      <HubClocks
        hubs={hubs}
        myHubId={currentDesigner.hubId}
        collapsed={collapsed}
      />

      <nav className="sidebar-nav">
        <NewMenu variant="nav" collapsed={collapsed} onPick={onNew} />

        {!collapsed && <div className="nav-section">Navigation</div>}
        <ul className="designer-list">
          <li>
            <button
              className={`designer-btn ${view === "myDesk" ? "active" : ""}`}
              onClick={() => onSelectView("myDesk")}
              title="My Desk"
            >
              <NavIcon name="chart-square" />
              {!collapsed && <span className="designer-name">My Desk</span>}
            </button>
          </li>
        </ul>

        {!collapsed && <div className="nav-section">Teams</div>}
        <ul className="designer-list">
          {workspaces.map((w) => {
            const teamViews = TEAM_NAV[w.id];
            const key = `team:${w.id}`;
            const active = (view === "board" && currentWorkspaceId === w.id) || (teamViews?.some((c) => c.view === view) ?? false);
            const isDropTarget = dropOverWorkspaceId === w.id;
            // Dragging onto the workspace you're already viewing is a no-op,
            // so don't highlight or accept the drop there — keeps the gesture
            // honest.
            const canDrop = w.id !== currentWorkspaceId;
            return (
              <li key={w.id} {...flyoutLi(key, !!teamViews)}>
                <button
                  className={`designer-btn ${active ? "active" : ""} ${
                    isDropTarget && canDrop ? "drop-over" : ""
                  }`}
                  onClick={() => {
                    if (teamViews) {
                      setFlyout(null);
                      setDismissed(key);
                    }
                    onSelectWorkspace(w.id);
                    onSelectView("board");
                  }}
                  aria-haspopup={teamViews ? "menu" : undefined}
                  aria-expanded={teamViews ? flyout === key || undefined : undefined}
                  onKeyDown={teamViews ? openFlyoutOnArrow(key) : undefined}
                  onDragOver={(e) => {
                    if (!canDrop) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDropOverWorkspaceId(w.id);
                  }}
                  onDragLeave={() =>
                    setDropOverWorkspaceId((cur) => (cur === w.id ? null : cur))
                  }
                  onDrop={(e) => {
                    if (!canDrop) return;
                    e.preventDefault();
                    setDropOverWorkspaceId(null);
                    const pid = readDraggedProjectId(e);
                    if (pid) onDropProjectOnWorkspace(pid, w.id);
                  }}
                  title={teamViews ? `${w.name} · ${teamViews.map((c) => c.label).join(", ")} beside it` : w.name}
                >
                  <NavIcon name={workspaceIcon(w)} />
                  {!collapsed && <span className="designer-name">{w.name}</span>}
                  {teamViews && !collapsed && <Icon name="chevron-right" size={14} className="nav-caret" />}
                </button>
                {teamViews && renderFlyout(key, w.name, teamViews)}
              </li>
            );
          })}
        </ul>

        {!collapsed && <div className="nav-section">View</div>}
        <ul className="designer-list">
          {VIEW_NAV.map((item) => {
            const childOpen = item.children?.some((c) => !c.webinars && c.view === view) ?? false;
            return (
              <li key={item.view} {...flyoutLi(item.view, !!item.children)}>
                <button
                  className={`designer-btn ${view === item.view || childOpen ? "active" : ""}`}
                  onClick={() => {
                    if (item.children) {
                      setFlyout(null);
                      setDismissed(item.view);
                    }
                    onSelectView(item.view);
                  }}
                  title={item.children ? `${item.label} · ${item.children.map((c) => c.label).join(", ")} beside it` : item.label}
                  aria-haspopup={item.children ? "menu" : undefined}
                  aria-expanded={item.children ? flyout === item.view || undefined : undefined}
                  onKeyDown={item.children ? openFlyoutOnArrow(item.view) : undefined}
                >
                  <NavIcon name={item.icon} />
                  {!collapsed && <span className="designer-name">{item.label}</span>}
                  {item.children && !collapsed && (
                    <Icon name="chevron-right" size={14} className="nav-caret" />
                  )}
                </button>
                {item.children && renderFlyout(item.view, item.label, item.children)}
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
