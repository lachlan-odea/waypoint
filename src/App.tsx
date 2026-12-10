import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "./hooks/useMediaQuery";
import type {
  AccessRequest,
  BigRock,
  Campaign,
  ActivityShare,
  LiveEventBlackout,
  PublicHoliday,
  TeamLeave,
  LiveEventIntake,
  LiveEventRequest,
  MarketingEvent,
  Notification,
  Speaker,
  Suggestion,
  Project,
  ProjectCancellation,
  ProjectStatus,
  SocialConfig,
  SocialPost,
  Tool,
  WorkspaceData,
} from "./types";
import { observeAuth, signOut as fbSignOut } from "./firebase";
import type { User } from "firebase/auth";
import {
  deleteNotification as firestoreDeleteNotification,
  deleteNotificationsForRecipient as firestoreDeleteNotificationsForRecipient,
  deleteProject as firestoreDeleteProject,
  createPlaceholderDesigner as firestoreCreatePlaceholderDesigner,
  deleteDesigner as firestoreDeleteDesigner,
  seedHubsIfMissing,
  seedSocialPostsIfMissing,
  seedWorkspacesIfMissing,
  setHub as firestoreSetHub,
  deleteHub as firestoreDeleteHub,
  setDesignerHub as firestoreSetDesignerHub,
  setDesignerPhotoUrl as firestoreSetDesignerPhotoUrl,
  setDesignerEmailAlerts as firestoreSetDesignerEmailAlerts,
  setDesignerReviewer as firestoreSetDesignerReviewer,
  setDesignerRoles as firestoreSetDesignerRoles,
  renameDesigner as firestoreRenameDesigner,
  setNotification as firestoreSetNotification,
  setProject as firestoreSetProject,
  moveProject as firestoreMoveProject,
  subscribeConfidentialProjects,
  setWorkspaceMembers as firestoreSetWorkspaceMembers,
  createWorkspace as firestoreCreateWorkspace,
  relabelSocialPostCategory as firestoreRelabelSocialPostCategory,
  setSocialConfig as firestoreSetSocialConfig,
  setCampaign as firestoreSetCampaign,
  deleteCampaign as firestoreDeleteCampaign,
  deleteCampaignPage as firestoreDeleteCampaignPage,
  setSocialPost as firestoreSetSocialPost,
  moveSocialPost as firestoreMoveSocialPost,
  deleteSocialPost as firestoreDeleteSocialPost,
  setEvent as firestoreSetEvent,
  deleteEvent as firestoreDeleteEvent,
  deleteItineraryPage as firestoreDeleteItineraryPage,
  seedEventsIfMissing,
  subscribeEvents,
  subscribeSpeakers,
  subscribeActivityShare,
  setActivityShare as firestoreSetActivityShare,
  subscribeLiveEventIntake,
  subscribeLiveEventRequests,
  subscribeLiveEventBlackouts,
  subscribeTeamLeave,
  subscribePublicHolidays,
  addPublicHoliday as firestoreAddPublicHoliday,
  deletePublicHoliday as firestoreDeletePublicHoliday,
  saveTeamLeave as firestoreSaveTeamLeave,
  deleteTeamLeave as firestoreDeleteTeamLeave,
  setLiveEventIntake as firestoreSetLiveEventIntake,
  updateLiveEventRequest as firestoreUpdateLiveEventRequest,
  deleteLiveEventRequest as firestoreDeleteLiveEventRequest,
  createLiveEventRequest as firestoreCreateLiveEventRequest,
  saveLiveEventBlackout as firestoreSaveLiveEventBlackout,
  deleteLiveEventBlackout as firestoreDeleteLiveEventBlackout,
  publishLiveEventPublic as firestorePublishLiveEventPublic,
  deleteLiveEventPublic as firestoreDeleteLiveEventPublic,
  setSpeaker as firestoreSetSpeaker,
  deleteSpeaker as firestoreDeleteSpeaker,
  subscribeCampaigns,
  subscribeBigRocks,
  saveBigRocks as firestoreSaveBigRocks,
  subscribeTools,
  setTool as firestoreSetTool,
  deleteTool as firestoreDeleteTool,
  subscribeSuggestions,
  watchMembership,
  subscribeAccessRequests,
  approveAccessRequest as firestoreApproveAccessRequest,
  declineAccessRequest as firestoreDeclineAccessRequest,
  deleteAccessRequest as firestoreDeleteAccessRequest,
  createSuggestion as firestoreCreateSuggestion,
  updateSuggestion as firestoreUpdateSuggestion,
  deleteSuggestion as firestoreDeleteSuggestion,
  subscribeSocialConfig,
  subscribeSocialPosts,
  subscribeWorkspace,
} from "./firestore";
import { duplicateCampaign as copyCampaign, isSocialMilestone, milestoneSocialPost, newMilestoneId } from "./campaigns";
import { resumeCampaign as resume, suspendCampaign as suspend, type ResumeDates } from "./suspension";
import { postsDroppedByCampaignArchive, postsDroppedByProjectArchive } from "./socialPosts";
import { publishCampaignPage } from "./campaignExport";
import { ACTIVITY_PAGE_FILE_NAME, activityPageData, downloadActivityPage, newShareToken, publishActivityPage } from "./activityExport";
import { SharePointGuideModal } from "./components/SharePointGuideModal";
import { ActivityPortalContext, activityItemUrl } from "./activityPortal";
import { publishItineraryPage } from "./itineraryExport";
import { Sidebar, type SidebarView } from "./components/Sidebar";
import { AppHeader } from "./components/AppHeader";
import { ProjectCard } from "./components/ProjectCard";
import { duplicateProject as copyProject, ProjectCardActionsContext, type ProjectCardActions } from "./projectCopy";
import { NotificationsPanel } from "./components/NotificationsPanel";
import { awaitingReviewFrom, pruneReviews } from "./review";
import { AssistantPanel } from "./components/AssistantPanel";
import {
  removeAssistantConnection,
  saveAssistantConnection,
  subscribeAssistantConnection,
  type AssistantConnection,
} from "./assistant";
import type { AssistantAction } from "./assistantActions";
import type { AssistantPage } from "./assistantTools";
import { formatLong, formatShort, todayIso } from "./dates";
import { findMentionedDesigners } from "./mentions";
import { CreateProjectModal } from "./components/CreateProjectModal";
import { SettingsPage } from "./components/SettingsPage";
import { Analytics } from "./components/Analytics";
import { Dashboard } from "./components/Dashboard";
import { ExecutiveCalendar } from "./components/ExecutiveCalendar";
import { CommsDashboard } from "./components/CommsDashboard";
import { leaveStatus } from "./teamLeave";
import { holidayDaysFor } from "./publicHolidays";
import type { PublicHolidayDraft } from "./components/ManagePublicHolidaysModal";
import type { TeamLeaveDraft } from "./components/TeamLeaveModal";
import { BigRocksView } from "./components/BigRocksView";
import { ManageBigRocksModal } from "./components/ManageBigRocksModal";
import { MyDesk } from "./components/MyDesk";
import { ToolsView } from "./components/ToolsView";
import { SocialCalendar } from "./components/SocialCalendar";
import { CampaignsView } from "./components/CampaignsView";
import { CampaignsPanel } from "./components/CampaignsPanel";
import { LiveEventRequestsPanel } from "./components/LiveEventRequestsPanel";
import { TeamCalendar } from "./components/TeamCalendar";
import type { BlackoutDraft } from "./components/LiveEventBlackoutModal";
import { publicBlackouts } from "./liveEventRequests";
import { LiveEventFormModal } from "./components/LiveEventFormModal";
import { EventsView } from "./components/EventsView";
import { BasecampView } from "./components/BasecampView";
import { NewMenu, type NewKind } from "./components/NewMenu";
import { Login } from "./components/Login";
import { ProjectPage } from "./components/pages/ProjectPage";
import { CampaignPage } from "./components/pages/CampaignPage";
import { EventPage } from "./components/pages/EventPage";
import { closeItem, itemHash, openItem, replaceItemTab, useItemRoute } from "./router";
import { HelpTour } from "./components/HelpTour";
import { showDesktopAlert } from "./desktopNotifications";
import { tourFor } from "./helpTours";
import { allSeries, kitOf } from "./webinarKit";

// A live event request to open on arrival, from ?request=<id>: the link in
// the Live Events Team's new-request email. Read once, at load; the app
// then starts on the Video board with that request open, and the parameter
// is taken off the address bar below.
const LAUNCH_REQUEST_ID = new URLSearchParams(window.location.search).get("request");
import { NewWebinarModal } from "./components/webinar/NewWebinarModal";
import { NewMajorEventModal } from "./components/major/NewMajorEventModal";
import { Icon } from "./components/Icon";
import { AccessPending } from "./components/AccessPending";
import { ForcePasswordChange } from "./components/ForcePasswordChange";
import { LocationPrompt } from "./components/LocationPrompt";
import { createWaypointUser } from "./userAdmin";
import { Avatar } from "./components/Avatar";
import { readDraggedProjectId } from "./dnd";
import { contentTypesSearchText } from "./contentTypes";
import {
  resolveSocialConfig,
  DEFAULT_WORKSPACE_ID,
  LIVE_EVENT_REQUESTS_WORKSPACE_ID,
} from "./constants";
import { isAdminDesigner, isAdminUser, isSuperUserOrAdmin } from "./roles";
import "./App.css";
import "./pages.css";
import "./help.css";
import "./exec.css";
import "./webinar.css";
import "./analytics.css";
import "./bigrocks.css";
import "./seasonal.css";
import { SeasonalDecor } from "./components/SeasonalDecor";
import {
  SEASONAL_THEMES,
  loadSeasonalTheme,
  saveThemesEnabled,
  storeSeasonalTheme,
  subscribeThemesEnabled,
  type SeasonalThemeId,
} from "./seasonalThemes";

const PRIORITY_ORDER: Record<string, number> = {
  Urgent: 0,
  High: 1,
  Normal: 2,
  Low: 3,
};

// Sentinel for the Archive's "All teams" pill. Not a workspace id.
const ARCHIVE_ALL_TEAMS = "__all__";

function sortByPriorityThenDue(a: Project, b: Project): number {
  const dp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  if (dp !== 0) return dp;
  return (a.dueDate || "9999").localeCompare(b.dueDate || "9999");
}

export default function App() {
  const [liveWorkspace, setWorkspace] = useState<WorkspaceData | null>(null);
  // Confidential projects come from their own listener (only the ones this
  // person may see; see subscribeConfidentialProjects) and are merged in
  // here, so every board, search, dashboard and export treats them like any
  // other project without knowing where they came from. During a move
  // between collections a project can briefly be in both; the confidential
  // copy wins.
  const [confidentialProjects, setConfidentialProjects] = useState<Project[]>([]);
  const workspace = useMemo<WorkspaceData | null>(() => {
    if (!liveWorkspace || confidentialProjects.length === 0) return liveWorkspace;
    const secret = new Set(confidentialProjects.map((p) => p.id));
    return {
      ...liveWorkspace,
      projects: [...liveWorkspace.projects.filter((p) => !secret.has(p.id)), ...confidentialProjects],
    };
  }, [liveWorkspace, confidentialProjects]);
  // null = not signed in. undefined = still waiting for the initial auth
  // state-change callback (Firebase persists across reloads but the
  // restoration is async). We distinguish so the login screen doesn't
  // flash before the persisted user is restored.
  const [sessionDesignerId, setSessionDesignerId] = useState<
    string | null | undefined
  >(undefined);
  const [collapsed, setCollapsed] = useState(false);
  // On phones the sidebar is a drawer opened from the top bar (the ≤720px
  // block in App.css does the layout). navOpen only matters while the
  // viewport is that narrow, so widening the window simply drops it.
  const isMobile = useMediaQuery("(max-width: 720px)");
  const [navOpen, setNavOpen] = useState(false);
  const drawerOpen = isMobile && navOpen;
  const [view, setView] = useState<SidebarView>(LAUNCH_REQUEST_ID ? "board" : "myDesk");
  // The project, campaign or event open as a page, from the address bar.
  const route = useItemRoute();
  // The Help button's guided tour of the page on screen. Closes when the
  // page changes under it.
  const [tourOpen, setTourOpen] = useState(false);
  // + New → Campaign → Webinar: the Start a webinar form, from anywhere.
  const [newWebinarOpen, setNewWebinarOpen] = useState(false);
  const [newMajorEventOpen, setNewMajorEventOpen] = useState(false);
  useEffect(() => {
    setTourOpen(false);
  }, [route?.kind, route?.id, view]);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [route?.kind, route?.id]);
  const [creating, setCreating] = useState(false);
  const [createInitial, setCreateInitial] = useState<Partial<Project> | undefined>();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  // The assistant's shared gateway connection (/settings/assistant), set
  // up once by an admin from the panel.
  const [assistantConnection, setAssistantConnection] = useState<AssistantConnection | null>(null);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeAssistantConnection(setAssistantConnection, (err) => {
      console.warn("Couldn't load the assistant's connection", err);
    });
  }, [sessionDesignerId]);
  // Escape closes the drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState<string>("");
  const [dropOverColumn, setDropOverColumn] = useState<string | null>(null);
  const [planningExpanded, setPlanningExpanded] = useState(true);
  // Which team the Archive is narrowed to. Independent of the board's
  // currently-selected team, since the Archive spans all of them.
  const [archiveTeamFilter, setArchiveTeamFilter] =
    useState<string>(ARCHIVE_ALL_TEAMS);
  // A social post the project window asked to open. Handed to the Social
  // calendar, which clears it once the editor is up.
  const [focusSocialPostId, setFocusSocialPostId] = useState<string | null>(
    null,
  );
  const [pausedExpanded, setPausedExpanded] = useState(true);
  const [completedExpanded, setCompletedExpanded] = useState(true);
  const [cancelledExpanded, setCancelledExpanded] = useState(false);
  // The Team section folds away so the board is just your own work.
  // Per-browser, like the other view preferences.
  const [teamCollapsed, setTeamCollapsedState] = useState(() => {
    try {
      return localStorage.getItem("waypoint.board.teamCollapsed") === "1";
    } catch {
      return false;
    }
  });
  function setTeamCollapsed(next: boolean) {
    setTeamCollapsedState(next);
    try {
      localStorage.setItem("waypoint.board.teamCollapsed", next ? "1" : "0");
    } catch {
      // per-browser preference only
    }
  }
  // The Team section as a column per person, or as a month of due dates.
  const [teamView, setTeamViewState] = useState<"columns" | "calendar">(() => {
    try {
      return localStorage.getItem("waypoint.board.teamView") === "calendar" ? "calendar" : "columns";
    } catch {
      return "columns";
    }
  });
  function setTeamView(next: "columns" | "calendar") {
    setTeamViewState(next);
    try {
      localStorage.setItem("waypoint.board.teamView", next);
    } catch {
      // per-browser preference only
    }
  }
  const [darkMode, setDarkMode] = useState(() =>
    localStorage.getItem("waypoint.darkMode") === "true"
  );
  const [textSize, setTextSize] = useState<"small" | "default" | "large">(() => {
    const saved = localStorage.getItem("waypoint.textSize");
    return (saved as "small" | "default" | "large") || "default";
  });
  // Transient banner shown after a project is moved between workspaces.
  // `undo` reverts the move and clears the toast.
  const [toast, setToast] = useState<{
    message: string;
    // Optional: a toast can be a plain notice with nothing to reverse.
    undo?: () => void;
  } | null>(null);
  // Which workspace tab is currently active (Design / Video / Marketing).
  // Persisted per browser so a refresh keeps you on the same workspace.
  const [currentWorkspaceId, setCurrentWorkspaceIdState] = useState<string>(
    () =>
      LAUNCH_REQUEST_ID
        ? LIVE_EVENT_REQUESTS_WORKSPACE_ID
        : localStorage.getItem("waypoint.workspaceId") || DEFAULT_WORKSPACE_ID,
  );
  function setCurrentWorkspaceId(id: string) {
    setCurrentWorkspaceIdState(id);
    localStorage.setItem("waypoint.workspaceId", id);
  }

  // Persist dark mode preference
  useEffect(() => {
    localStorage.setItem("waypoint.darkMode", String(darkMode));
    if (darkMode) {
      document.documentElement.classList.add("dark-mode");
    } else {
      document.documentElement.classList.remove("dark-mode");
    }
  }, [darkMode]);

  // Seasonal themes (src/seasonalThemes.ts). The person's own pick is kept
  // per browser; whether themes are allowed at all is the admin's switch in
  // /settings/themes. A pick only shows while the switch is on, and is kept
  // through it being off, so it comes back if themes are allowed again.
  const [seasonalTheme, setSeasonalTheme] = useState<SeasonalThemeId | null>(loadSeasonalTheme);
  // The theme just turned on from the search, which gets its opening scene
  // (SeasonalDecor). One that was already on when the app loaded doesn't.
  const [introTheme, setIntroTheme] = useState<SeasonalThemeId | null>(null);
  const [themesEnabled, setThemesEnabled] = useState(false);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeThemesEnabled(setThemesEnabled, (err) => {
      console.warn("Couldn't load the themes setting", err);
    });
  }, [sessionDesignerId]);
  const activeTheme = themesEnabled && sessionDesignerId ? seasonalTheme : null;
  useEffect(() => {
    storeSeasonalTheme(seasonalTheme);
  }, [seasonalTheme]);
  useEffect(() => {
    const root = document.documentElement;
    for (const t of SEASONAL_THEMES) root.classList.toggle(t.className, t.id === activeTheme);
  }, [activeTheme]);

  // Persist text size preference
  useEffect(() => {
    localStorage.setItem("waypoint.textSize", textSize);
    const scale = textSize === "small" ? 0.9 : textSize === "large" ? 1.1 : 1;
    document.documentElement.style.zoom = String(scale);
  }, [textSize]);

  // Watch Firebase auth state, then membership. A signed-in account is only
  // let in once it has a Designer doc at its UID (what Firestore rules call
  // a member, and only an admin can create one): then the session
  // designer id is set to that UID. Anyone else signed in is held at the
  // access request screen (accessUser). Signed out sets both to null. The
  // Login screen calls signIn/signUp directly and the resulting auth change
  // flows back through here. Membership is watched live, so approval opens
  // the app and removing someone's profile closes it.
  //
  // Deploys never sign anyone out: the session lives in Firebase's local
  // persistence and survives the update reload. Anything that forces a
  // re-login should be a deliberate server-side action (revoking refresh
  // tokens), not a build.
  const [accessUser, setAccessUser] = useState<User | null>(null);
  useEffect(() => {
    let unwatchMembership: (() => void) | null = null;
    const unwatchAuth = observeAuth((user) => {
      unwatchMembership?.();
      unwatchMembership = null;
      setAccessUser(null);
      if (!user) {
        setSessionDesignerId(null);
        return;
      }
      setSessionDesignerId(undefined);
      unwatchMembership = watchMembership(
        user.uid,
        (isMember) => {
          setSessionDesignerId(isMember ? user.uid : null);
          setAccessUser(isMember ? null : user);
        },
        (err) => {
          console.error("Couldn't check Waypoint access", err);
          setSessionDesignerId(null);
          setAccessUser(user);
        },
      );
    });
    return () => {
      unwatchMembership?.();
      unwatchAuth();
    };
  }, []);

  // Make sure the seeded workspaces (Design / Video / Marketing) exist in
  // Firestore once we're signed in. Idempotent — only creates docs that
  // aren't already there.
  useEffect(() => {
    if (!sessionDesignerId) return;
    seedWorkspacesIfMissing().catch((err) => {
      console.warn("Couldn't seed workspaces", err);
    });
    // Creates Sydney + Chicago on a brand-new install only; never resurrects
    // a location an admin has deleted.
    seedHubsIfMissing().catch((err) => {
      console.warn("Couldn't seed locations", err);
    });
    // Loads the marketing team's 2026 calendar into an empty /socialPosts
    // collection. Checks the server, not the cache, so this quietly fails
    // when offline rather than queueing a re-import.
    seedSocialPostsIfMissing().catch((err) => {
      console.warn("Couldn't seed the social calendar", err);
    });
    // Likewise the CargoWise Event Portal export into an empty /events.
    seedEventsIfMissing().catch((err) => {
      console.warn("Couldn't seed the events", err);
    });
  }, [sessionDesignerId]);

  // Live-subscribe to Firestore once we have a signed-in user. The
  // subscription stays up for the lifetime of the session and tears down on
  // sign-out.
  useEffect(() => {
    if (!sessionDesignerId) {
      setWorkspace(null);
      return;
    }
    setStatus("Loading…");
    const unsubscribe = subscribeWorkspace(
      (ws) => {
        setWorkspace(ws);
        setStatus("");
      },
      (err) => {
        console.error(err);
        setStatus(`Sync error: ${err.message}`);
      },
    );
    return unsubscribe;
  }, [sessionDesignerId]);

  // Social calendar configuration: categories + company hashtags. Falls back
  // to the built-in defaults until a super user has saved the document.
  const [socialConfigDoc, setSocialConfigDoc] = useState<SocialConfig | null>(
    null,
  );
  // No reset on sign-out: the Login screen replaces everything below, and
  // the next sign-in's snapshot overwrites whatever was here.
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeSocialConfig(setSocialConfigDoc, (err) => {
      console.warn("Couldn't load social calendar settings", err);
    });
  }, [sessionDesignerId]);
  const socialConfig = useMemo(
    () => resolveSocialConfig(socialConfigDoc),
    [socialConfigDoc],
  );

  // Marketing campaigns. Shared by the Campaigns view (its own page) and
  // the Social calendar (overlay on the post grid), so they live here.
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeCampaigns(setCampaigns, (err) => {
      console.warn("Couldn't load campaigns", err);
      setStatus(`Sync error: ${err.message}`);
    });
  }, [sessionDesignerId]);

  // Trade shows and conferences, for the Events page.
  const [events, setEvents] = useState<MarketingEvent[]>([]);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeEvents(setEvents, (err) => {
      console.warn("Couldn't load events", err);
      setStatus(`Sync error: ${err.message}`);
    });
  }, [sessionDesignerId]);

  // The webinar speaker directory, for the Webinars view and the speaker
  // rows on every webinar's page.
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeSpeakers(setSpeakers, (err) => {
      console.warn("Couldn't load speakers", err);
    });
  }, [sessionDesignerId]);

  // The Big Rocks, for the pickers, the pages' chips and the Big Rocks page.
  const [bigRocks, setBigRocks] = useState<BigRock[]>([]);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeBigRocks(setBigRocks, (err) => {
      console.warn("Couldn't load the Big Rocks", err);
    });
  }, [sessionDesignerId]);
  // The editor, from the Big Rocks page's Manage button (Settings has its own).
  const [manageRocksOpen, setManageRocksOpen] = useState(false);

  // The team's shared Tools (shortcuts shown as tiles on the Tools page).
  const [tools, setTools] = useState<Tool[]>([]);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeTools(setTools, (err) => {
      console.warn("Couldn't load the tools", err);
    });
  }, [sessionDesignerId]);

  // Live event requests sent in by the form on SharePoint, and the form's
  // own settings, for the Video board's panel. A missing rule (the
  // collection is denied until it's deployed) only logs: the panel then
  // shows nothing rather than every board showing a sync error.
  const [liveEventRequests, setLiveEventRequests] = useState<LiveEventRequest[]>([]);
  const [liveEventIntake, setLiveEventIntake] = useState<LiveEventIntake>({});
  const [liveEventFormOpen, setLiveEventFormOpen] = useState(false);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeLiveEventRequests(setLiveEventRequests, (err) => {
      console.warn("Couldn't load live event requests", err);
    });
  }, [sessionDesignerId]);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeLiveEventIntake(setLiveEventIntake, (err) => {
      console.warn("Couldn't load the live event form settings", err);
    });
  }, [sessionDesignerId]);
  const [liveEventBlackouts, setLiveEventBlackouts] = useState<LiveEventBlackout[]>([]);
  const [liveEventBlackoutsError, setLiveEventBlackoutsError] = useState("");
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeLiveEventBlackouts(
      (list) => {
        setLiveEventBlackouts(list);
        setLiveEventBlackoutsError("");
      },
      (err) => {
        console.warn("Couldn't load the live event no-booking periods", err);
        setLiveEventBlackoutsError(err.message);
      },
    );
  }, [sessionDesignerId]);

  // Team leave, for the Executive calendar and the team board's column
  // heads. Read only while one of those is open: nothing else uses it.
  const [teamLeave, setTeamLeave] = useState<TeamLeave[]>([]);
  const [teamLeaveError, setTeamLeaveError] = useState("");
  const teamLeaveNeeded = view === "executiveCalendar" || view === "board";
  useEffect(() => {
    if (!sessionDesignerId || !teamLeaveNeeded) return;
    return subscribeTeamLeave(
      (list) => {
        setTeamLeave(list);
        setTeamLeaveError("");
      },
      (err) => {
        console.warn("Couldn't load team leave", err);
        setTeamLeaveError(err.message);
      },
    );
  }, [sessionDesignerId, teamLeaveNeeded]);

  // The form reads the no-booking periods from /liveEventPublic/{token},
  // so that copy is rewritten whenever the periods or the token change
  // (and the copy under a retired token removed).
  async function publishLiveEventBlackouts(token: string | undefined, blackouts: LiveEventBlackout[]) {
    if (!token) return;
    await firestorePublishLiveEventPublic(token, publicBlackouts(blackouts));
  }
  async function saveLiveEventIntake(patch: LiveEventIntake) {
    const oldToken = liveEventIntake.token;
    await firestoreSetLiveEventIntake(patch);
    if (patch.token && patch.token !== oldToken) {
      await publishLiveEventBlackouts(patch.token, liveEventBlackouts);
      if (oldToken) await firestoreDeleteLiveEventPublic(oldToken).catch(() => undefined);
    }
  }
  // Public holidays: the Executive calendar's peach layer, the away
  // markers on the team boards, and the list admins manage in
  // Settings. A small collection, read wherever one of those is open.
  const [publicHolidays, setPublicHolidays] = useState<PublicHoliday[]>([]);
  const publicHolidaysNeeded = teamLeaveNeeded || view === "settings";
  useEffect(() => {
    if (!sessionDesignerId || !publicHolidaysNeeded) return;
    return subscribePublicHolidays(setPublicHolidays, (err) => {
      console.warn("Couldn't load public holidays", err);
    });
  }, [sessionDesignerId, publicHolidaysNeeded]);

  async function addPublicHoliday(draft: PublicHolidayDraft) {
    if (!currentDesigner) throw new Error("Sign in to change public holidays.");
    await firestoreAddPublicHoliday({
      date: draft.date,
      name: draft.name,
      countryCode: draft.countryCode,
      ...(draft.hubIds.length > 0 ? { hubIds: draft.hubIds } : {}),
      createdAt: new Date().toISOString(),
      createdById: currentDesigner.id,
      createdByName: currentDesigner.name,
    });
  }

  async function saveTeamLeave(draft: TeamLeaveDraft) {
    if (!currentDesigner) throw new Error("Sign in to change leave.");
    const existing = draft.id ? teamLeave.find((l) => l.id === draft.id) : undefined;
    await firestoreSaveTeamLeave({
      id: draft.id,
      name: draft.name,
      designerId: draft.designerId,
      start: draft.start,
      end: draft.end,
      note: draft.note || undefined,
      source: "manual",
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      createdById: existing?.createdById ?? currentDesigner.id,
      createdByName: existing?.createdByName ?? currentDesigner.name,
    });
  }
  async function saveLiveEventBlackout(draft: BlackoutDraft) {
    if (!currentDesigner) throw new Error("Sign in to change the no-booking periods.");
    const existing = draft.id ? liveEventBlackouts.find((b) => b.id === draft.id) : undefined;
    const now = new Date().toISOString();
    const data = {
      start: draft.start,
      end: draft.end,
      reason: draft.reason,
      createdAt: existing?.createdAt ?? now,
      createdById: existing?.createdById ?? currentDesigner.id,
      createdByName: existing?.createdByName ?? currentDesigner.name,
    };
    const id = await firestoreSaveLiveEventBlackout({ ...data, id: draft.id });
    await publishLiveEventBlackouts(liveEventIntake.token, [
      ...liveEventBlackouts.filter((b) => b.id !== id),
      { ...data, id },
    ]);
  }
  async function deleteLiveEventBlackout(id: string) {
    await firestoreDeleteLiveEventBlackout(id);
    await publishLiveEventBlackouts(
      liveEventIntake.token,
      liveEventBlackouts.filter((b) => b.id !== id),
    );
  }
  async function createLiveEventRequest(data: Omit<LiveEventRequest, "id">) {
    await firestoreCreateLiveEventRequest(data);
  }

  // The marketing activity page on SharePoint: its token and link.
  const [activityShare, setActivityShare] = useState<ActivityShare>({});
  const [activityGuideOpen, setActivityGuideOpen] = useState(false);
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeActivityShare(setActivityShare, (err) => {
      console.warn("Couldn't load the activity page settings", err);
    });
  }, [sessionDesignerId]);

  // Requests from the header's + New menu and Export CSV button to the
  // Campaigns, Events and Social pages, which own their editors and export
  // dialogs. Each is a fresh number per click (so a repeat click fires
  // again) that the page acts on and then asks to have cleared, so a
  // request never replays when the page is next shown.
  const [newCampaignRequest, setNewCampaignRequest] = useState(0);
  const [newEventRequest, setNewEventRequest] = useState(0);
  const [newPostRequest, setNewPostRequest] = useState(0);
  const [exportRequest, setExportRequest] = useState(0);
  // The dashboard opens the Campaigns page straight onto its Webinars view.
  const [campaignsViewRequest, setCampaignsViewRequest] = useState<{ view: "cards" | "calendar" | "webinars"; seq: number } | undefined>();
  // The rock the Big Rocks page opens on, when a dashboard rock was clicked.
  // Cleared by the sidebar, so its Big Rocks row opens on the first rock.
  const [bigRockFocus, setBigRockFocus] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const nextRequest = () => ++requestSeq.current;

  // The + New menu, from the sidebar or the header. A project opens its
  // window here; a campaign, an event or a post goes to its page with the
  // editor up.
  function startNew(kind: NewKind) {
    setNavOpen(false);
    if (kind === "project") {
      setCreateInitial({ workspaceId: currentWorkspaceId });
      setCreating(true);
      return;
    }
    if (kind === "webinar") {
      setNewWebinarOpen(true);
      return;
    }
    if (kind === "majorEvent") {
      setNewMajorEventOpen(true);
      return;
    }
    closeItem();
    if (kind === "campaign") {
      setNewCampaignRequest(nextRequest());
      setView("campaigns");
    } else if (kind === "event") {
      setNewEventRequest(nextRequest());
      setView("events");
    } else {
      setNewPostRequest(nextRequest());
      setView("socialCalendar");
    }
  }

  // Every social post, for Analytics and for the Settings editor's "N posts"
  // hints and delete warnings. Cheap enough to keep live.
  const [socialPostsForUsage, setSocialPostsForUsage] = useState<SocialPost[]>(
    [],
  );
  useEffect(() => {
    if (!sessionDesignerId) return;
    return subscribeSocialPosts(setSocialPostsForUsage, (err) => {
      console.warn("Couldn't load social posts for settings", err);
    });
  }, [sessionDesignerId]);
  const socialCategoryUsage = useMemo(() => {
    const counts = new Map<string, number>();
    socialPostsForUsage.forEach((p) => {
      if (p.category) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    });
    return counts;
  }, [socialPostsForUsage]);


  // Auto-dismiss the move-project toast after a few seconds so it doesn't
  // linger. Clicking Undo dismisses earlier.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Outlook plugin can send: { type: "pmtool:create-project", payload: <Partial<Project>> }
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      const data = e.data;
      if (!data || data.type !== "pmtool:create-project") return;
      if (!sessionDesignerId) return;
      setCreateInitial({ ...data.payload, source: "outlook" });
      setCreating(true);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [sessionDesignerId]);

  // Outlook plugin can also deep-link: ?new=<base64-json>
  useEffect(() => {
    if (!sessionDesignerId) return;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("new");
    if (!raw) return;
    try {
      const payload = JSON.parse(atob(raw));
      setCreateInitial({ ...payload, source: "outlook" });
      setCreating(true);
      params.delete("new");
      const url = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", url);
    } catch (err) {
      console.warn("Bad ?new payload", err);
    }
  }, [sessionDesignerId]);

  // The ?request= parameter has done its work (LAUNCH_REQUEST_ID, read at
  // load), so take it off the address bar; a refresh shouldn't reopen it.
  useEffect(() => {
    if (!LAUNCH_REQUEST_ID) return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("request")) return;
    params.delete("request");
    const url = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
    window.history.replaceState({}, "", url);
  }, []);

  // Project id handed to an already-running installed app by the PWA launch
  // queue, parked here until the workspace has loaded and we can resolve it.
  const [pendingLaunchProjectId, setPendingLaunchProjectId] = useState<
    string | null
  >(null);

  // With launch_handler.client_mode "focus-existing", a captured link focuses
  // the open app window and delivers the URL here rather than navigating —
  // so without this consumer the window would come to the front and do
  // nothing. Registered once on mount and never torn down: launchQueue
  // buffers launches until a consumer exists, but only hands the backlog to
  // the first one, so re-registering would drop it.
  useEffect(() => {
    const queue = (
      window as unknown as {
        launchQueue?: {
          setConsumer: (c: (params: { targetURL?: string }) => void) => void;
        };
      }
    ).launchQueue;
    if (!queue) return;
    queue.setConsumer((params) => {
      if (!params?.targetURL) return;
      try {
        const id = new URL(
          params.targetURL,
          window.location.href,
        ).searchParams.get("project");
        if (id) setPendingLaunchProjectId(id);
      } catch {
        // A target URL we can't parse is nothing we can act on.
      }
    });
  }, []);

  // Open a specific project from ?project=<id>. Reached three ways: a cold
  // start on a shared link, the reviewer notification email, and a captured
  // link arriving via the launch queue above. Waits until workspace data is
  // loaded so we can resolve the id and also flip to the project's team —
  // otherwise the modal would be sitting over a confusingly different board.
  useEffect(() => {
    if (!sessionDesignerId || !workspace) return;
    const params = new URLSearchParams(window.location.search);
    const fromAddressBar = params.get("project");
    const id = pendingLaunchProjectId ?? fromAddressBar;
    if (!id) return;

    const project = workspace.projects.find((p) => p.id === id);
    if (project) {
      setCurrentWorkspaceId(project.workspaceId);
      openItem("project", id);
    } else {
      // Someone shared a link to a project that's since been deleted. Say so
      // — stripping the param and showing an ordinary board leaves the
      // recipient thinking the link worked and the project was empty.
      setToast({
        message: "That project link is no longer valid — it may have been deleted.",
      });
    }

    if (pendingLaunchProjectId) setPendingLaunchProjectId(null);
    // Only a cold start puts the param in the address bar; a launch-queue
    // hand-off doesn't navigate, so there's nothing to tidy there.
    if (fromAddressBar) {
      params.delete("project");
      // Keep the hash: openItem above just put the project's page route there.
      const url = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", url);
    }
  }, [sessionDesignerId, workspace, pendingLaunchProjectId]);

  const currentDesigner = useMemo(
    () =>
      workspace && sessionDesignerId
        ? workspace.designers.find((d) => d.id === sessionDesignerId)
        : null,
    [workspace, sessionDesignerId]
  );

  // Projects belonging to the currently-selected workspace tab.
  const workspaceProjects = useMemo(
    () =>
      workspace
        ? workspace.projects.filter((p) => p.workspaceId === currentWorkspaceId)
        : [],
    [workspace, currentWorkspaceId],
  );

  // The board shows every project on the team — the universal header's search
  // is how you jump to a specific one now. (The Archive keeps its own text
  // filter below, since it also drives that page's team-count pills.)
  const visibleProjects = workspaceProjects;

  // Every workspace is visible to everyone — workspace membership only
  // controls who shows up *inside* a workspace (the Team columns, assignee
  // pickers, by-designer analytics).
  const availableWorkspaces = useMemo(
    () =>
      (workspace?.workspaces ?? [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace],
  );

  const currentWorkspace = useMemo(
    () => availableWorkspaces.find((w) => w.id === currentWorkspaceId) ?? null,
    [availableWorkspaces, currentWorkspaceId],
  );

  // Designers who belong in the current workspace. A workspace with no
  // explicit memberIds is "open" — everyone shows up.
  const workspaceDesigners = useMemo(() => {
    if (!workspace) return [];
    const members = currentWorkspace?.memberIds ?? [];
    if (members.length === 0) return workspace.designers;
    const memberSet = new Set(members);
    return workspace.designers.filter((d) => memberSet.has(d.id));
  }, [workspace, currentWorkspace]);

  const currentWorkspaceName = currentWorkspace?.name ?? currentWorkspaceId;

  // Safety net: if the selected workspace gets deleted entirely, snap back to
  // the first one we know about.
  useEffect(() => {
    if (availableWorkspaces.length === 0) return;
    if (availableWorkspaces.some((w) => w.id === currentWorkspaceId)) return;
    setCurrentWorkspaceId(availableWorkspaces[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableWorkspaces, currentWorkspaceId]);

  const nonArchived = useMemo(
    () => visibleProjects.filter((p) => !p.archived),
    [visibleProjects],
  );

  const activeProjects = useMemo(
    () => nonArchived.filter((p) => (p.status ?? "active") === "active"),
    [nonArchived],
  );

  // Pre-work: scoped but not started. Excluded from activeProjects (which
  // matches on "active"), so these never appear in the team columns.
  const planningProjects = useMemo(
    () =>
      nonArchived
        .filter((p) => p.status === "planning")
        .sort(sortByPriorityThenDue),
    [nonArchived],
  );

  const completedProjects = useMemo(
    () =>
      nonArchived
        .filter((p) => p.status === "completed")
        .sort(sortByPriorityThenDue),
    [nonArchived],
  );

  const pausedProjects = useMemo(
    () =>
      nonArchived
        .filter((p) => p.status === "paused")
        .sort(sortByPriorityThenDue),
    [nonArchived],
  );

  const cancelledProjects = useMemo(
    () =>
      nonArchived
        .filter((p) => p.status === "cancelled")
        .sort(sortByPriorityThenDue),
    [nonArchived],
  );

  // The Archive is deliberately global rather than scoped to the board you
  // came in from. Archived work is a reference library, and having to
  // remember which team a finished project lived on before you can find it
  // defeats the point of having an archive at all. The team filter below
  // narrows it for the cases where you do know.
  const archivedProjects = useMemo(() => {
    if (!workspace) return [];
    const q = filter.trim().toLowerCase();
    return workspace.projects
      .filter((p) => p.archived)
      .filter(
        (p) =>
          archiveTeamFilter === ARCHIVE_ALL_TEAMS ||
          p.workspaceId === archiveTeamFilter,
      )
      .filter(
        (p) =>
          !q ||
          [p.title, p.client, p.brand, contentTypesSearchText(p)]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .sort(sortByPriorityThenDue);
  }, [workspace, filter, archiveTeamFilter]);

  // Per-team totals for the filter pills, ignoring the team filter itself so
  // the counts don't collapse to zero as soon as you pick one. The search box
  // is honoured, so the pills tell you where your search actually matched.
  const archivedCountsByTeam = useMemo(() => {
    const counts = new Map<string, number>();
    if (!workspace) return counts;
    const q = filter.trim().toLowerCase();
    workspace.projects
      .filter((p) => p.archived)
      .filter(
        (p) =>
          !q ||
          [p.title, p.client, p.brand, contentTypesSearchText(p)]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .forEach((p) => {
        counts.set(p.workspaceId, (counts.get(p.workspaceId) ?? 0) + 1);
      });
    return counts;
  }, [workspace, filter]);

  const archivedTotal = useMemo(
    () => [...archivedCountsByTeam.values()].reduce((a, b) => a + b, 0),
    [archivedCountsByTeam],
  );

  // Every active project assigned to me regardless of which team it lives
  // under, for the topbar count. My work itself lives on My Desk.
  const myProjects = useMemo(() => {
    if (!workspace || !sessionDesignerId) return [];
    return workspace.projects
      .filter((p) => p.assigneeIds.includes(sessionDesignerId))
      .filter((p) => (p.status ?? "active") === "active")
      .filter((p) => !p.archived)
      .sort(sortByPriorityThenDue);
  }, [workspace, sessionDesignerId]);

  const otherDesigners = useMemo(
    () => workspaceDesigners.filter((d) => d.id !== sessionDesignerId),
    [workspaceDesigners, sessionDesignerId],
  );

  // The Team columns: you first, when you belong to this team, then
  // everyone else. Dropping a card on your own column claims it.
  const teamColumnDesigners = useMemo(() => {
    const me = workspaceDesigners.find((d) => d.id === sessionDesignerId);
    return me ? [me, ...otherDesigners] : otherDesigners;
  }, [workspaceDesigners, otherDesigners, sessionDesignerId]);

  // What the Team columns and calendar show. A column follows the person,
  // not the board: it holds every active project they're on, whichever
  // team it lives under, so nobody looks free here while they're busy on
  // another board. That is this board's active projects plus the ones on
  // other boards that someone on this team is assigned to. The Unassigned
  // column stays this board's own.
  const teamProjects = useMemo(() => {
    if (!workspace) return [];
    const teamIds = new Set(teamColumnDesigners.map((d) => d.id));
    const elsewhere = workspace.projects.filter(
      (p) =>
        p.workspaceId !== currentWorkspaceId &&
        !p.archived &&
        (p.status ?? "active") === "active" &&
        p.assigneeIds.some((id) => teamIds.has(id)),
    );
    return [...activeProjects, ...elsewhere];
  }, [workspace, teamColumnDesigners, currentWorkspaceId, activeProjects]);

  // The board a card in a Team column lives on, when it isn't this one.
  function otherBoardName(p: Project): string | undefined {
    if (p.workspaceId === currentWorkspaceId) return undefined;
    return availableWorkspaces.find((w) => w.id === p.workspaceId)?.name ?? p.workspaceId;
  }

  // Notifications are global to the user — a mention or like on a
  // cross-team project still pings them regardless of which team's board
  // they're currently viewing. The notification's workspaceId is still
  // stored (so we could re-introduce per-team filtering later), but the
  // current panel shows everything addressed to me.
  const myNotifications = useMemo(
    () =>
      workspace
        ? workspace.notifications.filter(
            (n) => n.recipientId === sessionDesignerId,
          )
        : [],
    [workspace, sessionDesignerId],
  );

  const unreadNotifications = myNotifications.length;

  // Desktop alerts for notifications that arrive while the app is open.
  // The first batch after sign-in is what was already waiting, so it's
  // recorded, not announced; after that, anything new gets an alert.
  const seenNotificationIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    seenNotificationIds.current = null;
  }, [sessionDesignerId]);
  useEffect(() => {
    if (!sessionDesignerId || !workspace) return;
    const ids = new Set(myNotifications.map((n) => n.id));
    const seen = seenNotificationIds.current;
    seenNotificationIds.current = ids;
    if (!seen) return;
    for (const n of myNotifications) {
      if (seen.has(n.id)) continue;
      const project = workspace.projects.find((p) => p.id === n.projectId);
      showDesktopAlert(n, project, () => {
        firestoreDeleteNotification(n.id).catch(writeError);
        setNotificationsOpen(false);
        openItem("project", n.projectId, "comments");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myNotifications, sessionDesignerId]);

  // Admins run Waypoint: they manage teams, grant the roles, decide access
  // requests and see the by-designer analytics chart. ADMIN_EMAILS is the
  // bootstrap so there's always at least one admin able to grant the flag
  // to others. See src/roles.ts for the three roles.
  const isAdmin = useMemo(() => isAdminUser(currentDesigner), [currentDesigner]);

  // Super users are general users trusted with the shared setup — Types &
  // tags, Workflows and Big Rocks. Admins are super users too, so this is
  // the gate on those three and nothing else.
  const isSuperUser = useMemo(
    () => isSuperUserOrAdmin(currentDesigner),
    [currentDesigner],
  );

  // Who sees every confidential project. Firestore rules trust only the
  // stored flag (not the ADMIN_EMAILS bootstrap), so the app asks the same
  // question or its listener would be refused.
  const seesAllConfidential = isAdminDesigner(currentDesigner);

  // The confidential projects this person may see. Re-subscribes when they
  // become (or stop being) an admin, who sees every one.
  useEffect(() => {
    if (!sessionDesignerId) return;
    const unsubscribe = subscribeConfidentialProjects(
      sessionDesignerId,
      seesAllConfidential,
      setConfidentialProjects,
      // The other listener's projects stay; just say which one failed.
      (err, listener) => {
        console.warn(
          `Couldn't load confidential projects (${listener === "all" ? "all of them, as an admin" : "the ones assigned to you"})`,
          err,
        );
      },
    );
    return () => {
      unsubscribe();
      setConfidentialProjects([]);
    };
  }, [sessionDesignerId, seesAllConfidential]);

  // Feature suggestions and bug reports, for Settings. Only admins review
  // them, so only they subscribe; everyone else just sends.
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  useEffect(() => {
    if (!sessionDesignerId || !isAdmin) return;
    const unsubscribe = subscribeSuggestions(setSuggestions, (err) => {
      console.warn("Couldn't load suggestions", err);
    });
    return () => {
      unsubscribe();
      setSuggestions([]);
    };
  }, [sessionDesignerId, isAdmin]);

  // Requests to join Waypoint, decided by admins in Settings. Only admins
  // may read them (firestore.rules), so only they subscribe.
  // Gated on the stored flag the rules trust, like seesAllConfidential.
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  useEffect(() => {
    if (!sessionDesignerId || !seesAllConfidential) return;
    const unsubscribe = subscribeAccessRequests(setAccessRequests, (err) => {
      console.warn("Couldn't load access requests", err);
    });
    return () => {
      unsubscribe();
      setAccessRequests([]);
    };
  }, [sessionDesignerId, seesAllConfidential]);

  // The two role lists Manage users renders its chips from. Admins
  // include the ADMIN_EMAILS bootstrap, so a bootstrap admin's chip is on
  // before anyone has granted it. Super users are listed on the flag
  // alone: admins get the role anyway and are shown as admins.
  const admins = useMemo(
    () => (workspace ? workspace.designers.filter(isAdminUser) : []),
    [workspace],
  );
  const superUsers = useMemo(
    () => (workspace ? workspace.designers.filter((d) => d.isSuperUser === true) : []),
    [workspace],
  );

  // Reviewers are a separate, independent role. They populate the Reviewer
  // picker on every project. No bootstrap — admins toggle the flag from
  // Settings. A reviewer doesn't have to be an admin (and vice versa).
  const reviewers = useMemo(() => {
    if (!workspace) return [];
    return workspace.designers.filter((d) => d.isReviewer);
  }, [workspace]);

  // "For review" is global — every active project still waiting on the
  // current user's decision (asked, and not yet approved or sent back),
  // regardless of which team it lives under. Each card in this section gets a team badge when it belongs to
  // a different team than the one we're viewing, so the cross-team origin
  // is visible without switching boards.
  const reviewProjects = useMemo(() => {
    if (!workspace || !sessionDesignerId) return [];
    return workspace.projects
      .filter((p) => awaitingReviewFrom(p, sessionDesignerId))
      .filter((p) => (p.status ?? "active") === "active")
      .filter((p) => !p.archived)
      .sort(sortByPriorityThenDue);
  }, [workspace, sessionDesignerId]);

  // Every mutator writes the target doc to Firestore and relies on the live
  // subscription to update `workspace` — the SDK's offline persistence makes
  // the listener fire immediately from the IndexedDB cache, so the UI feels
  // instant while the server write happens in the background.
  function writeError(err: unknown) {
    console.error("Firestore write failed", err);
    setStatus(
      `Save failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  function findProject(id: string): Project | null {
    return workspace?.projects.find((p) => p.id === id) ?? null;
  }

  function updateProject(id: string, updater: (p: Project) => Project) {
    const project = findProject(id);
    if (!project) return;
    const next = updater(project);
    // Marking a project confidential (or not) moves it between collections.
    const save = !!next.confidential !== !!project.confidential ? firestoreMoveProject : firestoreSetProject;
    save(next).catch(writeError);
  }

  function deleteProject(id: string) {
    const project = findProject(id);
    if (project) firestoreDeleteProject(project).catch(writeError);
    // Deleted from its own page: leave the page. Deleted from a card's
    // right-click menu, whatever is open (a board, a campaign) stays.
    if (route?.kind === "project" && route.id === id) closeItem();
  }

  // A copy of the project, opened straight away. See src/projectCopy.ts for
  // what the copy leaves behind.
  function duplicateProject(id: string) {
    const project = findProject(id);
    if (!project) {
      setToast({ message: "That project isn't loaded yet. Try again in a moment." });
      return;
    }
    const copy = copyProject(project, sessionDesignerId ?? undefined);
    firestoreSetProject(copy)
      .then(() => setToast({ message: `Created "${copy.title}". You're now looking at the copy.` }))
      .catch((err) => {
        writeError(err);
        setToast({ message: `Couldn't save the copy: ${err instanceof Error ? err.message : String(err)}` });
      });
    openItem("project", copy.id);
  }

  // What a project card's right-click menu can do, on every card in the app.
  const projectCardActions: ProjectCardActions = {
    openTasks: (id) => openItem("project", id, "tasks"),
    setColor: (id, color) =>
      updateProject(id, (p) => {
        const next = { ...p };
        if (color) next.cardColor = color;
        else delete next.cardColor;
        return next;
      }),
    duplicate: duplicateProject,
    setArchived: setProjectArchived,
    remove: deleteProject,
    notify: (message) => setToast({ message }),
  };

  function createProject(project: Project) {
    firestoreSetProject(project).catch(writeError);
    setCreating(false);
    setCreateInitial(undefined);
    // Now that the team is selectable, a new project can belong to a board
    // other than the one in view. Follow it across, or the detail modal that
    // opens next would be sitting over a board that doesn't contain it — and
    // closing it would look like the project vanished.
    if (project.workspaceId !== currentWorkspaceId) {
      setCurrentWorkspaceId(project.workspaceId);
    }
    // The board only lists active projects; if we're on a view that would
    // hide it, drop back to the board so the new project is actually visible
    // behind the modal.
    if (view !== "board") setView("board");
    openItem("project", project.id);
  }

  // Drop semantics: dropping a card on a designer's column adds them as an
  // additional assignee (the card stays in any existing assignees' columns
  // too). Dropping on the Unassigned column clears all assignees.
  function dropProjectOnto(projectId: string, designerId: string | null) {
    const project = findProject(projectId);
    if (!project) return;
    let updated: Project;
    if (designerId === null) {
      if (project.assigneeIds.length === 0) return;
      updated = { ...project, assigneeIds: [] };
    } else {
      if (project.assigneeIds.includes(designerId)) return;
      updated = { ...project, assigneeIds: [...project.assigneeIds, designerId] };
    }
    firestoreSetProject(updated).catch(writeError);
  }

  // Every campaign save goes through here, so this is where social
  // milestones get their Social calendar post: one is created the first
  // time a milestone is saved as a social type, and moved along when the
  // milestone's date changes. A post someone has since deleted is left
  // deleted rather than recreated, until "Redraft post" saves the milestone
  // without its post id, which drafts a new one. `deletePostIds` are posts whose
  // milestones were removed in the editor with "delete the post too".
  // Refresh the marketing activity page's public copy after a campaign or
  // event changes. Nothing is written until the page has a token.
  function republishActivity(nextCampaigns: Campaign[], nextEvents: MarketingEvent[]) {
    if (!activityShare.shareToken || !workspace) return;
    publishActivityPage(activityShare.shareToken, nextCampaigns, nextEvents, socialPostsForUsage, workspace.designers).catch((err) =>
      console.warn("Couldn't update the marketing activity page", err),
    );
  }

  function saveCampaign(
    campaign: Campaign,
    deletePostIds: string[] = [],
    // Projects a workflow created for milestones this save removes, which
    // the person chose to cancel, each with their reason.
    cancelProjects: ProjectCancellation[] = [],
    restorePosts: SocialPost[] = [],
  ) {
    cancelProjects.forEach(({ projectId, reason }) => {
      const project = findProject(projectId);
      if (!project || project.status === "cancelled") return;
      firestoreSetProject({ ...project, status: "cancelled", cancelReason: reason }).catch(writeError);
    });
    // Posts a resumed campaign was holding go back before the campaign that
    // points at them.
    restorePosts.forEach((post) => firestoreSetSocialPost(post).catch(writeError));
    const before = campaigns.find((c) => c.id === campaign.id);
    // Archiving a webinar removes the posts its open milestones drafted that
    // haven't gone out. The milestones keep their post ids, so restoring the
    // webinar doesn't redraft them; "Redraft post" does, one at a time.
    if (campaign.webinar?.archived && !before?.webinar?.archived) {
      deletePostIds = [...new Set([...deletePostIds, ...postsDroppedByCampaignArchive(campaign, socialPostsForUsage)])];
    }
    deletePostIds.forEach((id) => firestoreDeleteSocialPost(id).catch(writeError));
    const milestones = campaign.milestones.map((m) => {
      if (!m.socialPostId) {
        if (!isSocialMilestone(m, socialConfig.milestoneTypes)) return m;
        const post = milestoneSocialPost(campaign, m);
        firestoreSetSocialPost(post).catch(writeError);
        return { ...m, socialPostId: post.id };
      }
      const was = before?.milestones.find((x) => x.id === m.id);
      if (was && was.date !== m.date) {
        firestoreMoveSocialPost(m.socialPostId, m.date).catch((err) =>
          console.warn("Couldn't move the milestone's social post", err),
        );
      }
      return m;
    });
    const saved = { ...campaign, milestones };
    firestoreSetCampaign(saved).catch(writeError);
    // Keep the SharePoint page's public copy in step with the campaign.
    publishCampaignPage(saved, socialPostsForUsage).catch((err) =>
      console.warn("Couldn't update the campaign's SharePoint page", err),
    );
    republishActivity(campaigns.some((c) => c.id === saved.id) ? campaigns.map((c) => (c.id === saved.id ? saved : c)) : [...campaigns, saved], events);
  }

  // Suspend: the open milestones and their unpublished posts come off the
  // calendars and are held on the campaign. Resume puts them back on the
  // dates the person gives. See src/suspension.ts.
  function suspendCampaign(id: string) {
    const c = campaigns.find((x) => x.id === id);
    if (!c || c.suspended) return;
    const { campaign, removePostIds } = suspend(c, socialPostsForUsage, sessionDesignerId ?? undefined);
    saveCampaign(campaign, removePostIds);
  }
  function resumeCampaign(id: string, dates: ResumeDates) {
    const c = campaigns.find((x) => x.id === id);
    if (!c?.suspended) return;
    const { campaign, restorePosts } = resume(c, dates, sessionDesignerId ?? undefined);
    saveCampaign(campaign, [], [], restorePosts);
  }

  // Jump to the Social calendar with one post's editor open.
  function openSocialPost(postId: string) {
    closeItem();
    setFocusSocialPostId(postId);
    setView("socialCalendar");
  }

  // Open a project, campaign or event as its own page.
  function openProject(projectId: string) {
    openItem("project", projectId);
  }
  function openEvent(eventId: string, tab?: string) {
    openItem("event", eventId, tab);
  }
  function openWebinars() {
    closeItem();
    setCampaignsViewRequest({ view: "webinars", seq: nextRequest() });
    setView("campaigns");
  }
  function openCampaign(campaignId: string, tab?: string) {
    openItem("campaign", campaignId, tab);
  }

  // Which campaigns each project contributes to, for the flag on its card.
  const campaignsByProject = useMemo(() => {
    const map = new Map<string, Campaign[]>();
    campaigns.forEach((c) =>
      (c.projectIds ?? []).forEach((id) => {
        const list = map.get(id) ?? [];
        list.push(c);
        map.set(id, list);
      }),
    );
    return map;
  }, [campaigns]);

  // How many projects, campaigns, posts and events carry each Big Rock, for
  // the editor's row hints and remove warnings.
  const bigRockUsage = useMemo(() => {
    const counts = new Map<string, number>();
    [...(workspace?.projects ?? []), ...campaigns, ...socialPostsForUsage, ...events].forEach((x) =>
      (x.bigRockIds ?? []).forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1)),
    );
    return counts;
  }, [workspace, campaigns, socialPostsForUsage, events]);

  // Its SharePoint page's public copy goes too, so the page says the
  // campaign has been removed rather than showing it as it was.
  // An exact copy, opened straight away. Written directly so the copy's
  // social milestones don't create posts on the Social calendar.
  function duplicateCampaign(id: string) {
    const c = campaigns.find((x) => x.id === id);
    if (!c) {
      setToast({ message: "That campaign isn't loaded yet. Try again in a moment." });
      return;
    }
    try {
      const copy = copyCampaign(c, sessionDesignerId ?? undefined);
      firestoreSetCampaign(copy)
        .then(() => setToast({ message: `Created "${copy.name}" — you're now looking at the copy.` }))
        .catch((err) => {
          writeError(err);
          setToast({ message: `Couldn't save the copy: ${err instanceof Error ? err.message : String(err)}` });
        });
      openItem("campaign", copy.id);
    } catch (err) {
      console.error("Couldn't duplicate the campaign", err);
      setToast({ message: `Couldn't duplicate: ${err instanceof Error ? err.message : String(err)}` });
    }
  }

  const saveSpeaker = useCallback((speaker: Speaker) => {
    firestoreSetSpeaker(speaker).catch(writeError);
  }, []);
  function deleteSpeaker(id: string) {
    firestoreDeleteSpeaker(id).catch(writeError);
  }

  function deleteCampaign(id: string) {
    closeItem();
    const token = campaigns.find((c) => c.id === id)?.shareToken;
    firestoreDeleteCampaign(id).catch(writeError);
    republishActivity(campaigns.filter((c) => c.id !== id), events);
    if (token) {
      firestoreDeleteCampaignPage(token).catch((err) =>
        console.warn("Couldn't remove the campaign's SharePoint page", err),
      );
    }
  }

  // Saving an event also refreshes its itinerary's SharePoint page, if it
  // has one, since the page shows the event's name and dates.
  function saveEvent(event: MarketingEvent) {
    firestoreSetEvent(event).catch(writeError);
    publishItineraryPage(event).catch((err) =>
      console.warn("Couldn't update the itinerary's SharePoint page", err),
    );
    republishActivity(campaigns, events.some((e) => e.id === event.id) ? events.map((e) => (e.id === event.id ? event : e)) : [...events, event]);
  }

  // The itinerary page's public copy goes with the event, so the page says
  // the itinerary has been removed rather than showing it as it was.
  function deleteEvent(id: string) {
    closeItem();
    const token = events.find((e) => e.id === id)?.itineraryShareToken;
    firestoreDeleteEvent(id).catch(writeError);
    if (token) {
      firestoreDeleteItineraryPage(token).catch((err) =>
        console.warn("Couldn't remove the itinerary's SharePoint page", err),
      );
    }
    republishActivity(campaigns, events.filter((e) => e.id !== id));
  }

  // A change the assistant proposed and the person approved (the Apply
  // button on its card, AssistantPanel). Each goes through the same save
  // as doing it by hand, against the item as it is now rather than as it
  // was when proposed, and comes back with where to open the result.
  function applyAssistantAction(action: AssistantAction): { ok: true; link?: string } | { ok: false; error: string } {
    if (!currentDesigner) return { ok: false, error: "Sign in again and retry." };
    const gone = (what: string) => ({ ok: false as const, error: `That ${what} no longer exists.` });
    const now = new Date().toISOString();

    if (action.kind === "create_project") {
      const project: Project = {
        id: `p-${Date.now()}`,
        workspaceId: action.workspaceId,
        title: action.title,
        overview: action.overview,
        client: action.client,
        brand: action.brand,
        contentTypes: action.contentTypes,
        briefUrl: action.briefUrl,
        dueDate: action.dueDate,
        priority: action.priority,
        assigneeIds: action.assigneeIds,
        milestones: action.milestones.map((label, i) => ({ id: `m-${Date.now()}-${i}`, label, done: false })),
        comments: [],
        createdAt: now,
        source: "manual",
      };
      firestoreSetProject(project).catch(writeError);
      return { ok: true, link: itemHash("project", project.id) };
    }

    if (action.kind === "create_social_post") {
      firestoreSetSocialPost({
        id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        month: action.month,
        date: action.date,
        channel: action.channel,
        category: action.category || undefined,
        topic: action.topic,
        copy: action.copy,
        notes: action.notes,
        owner: action.owner,
        screenshot: "",
        asset: "",
        ctaLink: "",
        status: "draft",
        evergreen: false,
        createdAt: now,
        source: "manual",
      }).catch(writeError);
      return { ok: true };
    }

    if (action.kind === "add_campaign_milestone") {
      const campaign = campaigns.find((c) => c.id === action.campaignId);
      if (!campaign) return gone("campaign");
      const milestone = {
        id: newMilestoneId(),
        date: action.date,
        label: action.label,
        done: false,
        ...(action.description ? { description: action.description } : {}),
        ...(action.url ? { url: action.url } : {}),
      };
      saveCampaign({
        ...campaign,
        milestones: [...campaign.milestones, milestone].sort((a, b) => a.date.localeCompare(b.date)),
      });
      return { ok: true, link: itemHash("campaign", campaign.id) };
    }

    const project = findProject(action.projectId);
    if (!project) return gone("project");
    const link = itemHash("project", project.id);

    if (action.kind === "update_project") {
      firestoreSetProject({
        ...project,
        ...(action.status !== undefined ? { status: action.status } : {}),
        ...(action.dueDate !== undefined ? { dueDate: action.dueDate } : {}),
        ...(action.priority !== undefined ? { priority: action.priority } : {}),
        ...(action.assigneeIds !== undefined ? { assigneeIds: action.assigneeIds } : {}),
      }).catch(writeError);
      return { ok: true, link };
    }

    // Tell someone the assistant's change handed them tasks, the way
    // assigning one by hand does: one notification however many tasks.
    const notifyTasks = (assigneeId: string | undefined, tasks: Project["milestones"]) => {
      if (!assigneeId || assigneeId === currentDesigner.id || tasks.length === 0) return;
      const [first] = tasks;
      addNotifications([
        {
          id: `n-${Date.now()}-${assigneeId}`,
          workspaceId: project.workspaceId,
          recipientId: assigneeId,
          fromName: currentDesigner.name,
          projectId: project.id,
          kind: "task",
          snippet:
            tasks.length > 1
              ? `${tasks.length} tasks`
              : first.dueDate
                ? `${first.label} (due ${formatShort(first.dueDate)})`
                : first.label,
          createdAt: now,
          read: false,
        },
      ]);
    };
    const tasksLink = itemHash("project", project.id, "tasks");

    if (action.kind === "add_milestones") {
      // Labels someone added by hand since the card was drawn aren't doubled.
      const have = new Set(project.milestones.map((m) => m.label.trim().toLowerCase()));
      const added = action.labels
        .filter((label) => !have.has(label.toLowerCase()))
        .map((label, i) => ({
          id: `m-${Date.now()}-${i}`,
          label,
          done: false,
          ...(action.assigneeId ? { assigneeId: action.assigneeId } : {}),
          ...(action.dueDate ? { dueDate: action.dueDate } : {}),
        }));
      if (added.length > 0) {
        firestoreSetProject({ ...project, milestones: [...project.milestones, ...added] }).catch(writeError);
        notifyTasks(action.assigneeId, added);
      }
      return { ok: true, link: tasksLink };
    }

    if (action.kind === "update_tasks") {
      const ids = new Set(action.taskIds);
      if (!project.milestones.some((m) => ids.has(m.id))) return gone("task");
      const { assigneeId, dueDate } = action;
      const milestones = project.milestones.map((m) =>
        ids.has(m.id)
          ? {
              ...m,
              ...(assigneeId !== undefined ? { assigneeId: assigneeId || undefined } : {}),
              ...(dueDate !== undefined ? { dueDate: dueDate || undefined } : {}),
            }
          : m,
      );
      firestoreSetProject({ ...project, milestones }).catch(writeError);
      // Only the tasks that are newly theirs.
      const before = new Map(project.milestones.map((m) => [m.id, m.assigneeId ?? ""]));
      notifyTasks(
        assigneeId,
        milestones.filter((m) => ids.has(m.id) && before.get(m.id) !== assigneeId),
      );
      return { ok: true, link: tasksLink };
    }

    if (action.kind === "set_milestone") {
      if (!project.milestones.some((m) => m.id === action.milestoneId)) return gone("task");
      firestoreSetProject({
        ...project,
        milestones: project.milestones.map((m) => (m.id === action.milestoneId ? { ...m, done: action.done } : m)),
      }).catch(writeError);
      return { ok: true, link };
    }

    // A comment, posted as the person, notifying whoever it @-mentions the
    // way a hand-written one does.
    firestoreSetProject({
      ...project,
      comments: [...project.comments, { id: `c-${Date.now()}`, author: currentDesigner.name, text: action.text, createdAt: now }],
    }).catch(writeError);
    const snippet = action.text.replace(/\s+/g, " ").trim();
    addNotifications(
      findMentionedDesigners(action.text, workspace?.designers ?? [])
        .filter((d) => d.id !== currentDesigner.id)
        .map((d) => ({
          id: `n-${Date.now()}-${d.id}`,
          workspaceId: project.workspaceId,
          recipientId: d.id,
          fromName: currentDesigner.name,
          projectId: project.id,
          kind: "comment" as const,
          snippet: snippet.length > 80 ? `${snippet.slice(0, 79)}…` : snippet,
          createdAt: now,
          read: false,
        })),
    );
    return { ok: true, link: itemHash("project", project.id, "comments") };
  }

  // Notifications are readable by anyone signed in, so one about a
  // confidential project goes only to someone who can open it, and never
  // carries the comment or task text.
  function addNotifications(notifs: Notification[]) {
    const safe = notifs.flatMap((n) => {
      const project = findProject(n.projectId);
      if (!project?.confidential) return [n];
      const canSee =
        project.assigneeIds.includes(n.recipientId) ||
        isAdminDesigner(workspace?.designers.find((d) => d.id === n.recipientId));
      return canSee ? [{ ...n, snippet: "Confidential project" }] : [];
    });
    safe.forEach((n) => firestoreSetNotification(n).catch(writeError));
  }

  function clearAllNotifications() {
    if (!sessionDesignerId) return;
    firestoreDeleteNotificationsForRecipient(sessionDesignerId).catch(
      writeError,
    );
  }

  function deleteNotification(id: string) {
    firestoreDeleteNotification(id).catch(writeError);
  }

  function setProjectArchived(projectId: string, archived: boolean) {
    const project = findProject(projectId);
    if (!project) return;
    // Archiving takes the project's unpublished posts off the Social
    // calendar. Unarchiving doesn't bring them back.
    if (archived && !project.archived) {
      postsDroppedByProjectArchive(projectId, socialPostsForUsage).forEach((id) =>
        firestoreDeleteSocialPost(id).catch(writeError),
      );
    }
    firestoreSetProject({ ...project, archived }).catch(writeError);
  }

  function setProjectStatus(projectId: string, status: ProjectStatus) {
    const project = findProject(projectId);
    if (!project) return;
    firestoreSetProject({ ...project, status }).catch(writeError);
  }

  // Set the reviewer list on a project. Passing [] clears the flag (no
  // reviewers requested). Each reviewer in the list sees the project in
  // their own "For review" queue.
  function setProjectReviewers(projectId: string, reviewerIds: string[]) {
    const project = findProject(projectId);
    if (!project) return;
    // A removed reviewer's decision goes with them.
    firestoreSetProject({
      ...project,
      reviewerIds,
      reviews: pruneReviews(project, reviewerIds),
    }).catch(writeError);
  }

  // Move a project to another workspace. No-op if it's already there.
  // Surfaces a toast with an Undo that restores the original workspaceId.
  function moveProjectToWorkspace(projectId: string, workspaceId: string) {
    const project = findProject(projectId);
    if (!project) return;
    if (project.workspaceId === workspaceId) return;
    const fromId = project.workspaceId;
    const destName =
      availableWorkspaces.find((w) => w.id === workspaceId)?.name ??
      workspaceId;
    firestoreSetProject({ ...project, workspaceId }).catch(writeError);
    setToast({
      message: `Moved "${project.title}" to ${destName}`,
      undo: () => {
        firestoreSetProject({ ...project, workspaceId: fromId }).catch(
          writeError,
        );
        setToast(null);
      },
    });
  }

  // Sign-out resets local UI state; the observeAuth callback will clear
  // sessionDesignerId, which tears down the subscription.
  function logout() {
    closeItem();
    setCreating(false);
    setView("myDesk");
    fbSignOut().catch(console.error);
  }

  // sessionDesignerId === undefined means we haven't heard from Firebase yet
  // (auth is restoring from IndexedDB). Show a brief boot screen instead of
  // flashing Login.
  if (sessionDesignerId === undefined) {
    return (
      <div className="boot">
        <p>Loading…</p>
      </div>
    );
  }

  // Signed in, but not (or no longer) a member.
  if (!sessionDesignerId && accessUser) {
    return <AccessPending user={accessUser} />;
  }

  if (!sessionDesignerId) {
    return (
      <Login
        onSignedIn={() => {
          /* auth state listener does the rest */
        }}
      />
    );
  }

  if (!workspace || !currentDesigner) {
    return (
      <div className="boot">
        <p>{status || "Loading…"}</p>
      </div>
    );
  }

  // Added from Manage users and signing in for the first time: their
  // password is the starting one an admin set and emailed to them, so
  // nothing else opens until they've chosen their own. Clearing the flag
  // (ForcePasswordChange) lets the profile's snapshot drop them straight
  // into the app.
  if (currentDesigner.mustChangePassword) {
    return <ForcePasswordChange designer={currentDesigner} />;
  }

  const routedProject =
    route?.kind === "project"
      ? (workspace.projects.find((p) => p.id === route.id) ?? null)
      : null;
  const routedCampaign =
    route?.kind === "campaign" ? (campaigns.find((c) => c.id === route.id) ?? null) : null;
  const routedEvent =
    route?.kind === "event" ? (events.find((e) => e.id === route.id) ?? null) : null;
  // Which sidebar row the open page belongs to.
  const navView: SidebarView = route
    ? route.kind === "project"
      ? "board"
      : route.kind === "campaign"
        ? "campaigns"
        : "events"
    : view;
  const listFor = (kind: "project" | "campaign" | "event"): SidebarView =>
    kind === "project" ? "board" : kind === "campaign" ? "campaigns" : "events";
  const tourKey = route
    ? route.kind === "campaign" && routedCampaign && kitOf(routedCampaign)
      ? "webinar"
      : route.kind
    : view;
  const tour = tourFor(tourKey);

  // What the assistant is told the person is looking at.
  const LIST_TITLES: Record<SidebarView, string> = {
    myDesk: "My Desk",
    executiveDashboard: "Executive Dashboard",
    commsDashboard: "Comms Dashboard",
    executiveCalendar: "Executive calendar",
    bigRocks: "Big Rocks",
    board: `${currentWorkspaceName} board`,
    campaigns: "Campaigns",
    events: "Events",
    basecamp: "Basecamp",
    socialCalendar: "Social calendar",
    analytics: "Analytics",
    archived: "Archive",
    tools: "Tools",
    settings: "Settings",
  };
  const assistantPage: AssistantPage = routedProject
    ? { kind: "project", id: routedProject.id, title: routedProject.title, tab: route?.tab ?? "overview" }
    : routedCampaign
      ? {
          kind: kitOf(routedCampaign) ? "webinar" : "campaign",
          id: routedCampaign.id,
          title: routedCampaign.name,
          tab: route?.tab ?? "overview",
        }
      : routedEvent
        ? { kind: "event", id: routedEvent.id, title: routedEvent.name, tab: route?.tab ?? "overview" }
        : { kind: "list", title: LIST_TITLES[navView] };

  const unassigned = activeProjects
    .filter((p) => p.assigneeIds.length === 0)
    .sort(sortByPriorityThenDue);

  function dropHandlers(targetId: string | null) {
    return {
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDropOverColumn(targetId ?? "__unassigned__");
      },
      onDragLeave: () =>
        setDropOverColumn((cur) =>
          cur === (targetId ?? "__unassigned__") ? null : cur
        ),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDropOverColumn(null);
        const pid = readDraggedProjectId(e);
        if (pid) dropProjectOnto(pid, targetId);
      },
    };
  }

  // Every "open on SharePoint" action in the tree links into the marketing
  // activity portal (src/activityPortal.ts), or offers to set it up.
  const activityPortal = {
    url: activityShare.sharePointUrl,
    itemUrl: (kind: "campaign" | "event", id: string) => activityItemUrl(activityShare.sharePointUrl, kind, id),
    openSetup: () => setActivityGuideOpen(true),
  };

  // The current page's own buttons, folded into the universal header. Every
  // page gets Help + New; some views add an extra (Export, the activity page,
  // Manage Big Rocks). An open item page (route set) shows only Help + New.
  const headerActions = (
    <>
      {!route && (view === "campaigns" || view === "events" || view === "socialCalendar") && (
        <button
          className="btn-mini"
          onClick={() => setExportRequest(nextRequest())}
          disabled={
            view === "campaigns"
              ? campaigns.length === 0
              : view === "events"
                ? events.length === 0
                : socialPostsForUsage.length === 0
          }
          title={
            view === "campaigns"
              ? "Download the campaigns in a date range as a CSV file"
              : view === "events"
                ? "Download the events in a date range as a CSV file"
                : "Download the posts in a date range as a CSV file"
          }
        >
          Export CSV
        </button>
      )}
      {!route && view === "commsDashboard" && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setView("executiveDashboard")}
          title="Every team and programme on one page"
        >
          <Icon name="presentation-board-chart-graph" size={14} /> Executive Dashboard
        </button>
      )}
      {!route && view === "executiveDashboard" && (
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setView("commsDashboard")}
            title="Social, LinkedIn and the websites"
          >
            <Icon name="message-chat" size={14} /> Comms
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setView("executiveCalendar")}
            title="Campaign dates, events and who's on leave, month by month"
          >
            <Icon name="calendar" size={14} /> Calendar
          </button>
          {activityShare.sharePointUrl && (
            <a className="btn btn-secondary" href={activityShare.sharePointUrl} target="_blank" rel="noopener noreferrer" title="The marketing activity page on SharePoint">
              <Icon name="external-link" size={14} /> Activity page
            </a>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setActivityGuideOpen(true)}
            title="A single page for SharePoint showing every campaign, webinar and event, each opening to its own information page. It keeps itself up to date."
          >
            <Icon name="browser" size={14} /> {activityShare.sharePointUrl ? "Update activity page" : "Put activity on SharePoint"}
          </button>
        </>
      )}
      {!route && view === "bigRocks" && isSuperUser && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setManageRocksOpen(true)}
          title="Define, reorder, retire or remove the team's Big Rocks"
        >
          <Icon name="flag" size={14} /> Manage Big Rocks
        </button>
      )}
      <HelpButton onClick={() => setTourOpen(true)} />
      <NewMenu variant="primary" onPick={startNew} />
    </>
  );

  return (
    <ActivityPortalContext.Provider value={activityPortal}>
    <ProjectCardActionsContext.Provider value={projectCardActions}>
    <div className={`app ${drawerOpen ? "nav-open" : ""}`}>
      <Sidebar
        currentDesigner={currentDesigner}
        collapsed={isMobile ? false : collapsed}
        view={navView}
        workspaces={availableWorkspaces}
        hubs={workspace.hubs}
        currentWorkspaceId={currentWorkspaceId}
        onSelectWorkspace={(id) => {
          closeItem();
          setCurrentWorkspaceId(id);
          setView("board");
          setNavOpen(false);
        }}
        onDropProjectOnWorkspace={moveProjectToWorkspace}
        onToggleCollapsed={() =>
          isMobile ? setNavOpen(false) : setCollapsed((c) => !c)
        }
        onSelectView={(v) => {
          closeItem();
          // The Campaigns row always lands on the cards, not whichever tab
          // the page last remembered; Webinars has its own row beside it.
          setBigRockFocus(null);
          if (v === "campaigns") setCampaignsViewRequest({ view: "cards", seq: nextRequest() });
          setView(v);
          setNavOpen(false);
        }}
        onOpenWebinars={() => {
          openWebinars();
          setNavOpen(false);
        }}
        onNew={startNew}
      />
      {drawerOpen && (
        <div className="nav-scrim" onClick={() => setNavOpen(false)} aria-hidden />
      )}

      <main className="main" ref={mainRef}>
        <AppHeader
          currentDesigner={currentDesigner}
          hubs={workspace.hubs}
          unreadNotifications={unreadNotifications}
          projects={workspace.projects}
          campaigns={campaigns}
          events={events}
          tools={tools}
          workspaces={availableWorkspaces}
          onOpenProject={openProject}
          onOpenCampaign={openCampaign}
          onOpenEvent={openEvent}
          themesEnabled={themesEnabled}
          activeTheme={activeTheme}
          onThemeChange={(theme) => {
            setSeasonalTheme(theme);
            setIntroTheme(theme);
          }}
          onOpenNotifications={() => {
            setNotificationsOpen(true);
            setNavOpen(false);
          }}
          onOpenAnalytics={() => {
            closeItem();
            setView("analytics");
            setNavOpen(false);
          }}
          onOpenSettings={() => {
            closeItem();
            setView("settings");
            setNavOpen(false);
          }}
          onLogout={logout}
          onOpenNav={() => setNavOpen(true)}
          actions={headerActions}
        />
        {route ? (
          <>
            {status && <div className="banner">{status}</div>}
            {route.kind === "project" && routedProject ? (
              <ProjectPage
                key={routedProject.id}
                project={routedProject}
                isAdmin={seesAllConfidential}
                designers={workspace.designers}
                reviewers={reviewers}
                workspaces={availableWorkspaces}
                campaigns={campaigns}
                socialPosts={socialPostsForUsage}
                contentTypeOptions={socialConfig.contentTypes}
                bigRocks={bigRocks}
                currentDesignerId={currentDesigner.id}
                currentDesignerName={currentDesigner.name}
                tab={route.tab}
                onTab={(t) => replaceItemTab("project", routedProject.id, t)}
                onBack={() => {
                  setCurrentWorkspaceId(routedProject.workspaceId);
                  setView("board");
                  closeItem();
                }}
                onChange={(updater) => updateProject(routedProject.id, updater)}
                onSetReviewers={(reviewerIds) =>
                  setProjectReviewers(routedProject.id, reviewerIds)
                }
                onStatusChange={(s) => setProjectStatus(routedProject.id, s)}
                onArchiveToggle={(archived) => setProjectArchived(routedProject.id, archived)}
                onDelete={() => deleteProject(routedProject.id)}
                onDuplicate={() => duplicateProject(routedProject.id)}
                onNotify={addNotifications}
                onMoveToWorkspace={(workspaceId) =>
                  moveProjectToWorkspace(routedProject.id, workspaceId)
                }
                onOpenSocialPost={openSocialPost}
                onOpenCampaign={openCampaign}
              />
            ) : route.kind === "campaign" && routedCampaign ? (
              <CampaignPage
                key={routedCampaign.id}
                campaign={routedCampaign}
                campaigns={campaigns}
                currentDesignerId={currentDesigner.id}
                speakers={speakers}
                onSaveSpeaker={saveSpeaker}
                onOpenCampaign={openCampaign}
                categories={socialConfig.categories}
                milestoneTypes={socialConfig.milestoneTypes}
                designers={workspace.designers}
                projects={workspace.projects}
                workspaces={availableWorkspaces}
                socialPosts={socialPostsForUsage}
                bigRocks={bigRocks}
                tab={route.tab}
                onTab={(t) => replaceItemTab("campaign", routedCampaign.id, t)}
                onBack={() => {
                  setView("campaigns");
                  closeItem();
                }}
                onSave={saveCampaign}
                onDelete={() => deleteCampaign(routedCampaign.id)}
                onDuplicate={() => duplicateCampaign(routedCampaign.id)}
                onSuspend={() => suspendCampaign(routedCampaign.id)}
                onResume={(dates) => resumeCampaign(routedCampaign.id, dates)}
                onOpenProject={openProject}
                onOpenSocialPost={openSocialPost}
              />
            ) : route.kind === "event" && routedEvent ? (
              <EventPage
                key={routedEvent.id}
                event={routedEvent}
                events={events}
                campaigns={campaigns}
                designers={workspace.designers}
                projects={workspace.projects}
                workspaces={availableWorkspaces}
                bigRocks={bigRocks}
                currentDesignerId={currentDesigner.id}
                tab={route.tab}
                onTab={(t) => replaceItemTab("event", routedEvent.id, t)}
                onBack={() => {
                  setView("events");
                  closeItem();
                }}
                onSave={saveEvent}
                onDelete={() => deleteEvent(routedEvent.id)}
                onOpenProject={openProject}
                onOpenCampaign={openCampaign}
              />
            ) : (
              <section className="item-missing">
                <h2>This {route.kind} isn’t here</h2>
                <p className="muted">
                  It may have been deleted, or the link is incomplete.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setView(listFor(route.kind));
                    closeItem();
                  }}
                >
                  Back to {route.kind === "project" ? "the board" : route.kind === "campaign" ? "Campaigns" : "Events"}
                </button>
              </section>
            )}
          </>
        ) : (
          <>
        {/* My Desk has no topbar: its band carries the page's buttons. */}
        {view !== "myDesk" && (
        <header className="topbar">
          <div>
            <h1 className="page-title">
              {view === "analytics" ? (
                "Analytics"
              ) : view === "tools" ? (
                "Tools"
              ) : view === "settings" ? (
                "Settings"
              ) : view === "archived" ? (
                "Archived projects"
              ) : view === "executiveDashboard" ? (
                "Executive Dashboard"
              ) : view === "commsDashboard" ? (
                "Comms Dashboard"
              ) : view === "executiveCalendar" ? (
                "Executive calendar"
              ) : view === "bigRocks" ? (
                "Big Rocks"
              ) : view === "socialCalendar" ? (
                "Social calendar"
              ) : view === "campaigns" ? (
                "Campaigns"
              ) : view === "events" ? (
                "Events"
              ) : view === "basecamp" ? (
                "Basecamp"
              ) : (
                <>
                  {currentDesigner.name}
                  <span className="topbar-sub">
                    {" "}
                    — {currentWorkspaceName.toLowerCase()}
                  </span>
                </>
              )}
            </h1>
            <p className="muted small">
              {view === "analytics"
                ? "Projects, the Social calendar and campaigns — filter by team and date range below"
                : view === "tools"
                  ? `Built into Waypoint, plus ${tools.length} shared shortcut${tools.length === 1 ? "" : "s"} · anyone can add one`
                : view === "settings"
                  ? isSuperUser
                    ? "Your account and preferences, and the shared setup behind every team"
                    : "Your account and preferences"
                : view === "archived"
                  ? `${archivedProjects.length} archived project${archivedProjects.length === 1 ? "" : "s"} · ${
                      archiveTeamFilter === ARCHIVE_ALL_TEAMS
                        ? "all teams"
                        : (availableWorkspaces.find(
                            (w) => w.id === archiveTeamFilter,
                          )?.name ?? archiveTeamFilter)
                    }`
                  : view === "executiveDashboard"
                      ? "Every team and programme on one page: what needs attention, the next fortnight, how teams are tracking and what moved"
                      : view === "commsDashboard"
                        ? "How the team's communications are landing: the Social calendar, LinkedIn and the websites"
                      : view === "executiveCalendar"
                        ? "Events, campaign launches and ends and webinar go-lives, with the team's leave and public holidays over them"
                      : view === "bigRocks"
                        ? "What the team is working towards, and the projects, campaigns, webinars, posts and events serving each rock"
                      : view === "socialCalendar"
                        ? "Plan and track posts across the CargoWise and WiseTech channels"
                        : view === "campaigns"
                          ? "Marketing campaigns and their milestones, month by month"
                          : view === "events"
                            ? "Trade shows and conferences — what's booked, what's on, what needs following up"
                            : view === "basecamp"
                              ? "The other team's projects in Basecamp, and the Waypoint projects sent there"
                            : `${myProjects.length} project${myProjects.length === 1 ? "" : "s"} assigned · ${currentWorkspaceName}`}
              {" · live"}
            </p>
          </div>
          <div className="topbar-actions">
            {view === "archived" && (
              <input
                className="search"
                placeholder="Filter archived…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            )}
          </div>
        </header>
        )}

        {status && <div className="banner">{status}</div>}

        {view === "analytics" ? (
          <Analytics
            allProjects={workspace.projects}
            allDesigners={workspace.designers}
            workspaces={availableWorkspaces}
            socialPosts={socialPostsForUsage}
            socialCategories={socialConfig.categories}
            campaigns={campaigns}
          />
        ) : view === "settings" ? (
          <SettingsPage
            currentDesigner={currentDesigner}
            isAdmin={isAdmin}
            isSuperUser={isSuperUser}
            designers={workspace.designers}
            admins={admins}
            superUsers={superUsers}
            reviewers={reviewers}
            workspaces={availableWorkspaces}
            hubs={workspace.hubs}
            socialConfig={socialConfig}
            socialCategoryUsage={socialCategoryUsage}
            onSaveSocialConfig={firestoreSetSocialConfig}
            onRelabelSocialCategory={firestoreRelabelSocialPostCategory}
            bigRocks={bigRocks}
            bigRockUsage={bigRockUsage}
            suggestions={suggestions}
            onCreateSuggestion={(s) => firestoreCreateSuggestion(s).then(() => {})}
            onUpdateSuggestion={firestoreUpdateSuggestion}
            onDeleteSuggestion={firestoreDeleteSuggestion}
            canDecideAccess={seesAllConfidential}
            accessRequests={accessRequests}
            onApproveAccessRequest={(request, linkProfileId) =>
              firestoreApproveAccessRequest(
                request,
                { id: currentDesigner.id, name: currentDesigner.name },
                linkProfileId,
              )
            }
            onDeclineAccessRequest={(id) =>
              firestoreDeclineAccessRequest(id, { id: currentDesigner.id, name: currentDesigner.name })
            }
            onDeleteAccessRequest={firestoreDeleteAccessRequest}
            onSaveBigRocks={firestoreSaveBigRocks}
            darkMode={darkMode}
            onDarkModeChange={setDarkMode}
            textSize={textSize}
            onTextSizeChange={setTextSize}
            themesEnabled={themesEnabled}
            onThemesEnabledChange={(enabled) => saveThemesEnabled(enabled, currentDesigner.name)}
            activeTheme={activeTheme}
            onThemeChange={setSeasonalTheme}
            onUpdateWorkspaceMembers={firestoreSetWorkspaceMembers}
            onCreateWorkspace={(name, icon) => firestoreCreateWorkspace(name, icon).then(() => {})}
            onUpdatePhotoUrl={(url) =>
              firestoreSetDesignerPhotoUrl(currentDesigner.id, url)
            }
            onUpdateDesignerRoles={firestoreSetDesignerRoles}
            onRenameDesigner={async (designerId, name) => {
              const was = workspace.designers.find((d) => d.id === designerId)?.name;
              await firestoreRenameDesigner(designerId, name);
              const now = name.trim().replace(/\s+/g, " ");
              // A comment records its author by name, and that name is how
              // the author is recognised as its owner, so their comments
              // are renamed with them. Skipped when someone else has the
              // old name too, as there'd be no telling whose are whose.
              if (!was || was === now || workspace.designers.some((d) => d.id !== designerId && d.name === was)) return;
              await Promise.all(
                workspace.projects
                  .filter((p) => p.comments.some((c) => c.author === was))
                  .map((p) =>
                    firestoreSetProject({
                      ...p,
                      comments: p.comments.map((c) => (c.author === was ? { ...c, author: now } : c)),
                    }),
                  ),
              );
            }}
            onUpdateDesignerReviewer={firestoreSetDesignerReviewer}
            // An address means a whole account: the Cloud Function makes
            // their sign-in on the starting password, their profile (so
            // they're a member at once) and the email that tells them.
            // Without one it's the profile only, as before, for someone
            // who isn't on Waypoint yet.
            onCreateDesigner={async (name, email, password) => {
              if (!email) {
                const made = await firestoreCreatePlaceholderDesigner(name);
                return { id: made.id, account: false, emailed: false };
              }
              const { uid, emailed } = await createWaypointUser(name, email, password ?? "");
              return { id: uid, account: true, emailed };
            }}
            onDeleteDesigner={firestoreDeleteDesigner}
            onSaveHub={firestoreSetHub}
            onDeleteHub={firestoreDeleteHub}
            onUpdateDesignerHub={firestoreSetDesignerHub}
            publicHolidays={publicHolidays}
            onAddPublicHoliday={addPublicHoliday}
            onDeletePublicHoliday={firestoreDeletePublicHoliday}
          />
        ) : view === "tools" ? (
          <ToolsView
            tools={tools}
            currentDesignerId={currentDesigner.id}
            currentDesignerName={currentDesigner.name}
            onSave={(tool) => firestoreSetTool(tool).catch(writeError)}
            onDelete={(id) => firestoreDeleteTool(id).catch(writeError)}
            designers={workspace.designers}
            onWriteError={writeError}
          />
        ) : view === "archived" ? (
          <section className="workspace-section archived-section">
            <div className="section-head">
              <h2>Archived</h2>
              <span className="muted small">
                Every team's archived work. Open a project and click Unarchive
                to bring it back.
              </span>
            </div>

            <div className="filter-quick archive-filter">
              <button
                className={
                  archiveTeamFilter === ARCHIVE_ALL_TEAMS ? "active" : ""
                }
                onClick={() => setArchiveTeamFilter(ARCHIVE_ALL_TEAMS)}
              >
                All teams ({archivedTotal})
              </button>
              {availableWorkspaces.map((w) => (
                <button
                  key={w.id}
                  className={archiveTeamFilter === w.id ? "active" : ""}
                  onClick={() => setArchiveTeamFilter(w.id)}
                >
                  {w.name} ({archivedCountsByTeam.get(w.id) ?? 0})
                </button>
              ))}
            </div>

            {archivedProjects.length === 0 ? (
              <p className="muted">
                {archivedTotal === 0
                  ? filter.trim()
                    ? `Nothing archived matches “${filter.trim()}”.`
                    : "Nothing archived yet. Archive a project from its detail window to tuck it out of the way."
                  : "Nothing archived for this team. Try All teams."}
              </p>
            ) : (
              <div className="workspace-grid">
                {archivedProjects.map((p) => (
                  <ProjectCard
                    key={p.id}
                    project={p}
                    designers={workspace.designers}
                    campaigns={campaignsByProject.get(p.id)}
                    onClick={() => openProject(p.id)}
                    // Only worth labelling when teams are mixed together —
                    // redundant once you've filtered to one.
                    teamBadge={
                      archiveTeamFilter === ARCHIVE_ALL_TEAMS
                        ? (availableWorkspaces.find(
                            (w) => w.id === p.workspaceId,
                          )?.name ?? p.workspaceId)
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </section>
        ) : view === "myDesk" ? (
          <MyDesk
            workspace={workspace}
            currentDesignerId={sessionDesignerId}
            onOpenProject={openProject}
            notifications={myNotifications}
            reviewProjects={reviewProjects}
            onOpenNotification={(projectId, notificationId) => {
              deleteNotification(notificationId);
              openProject(projectId);
            }}
            onClearNotifications={clearAllNotifications}
            campaigns={campaigns}
            campaignsByProject={campaignsByProject}
            workspaces={availableWorkspaces}
            onOpenCampaign={openCampaign}
            onStatusChange={setProjectStatus}
            onToggleMilestone={(campaign, milestoneId) =>
              saveCampaign({
                ...campaign,
                milestones: campaign.milestones.map((m) =>
                  m.id === milestoneId ? { ...m, done: !m.done } : m,
                ),
              })
            }
            onToggleProjectTask={(projectId, taskId) =>
              updateProject(projectId, (p) => ({
                ...p,
                milestones: p.milestones.map((m) => (m.id === taskId ? { ...m, done: !m.done } : m)),
              }))
            }
          />
        ) : view === "bigRocks" ? (
          <BigRocksView
            rocks={bigRocks}
            workspace={workspace}
            campaigns={campaigns}
            events={events}
            socialPosts={socialPostsForUsage}
            onOpenProject={openProject}
            onOpenCampaign={openCampaign}
            onOpenEvent={openEvent}
            onOpenSocialPost={openSocialPost}
            onManage={isSuperUser ? () => setManageRocksOpen(true) : undefined}
            initialRockId={bigRockFocus}
          />
        ) : view === "executiveDashboard" ? (
          <Dashboard
            workspace={workspace}
            campaigns={campaigns}
            events={events}
            socialPosts={socialPostsForUsage}
            currentDesignerId={sessionDesignerId}
            onOpenProject={openProject}
            onOpenCampaign={openCampaign}
            onOpenEvent={openEvent}
            onOpenSocialPost={openSocialPost}
            onOpenBoard={(id) => {
              setCurrentWorkspaceId(id);
              setView("board");
            }}
            onOpenView={setView}
            onOpenWebinars={openWebinars}
            bigRocks={bigRocks}
            onOpenBigRocks={(rockId) => {
              setBigRockFocus(rockId);
              setView("bigRocks");
            }}
          />
        ) : view === "commsDashboard" ? (
          <CommsDashboard
            socialPosts={socialPostsForUsage}
            isAdmin={isAdmin}
            onOpenSocialPost={openSocialPost}
            onOpenView={setView}
          />
        ) : view === "executiveCalendar" ? (
          <ExecutiveCalendar
            campaigns={campaigns}
            events={events}
            leave={teamLeave}
            leaveError={teamLeaveError}
            holidays={publicHolidays}
            hubs={workspace.hubs}
            designers={workspace.designers}
            onOpenCampaign={openCampaign}
            onOpenEvent={openEvent}
            onSaveLeave={saveTeamLeave}
            onDeleteLeave={firestoreDeleteTeamLeave}
          />
        ) : view === "socialCalendar" ? (
          <SocialCalendar
            designers={workspace.designers}
            config={socialConfig}
            campaigns={campaigns}
            onOpenCampaign={openCampaign}
            projects={workspace.projects}
            workspaces={availableWorkspaces}
            bigRocks={bigRocks}
            onOpenProject={openProject}
            focusPostId={focusSocialPostId}
            onFocusHandled={() => setFocusSocialPostId(null)}
            createRequest={newPostRequest}
            onCreateHandled={() => setNewPostRequest(0)}
            exportRequest={exportRequest}
            onExportHandled={() => setExportRequest(0)}
            isAdmin={isAdmin}
          />
        ) : view === "events" ? (
          <EventsView
            events={events}
            campaigns={campaigns}
            designers={workspace.designers}
            projects={workspace.projects}
            workspaces={availableWorkspaces}
            bigRocks={bigRocks}
            onOpenProject={openProject}
            onOpenCampaign={openCampaign}
            onOpenEvent={openEvent}
            onSave={saveEvent}
            onDelete={deleteEvent}
            createRequest={newEventRequest}
            onCreateHandled={() => setNewEventRequest(0)}
            exportRequest={exportRequest}
            onExportHandled={() => setExportRequest(0)}
          />
        ) : view === "basecamp" ? (
          <BasecampView
            projects={workspace.projects}
            workspaces={availableWorkspaces}
            currentWorkspaceId={currentWorkspaceId}
            isAdmin={isAdmin}
            onOpenProject={openProject}
            onOpenSettings={() => setView("settings")}
          />
        ) : view === "campaigns" ? (
          <CampaignsView
            campaigns={campaigns}
            categories={socialConfig.categories}
            milestoneTypes={socialConfig.milestoneTypes}
            designers={workspace.designers}
            projects={workspace.projects}
            workspaces={availableWorkspaces}
            onOpenProject={openProject}
            socialPosts={socialPostsForUsage}
            onOpenSocialPost={openSocialPost}
            bigRocks={bigRocks}
            onSave={saveCampaign}
            onDelete={deleteCampaign}
            onOpenCampaign={openCampaign}
            currentDesignerId={currentDesigner.id}
            speakers={speakers}
            onSaveSpeaker={saveSpeaker}
            onDeleteSpeaker={deleteSpeaker}
            createRequest={newCampaignRequest}
            onCreateHandled={() => setNewCampaignRequest(0)}
            exportRequest={exportRequest}
            onExportHandled={() => setExportRequest(0)}
            viewRequest={campaignsViewRequest}
          />
        ) : view === "board" ? (
          <>
            {/* The Video team's inbox: requests from the Live event request
                form on SharePoint, to approve or decline, and the approved
                events still ahead. */}
            {currentWorkspaceId === LIVE_EVENT_REQUESTS_WORKSPACE_ID && (
              <LiveEventRequestsPanel
                requests={liveEventRequests}
                blackouts={liveEventBlackouts}
                intake={liveEventIntake}
                currentDesigner={currentDesigner}
                onUpdate={firestoreUpdateLiveEventRequest}
                onDelete={firestoreDeleteLiveEventRequest}
                onCreate={createLiveEventRequest}
                onSaveBlackout={saveLiveEventBlackout}
                onDeleteBlackout={deleteLiveEventBlackout}
                blackoutsError={liveEventBlackoutsError || undefined}
                onOpenForm={() => setLiveEventFormOpen(true)}
                initialOpenId={LAUNCH_REQUEST_ID}
                storageKey={`waypoint.board.${currentWorkspaceId}.liveEventRequestsCollapsed`}
              />
            )}

            {/* Campaigns any of this team's live projects are feeding. */}
            <CampaignsPanel
              campaigns={campaigns}
              projects={nonArchived}
              title={`${currentWorkspaceName} campaigns`}
              subject="this team"
              onOpenCampaign={openCampaign}
              onOpenProject={openProject}
              storageKey={`waypoint.board.${currentWorkspaceId}.campaignsCollapsed`}
            />

            {reviewProjects.length > 0 && (
              <section className="workspace-section review-section">
                <div className="section-head">
                  <h2>For review</h2>
                  <span className="muted small">
                    Waiting on your decision — open one to approve it or
                    send it back
                  </span>
                </div>
                <div className="workspace-grid">
                  {reviewProjects.map((p) => (
                    <ProjectCard
                      key={p.id}
                      project={p}
                      designers={workspace.designers}
                      campaigns={campaignsByProject.get(p.id)}
                      onClick={() => openProject(p.id)}
                      teamBadge={
                        p.workspaceId !== currentWorkspaceId
                          ? availableWorkspaces.find(
                              (w) => w.id === p.workspaceId,
                            )?.name
                          : undefined
                      }
                    />
                  ))}
                </div>
              </section>
            )}

            <section className={`team-section ${teamCollapsed ? "collapsed" : ""}`}>
              <div className="section-head">
                <div className="section-head-title">
                  <button
                    className="collapse-toggle"
                    onClick={() => setTeamCollapsed(!teamCollapsed)}
                    title={teamCollapsed ? "Show the team" : "Hide the team"}
                    aria-expanded={!teamCollapsed}
                  >
                    <span className={`collapse-icon ${teamCollapsed ? "" : "expanded"}`}>▶</span>
                  </button>
                  <h2>Team</h2>
                  {!teamCollapsed && (
                    <div className="view-seg" role="group" aria-label="Team layout">
                      <button
                        type="button"
                        aria-pressed={teamView === "columns"}
                        onClick={() => setTeamView("columns")}
                      >
                        Columns
                      </button>
                      <button
                        type="button"
                        aria-pressed={teamView === "calendar"}
                        onClick={() => setTeamView("calendar")}
                      >
                        Calendar
                      </button>
                    </div>
                  )}
                </div>
                <span className="muted small">
                  {teamCollapsed
                    ? `${otherDesigners.length} teammate${otherDesigners.length === 1 ? "" : "s"} · ${activeProjects.length} active project${activeProjects.length === 1 ? "" : "s"} · expand to reassign`
                    : teamView === "calendar"
                      ? "When the team's active projects and their open tasks fall due · click one to open it"
                      : "Everyone's active projects, on any board · drag a card to reassign it · drop one on your own column to claim it"}
                </span>
              </div>
              {!teamCollapsed && teamView === "calendar" && (
                <TeamCalendar
                  projects={teamProjects}
                  team={teamColumnDesigners}
                  designers={workspace.designers}
                  onOpenProject={openProject}
                />
              )}
              {!teamCollapsed && teamView === "columns" && (
              <div className="team-columns">
                {teamColumnDesigners.map((d) => {
                  const mine = d.id === sessionDesignerId;
                  const away = leaveStatus(
                    teamLeave,
                    d,
                    todayIso(),
                    holidayDaysFor(publicHolidays, d, workspace.hubs),
                  );
                  const projects = teamProjects
                    .filter((p) => p.assigneeIds.includes(d.id))
                    .sort(sortByPriorityThenDue);
                  return (
                    <div
                      key={d.id}
                      className={`team-column drop-target ${mine ? "mine" : ""} ${
                        away?.state === "away" ? "away" : ""
                      } ${dropOverColumn === d.id ? "drop-over" : ""}`}
                      {...dropHandlers(d.id)}
                    >
                      <header className="team-col-head">
                        <Avatar designer={d} />
                        <div>
                          <div className="team-col-name">
                            {d.name}
                            {mine && <span className="team-col-you">you</span>}
                          </div>
                          <div className="muted small">
                            {projects.length} project{projects.length === 1 ? "" : "s"}
                          </div>
                          {away && (
                            <div
                              className={`team-col-leave ${away.state}`}
                              title={
                                away.state === "away"
                                  ? away.reason === "holiday"
                                    ? `${away.holiday || "Public holiday"} where ${d.name} is, back ${formatLong(away.back)}`
                                    : `${d.name} is on leave until ${formatLong(away.until)}, back ${formatLong(away.back)}`
                                  : `${d.name} is on leave from ${formatLong(away.from)}${away.until !== away.from ? ` to ${formatLong(away.until)}` : ""}`
                              }
                            >
                              {away.state === "away"
                                ? `${away.reason === "holiday" ? "Public holiday" : "On leave"} · back ${formatShort(away.back)}`
                                : `Leave from ${formatShort(away.from)}`}
                            </div>
                          )}
                        </div>
                      </header>
                      <div className="team-col-cards">
                        {projects.length === 0 && (
                          <p className="muted small">No projects.</p>
                        )}
                        {projects.map((p) => (
                          <ProjectCard
                            key={p.id}
                            project={p}
                            designers={workspace.designers}
                            campaigns={campaignsByProject.get(p.id)}
                            teamBadge={otherBoardName(p)}
                            onClick={() => openProject(p.id)}
                            compact
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
                <div
                  className={`team-column drop-target ${
                    dropOverColumn === "__unassigned__" ? "drop-over" : ""
                  }`}
                  {...dropHandlers(null)}
                >
                  <header className="team-col-head">
                    <span className="dot-avatar" style={{ background: "#a3a6c2" }}>
                      ??
                    </span>
                    <div>
                      <div className="team-col-name">Unassigned</div>
                      <div className="muted small">
                        {unassigned.length} project{unassigned.length === 1 ? "" : "s"}
                      </div>
                    </div>
                  </header>
                  <div className="team-col-cards">
                    {unassigned.length === 0 && (
                      <p className="muted small">Drop here to unassign.</p>
                    )}
                    {unassigned.map((p) => (
                      <ProjectCard
                        key={p.id}
                        project={p}
                        designers={workspace.designers}
                        campaigns={campaignsByProject.get(p.id)}
                        onClick={() => openProject(p.id)}
                        compact
                      />
                    ))}
                  </div>
                </div>
              </div>
              )}
            </section>

            {planningProjects.length > 0 && (
              <section className="workspace-section planning-section">
                <div className="section-head">
                  <div className="section-head-title">
                    <button
                      className="collapse-toggle"
                      onClick={() => setPlanningExpanded(!planningExpanded)}
                      title={planningExpanded ? "Collapse" : "Expand"}
                    >
                      <span className={`collapse-icon ${planningExpanded ? "expanded" : ""}`}>&#9654;</span>
                    </button>
                    <h2>Planning</h2>
                  </div>
                  <span className="muted small">
                    {planningProjects.length} project
                    {planningProjects.length === 1 ? "" : "s"} not started &middot;
                    open one to move it to Active
                  </span>
                </div>
                {planningExpanded && (
                  <div className="workspace-grid workspace-grid-scrollable">
                    {planningProjects.map((p) => (
                      <ProjectCard
                        key={p.id}
                        project={p}
                        designers={workspace.designers}
                        campaigns={campaignsByProject.get(p.id)}
                        onClick={() => openProject(p.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {pausedProjects.length > 0 && (
              <section className="workspace-section paused-section">
                <div className="section-head">
                  <div className="section-head-title">
                    <button
                      className="collapse-toggle"
                      onClick={() => setPausedExpanded(!pausedExpanded)}
                      title={pausedExpanded ? "Collapse" : "Expand"}
                    >
                      <span className={`collapse-icon ${pausedExpanded ? "expanded" : ""}`}>▶</span>
                    </button>
                    <h2>On hold</h2>
                  </div>
                  <span className="muted small">
                    {pausedProjects.length} project
                    {pausedProjects.length === 1 ? "" : "s"} on hold · open one
                    to resume
                  </span>
                </div>
                {pausedExpanded && (
                  <div className="workspace-grid workspace-grid-scrollable">
                    {pausedProjects.map((p) => (
                      <ProjectCard
                        key={p.id}
                        project={p}
                        designers={workspace.designers}
                        campaigns={campaignsByProject.get(p.id)}
                        onClick={() => openProject(p.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {completedProjects.length > 0 && (
              <section className="workspace-section completed-section">
                <div className="section-head">
                  <div className="section-head-title">
                    <button
                      className="collapse-toggle"
                      onClick={() => setCompletedExpanded(!completedExpanded)}
                      title={completedExpanded ? "Collapse" : "Expand"}
                    >
                      <span className={`collapse-icon ${completedExpanded ? "expanded" : ""}`}>▶</span>
                    </button>
                    <h2>Completed</h2>
                  </div>
                  <span className="muted small">
                    {completedProjects.length} project
                    {completedProjects.length === 1 ? "" : "s"} done
                  </span>
                </div>
                {completedExpanded && (
                  <div className="workspace-grid workspace-grid-scrollable">
                    {completedProjects.map((p) => (
                      <ProjectCard
                        key={p.id}
                        project={p}
                        designers={workspace.designers}
                        campaigns={campaignsByProject.get(p.id)}
                        onClick={() => openProject(p.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {cancelledProjects.length > 0 && (
              <section className="workspace-section cancelled-section">
                <div className="section-head">
                  <div className="section-head-title">
                    <button
                      className="collapse-toggle"
                      onClick={() => setCancelledExpanded(!cancelledExpanded)}
                      title={cancelledExpanded ? "Collapse" : "Expand"}
                    >
                      <span className={`collapse-icon ${cancelledExpanded ? "expanded" : ""}`}>▶</span>
                    </button>
                    <h2>Cancelled</h2>
                  </div>
                  <span className="muted small">
                    {cancelledProjects.length} project
                    {cancelledProjects.length === 1 ? "" : "s"} stopped before completion
                  </span>
                </div>
                {cancelledExpanded && (
                  <div className="workspace-grid workspace-grid-scrollable">
                    {cancelledProjects.map((p) => (
                      <ProjectCard
                        key={p.id}
                        project={p}
                        designers={workspace.designers}
                        campaigns={campaignsByProject.get(p.id)}
                        onClick={() => openProject(p.id)}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        ) : null}
          </>
        )}
      </main>

      {creating && (
        <CreateProjectModal
          designers={workspace.designers}
          workspaces={availableWorkspaces}
          defaultWorkspaceId={currentWorkspaceId}
          contentTypeOptions={socialConfig.contentTypes}
          bigRocks={bigRocks}
          defaultAssigneeId={sessionDesignerId}
          initial={createInitial}
          onCancel={() => {
            setCreating(false);
            setCreateInitial(undefined);
          }}
          onCreate={createProject}
        />
      )}

      {/* Anyone without a location is asked for one on opening Waypoint.
          Not on Settings, where the same card is already on the page. */}
      {view !== "settings" && (
        <LocationPrompt
          key={currentDesigner.id}
          currentDesigner={currentDesigner}
          hubs={workspace.hubs}
          onSaveHub={firestoreSetHub}
          onUpdateDesignerHub={firestoreSetDesignerHub}
        />
      )}
      {manageRocksOpen && (
        <ManageBigRocksModal
          rocks={bigRocks}
          usage={bigRockUsage}
          onSave={firestoreSaveBigRocks}
          onClose={() => setManageRocksOpen(false)}
        />
      )}

      {/* Always mounted, so the conversation survives closing the panel. */}
      <AssistantPanel
        open={assistantOpen}
        onOpen={() => {
          setAssistantOpen(true);
          setNavOpen(false);
        }}
        data={{
          me: currentDesigner,
          designers: workspace.designers,
          workspaces: availableWorkspaces,
          projects: workspace.projects,
          campaigns,
          events,
          socialPosts: socialPostsForUsage,
          bigRocks,
          page: assistantPage,
          milestoneTypes: socialConfig.milestoneTypes,
          socialCategories: socialConfig.categories.map((c) => c.label),
          contentTypes: socialConfig.contentTypes,
        }}
        onApplyAction={applyAssistantAction}
        connection={assistantConnection}
        canConfigure={isAdmin}
        onSaveConnection={(c) => saveAssistantConnection(c, currentDesigner.id)}
        onRemoveConnection={removeAssistantConnection}
        onClose={() => setAssistantOpen(false)}
      />

      {notificationsOpen && (
        <NotificationsPanel
          notifications={myNotifications}
          projects={workspace.projects}
          onClose={() => setNotificationsOpen(false)}
          onOpenProject={(projectId, notificationId) => {
            deleteNotification(notificationId);
            openProject(projectId);
            setNotificationsOpen(false);
          }}
          onClearAll={clearAllNotifications}
          emailAlertsOn={currentDesigner.emailAlerts !== false}
          emailAddress={currentDesigner.email}
          onSetEmailAlerts={(on) =>
            firestoreSetDesignerEmailAlerts(currentDesigner.id, on)
          }
        />
      )}

      {newWebinarOpen && (
        <NewWebinarModal
          designers={workspace.designers}
          currentDesignerId={currentDesigner.id}
          series={allSeries(campaigns)}
          onCancel={() => setNewWebinarOpen(false)}
          onCreate={(c) => {
            saveCampaign(c);
            setNewWebinarOpen(false);
            openItem("campaign", c.id, "brief");
          }}
        />
      )}
      {newMajorEventOpen && (
        <NewMajorEventModal
          designers={workspace.designers}
          currentDesignerId={currentDesigner.id}
          onCancel={() => setNewMajorEventOpen(false)}
          onCreate={(e) => {
            saveEvent(e);
            setNewMajorEventOpen(false);
            openItem("event", e.id, "brief");
          }}
        />
      )}

      {liveEventFormOpen && (
        <LiveEventFormModal
          intake={liveEventIntake}
          onSaveIntake={saveLiveEventIntake}
          onDeleteRequest={firestoreDeleteLiveEventRequest}
          onClose={() => setLiveEventFormOpen(false)}
        />
      )}

      {activityGuideOpen && (
        <SharePointGuideModal
          fileName={ACTIVITY_PAGE_FILE_NAME}
          initialUrl={activityShare.sharePointUrl}
          subject="marketing activity page"
          onDownload={() => {
            // Mint the token on the first download and publish before the
            // file goes out, so the page has something to fetch.
            const token = activityShare.shareToken ?? newShareToken();
            const data = activityPageData(campaigns, events, socialPostsForUsage, workspace.designers);
            if (!activityShare.shareToken) {
              setActivityShare((cur) => ({ ...cur, shareToken: token }));
              firestoreSetActivityShare({ shareToken: token }).catch(writeError);
            }
            publishActivityPage(token, campaigns, events, socialPostsForUsage, workspace.designers).catch(writeError);
            downloadActivityPage(token, data);
          }}
          onSave={(url) => {
            firestoreSetActivityShare({ sharePointUrl: url }).catch(writeError);
            setActivityGuideOpen(false);
          }}
          onCancel={() => setActivityGuideOpen(false)}
        />
      )}

      {tourOpen && tour && (
        <HelpTour key={tourKey} title={tour.title} steps={tour.steps} onClose={() => setTourOpen(false)} />
      )}

      {activeTheme && (
        <SeasonalDecor key={activeTheme} theme={activeTheme} intro={introTheme === activeTheme} />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.message}</span>
          {toast.undo && (
            <button className="toast-undo" onClick={toast.undo}>
              Undo
            </button>
          )}
          <button
            className="toast-close"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
    </div>
    </ProjectCardActionsContext.Provider>
    </ActivityPortalContext.Provider>
  );
}

// The Help button beside + New: opens the guided tour of the page on screen.
function HelpButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn btn-secondary help-btn" onClick={onClick} title="How to use this page">
      <Icon name="lightbulb" size={16} /> Help
    </button>
  );
}
