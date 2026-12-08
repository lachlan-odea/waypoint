import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AccessRequest,
  BigRock,
  Designer,
  Hub,
  PublicHoliday,
  SocialConfig,
  Suggestion,
  Workspace,
} from "../types";
import { AccessRequestsModal } from "./AccessRequestsModal";
import { ManagePublicHolidaysModal, type PublicHolidayDraft } from "./ManagePublicHolidaysModal";
import { todayIso } from "../dates";
import { changePassword } from "../firebase";
import { Avatar } from "./Avatar";
import { ManageSocialModal } from "./ManageSocialModal";
import { ManageBigRocksModal } from "./ManageBigRocksModal";
import { SuggestFeatureModal } from "./SuggestFeatureModal";
import { SuggestionsReviewModal } from "./SuggestionsReviewModal";
import { isOpenSuggestion } from "../suggestions";
import { APP_BUILT_AT, versionLabel } from "../version";
import {
  DEFAULT_WORK_END_HOUR,
  DEFAULT_WORK_START_HOUR,
  hubClock,
  isValidTimeZone,
  isWithinWorkHours,
  localTimeZone,
  showsInSidebar,
  sortHubsByOffset,
  supportedTimeZones,
  timeZoneOffsetLabel,
} from "../timezones";
import { Icon, type IconName } from "./Icon";
import { workspaceIcon } from "../workspaceIcon";
import { MyLocationSection } from "./MyLocationSection";
import { countryName, countryOptions, hubCity, hubName, hubPlace } from "../countries";
import {
  ALLOWED_EMAIL_DOMAIN,
  MIN_PASSWORD_LENGTH,
  OUTLOOK_ADDIN_MANIFEST_URL,
  OUTLOOK_ADDIN_STORE_URL,
  SOCIAL_CHANNELS,
} from "../constants";
import { IntegrationsSettingsSection } from "./IntegrationsSettingsSection";
import { UserImportPanel } from "./UserImportPanel";
import { usersCsv, type UserDirectory } from "../userImportExport";
import { downloadCsv } from "../csvExport";
import { WorkflowsSettingsSection } from "./WorkflowsSettingsSection";
import { SEASONAL_THEMES, seasonalTheme, type SeasonalThemeId } from "../seasonalThemes";

// What adding someone from Manage users did, so the modal can say so: an
// account was made for them (and whether the welcome email went), or it
// was a profile with no account, for someone who isn't on Waypoint yet.
// `id` is the new profile's id, so an import can go on to give them roles
// and teams.
export type CreateUserResult = { id: string; account: boolean; emailed: boolean };

type Props = {
  currentDesigner: Designer;
  // Whether the current user is an admin. Gates the admin cards: users,
  // access requests, the connected services, locations.
  isAdmin: boolean;
  // Whether they are a super user (admins included). Gates the three
  // shared-setup cards — Types & tags, Workflows and Big Rocks — and with
  // them the whole Shared setup group.
  isSuperUser: boolean;
  designers: Designer[];
  // Designers currently holding each role, for the chips in Manage users.
  // `admins` includes the ADMIN_EMAILS bootstrap; `superUsers` is the flag
  // alone, since an admin is shown as an admin.
  admins: Designer[];
  superUsers: Designer[];
  // Designers currently marked as reviewers — used to render their state
  // in the Reviewers section.
  reviewers: Designer[];
  workspaces: Workspace[];
  // Configured office locations. Everyone reads them; only admins can
  // change them.
  hubs: Hub[];
  // Social calendar categories + company hashtags, and how many posts carry
  // each category label. Super users edit them from here.
  socialConfig: SocialConfig;
  socialCategoryUsage: Map<string, number>;
  onSaveSocialConfig: (config: SocialConfig) => Promise<void>;
  onRelabelSocialCategory: (oldLabel: string, newLabel: string) => Promise<number>;
  // The Big Rocks, how many projects and campaigns carry each, and the
  // batch save behind the editor. Super users edit them from here.
  bigRocks: BigRock[];
  bigRockUsage: Map<string, number>;
  // Suggestions sent from this window (everyone) and reviewed here
  // (admins). The list is empty for anyone who isn't an admin.
  suggestions: Suggestion[];
  onCreateSuggestion: (suggestion: Omit<Suggestion, "id">) => Promise<void>;
  onUpdateSuggestion: (id: string, patch: Partial<Omit<Suggestion, "id">>) => Promise<void>;
  onDeleteSuggestion: (id: string) => Promise<void>;
  // Requests to join Waypoint. Deciding needs the stored admin flag,
  // which is what Firestore rules check (a bootstrap-email admin without
  // it can't), so it's passed separately from isAdmin.
  canDecideAccess: boolean;
  accessRequests: AccessRequest[];
  onApproveAccessRequest: (request: AccessRequest, linkProfileId?: string) => Promise<void>;
  onDeclineAccessRequest: (id: string) => Promise<void>;
  onDeleteAccessRequest: (id: string) => Promise<void>;
  onSaveBigRocks: (rocks: BigRock[], removedIds: string[]) => Promise<void>;
  darkMode: boolean;
  onDarkModeChange: (enabled: boolean) => void;
  textSize: "small" | "default" | "large";
  onTextSizeChange: (size: "small" | "default" | "large") => void;
  // Seasonal themes (src/seasonalThemes.ts). Admins allow them or not for
  // everyone; the theme someone has on is their own, and shows under
  // Display only while it's on, so the search phrase stays a surprise.
  themesEnabled: boolean;
  onThemesEnabledChange: (enabled: boolean) => Promise<void>;
  activeTheme: SeasonalThemeId | null;
  onThemeChange: (theme: SeasonalThemeId | null) => void;
  onUpdateWorkspaceMembers: (
    workspaceId: string,
    memberIds: string[],
  ) => Promise<void>;
  // Adds a team board (admins, from the Team boards card).
  onCreateWorkspace: (name: string, icon: IconName) => Promise<void>;
  onUpdatePhotoUrl: (url: string) => Promise<void>;
  onUpdateDesignerRoles: (
    designerId: string,
    roles: { isAdmin: boolean; isSuperUser: boolean },
  ) => Promise<void>;
  onRenameDesigner: (designerId: string, name: string) => Promise<void>;
  onUpdateDesignerReviewer: (
    designerId: string,
    isReviewer: boolean,
  ) => Promise<void>;
  onCreateDesigner: (name: string, email?: string, password?: string) => Promise<CreateUserResult>;
  onDeleteDesigner: (designerId: string) => Promise<void>;
  onSaveHub: (hub: Hub) => Promise<void>;
  onDeleteHub: (hubId: string) => Promise<void>;
  onUpdateDesignerHub: (designerId: string, hubId: string) => Promise<void>;
  // Public holidays by country or location. Everyone's calendar reads
  // them; admins add and remove them from here.
  publicHolidays: PublicHoliday[];
  onAddPublicHoliday: (draft: PublicHolidayDraft) => Promise<void>;
  onDeletePublicHoliday: (id: string) => Promise<void>;
};

function friendlyError(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code: string }).code;
    switch (code) {
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return "Current password is incorrect.";
      case "auth/weak-password":
        return "New password needs to be at least 6 characters.";
      case "auth/requires-recent-login":
        return "Please sign out and back in, then try again.";
    }
  }
  return err instanceof Error ? err.message : String(err);
}

// Settings is a full page (App's "settings" view) rather than a modal: it
// grew past what a dialog holds comfortably. Personal settings come first,
// then the shared-setup cards. Which of those show depends on the role:
// super users get Types & tags, Workflows and Big Rocks, admins get those
// and the rest. The managers it launches (users, access requests, types &
// tags…) are still modals over the page.
export function SettingsPage({
  currentDesigner,
  isAdmin,
  isSuperUser,
  designers,
  admins,
  superUsers,
  reviewers,
  workspaces,
  hubs,
  socialConfig,
  socialCategoryUsage,
  onSaveSocialConfig,
  onRelabelSocialCategory,
  bigRocks,
  bigRockUsage,
  suggestions,
  onCreateSuggestion,
  onUpdateSuggestion,
  onDeleteSuggestion,
  canDecideAccess,
  accessRequests,
  onApproveAccessRequest,
  onDeclineAccessRequest,
  onDeleteAccessRequest,
  onSaveBigRocks,
  darkMode,
  onDarkModeChange,
  textSize,
  onTextSizeChange,
  themesEnabled,
  onThemesEnabledChange,
  activeTheme,
  onThemeChange,
  onUpdateWorkspaceMembers,
  onCreateWorkspace,
  onUpdatePhotoUrl,
  onUpdateDesignerRoles,
  onRenameDesigner,
  onUpdateDesignerReviewer,
  onCreateDesigner,
  onDeleteDesigner,
  onSaveHub,
  onDeleteHub,
  onUpdateDesignerHub,
  publicHolidays,
  onAddPublicHoliday,
  onDeletePublicHoliday,
}: Props) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manageUsersOpen, setManageUsersOpen] = useState(false);
  const [manageHubsOpen, setManageHubsOpen] = useState(false);
  const [manageHolidaysOpen, setManageHolidaysOpen] = useState(false);
  const [manageSocialOpen, setManageSocialOpen] = useState(false);
  const [manageRocksOpen, setManageRocksOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [reviewSuggestionsOpen, setReviewSuggestionsOpen] = useState(false);
  const [accessRequestsOpen, setAccessRequestsOpen] = useState(false);
  const openSuggestions = suggestions.filter(isOpenSuggestion).length;
  const waitingRequests = accessRequests.filter((r) => r.status === "pending").length;
  const [themesBusy, setThemesBusy] = useState(false);
  const [themesError, setThemesError] = useState<string | null>(null);
  const activeThemeInfo = seasonalTheme(activeTheme);

  async function saveThemesEnabled(enabled: boolean) {
    setThemesError(null);
    setThemesBusy(true);
    try {
      await onThemesEnabledChange(enabled);
    } catch (err) {
      console.error(err);
      setThemesError(`Couldn't save: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setThemesBusy(false);
    }
  }

  async function savePassword() {
    setError(null);
    if (nextPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (nextPassword !== confirmPassword) {
      setError("New password and confirmation don't match.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, nextPassword);
      setCurrentPassword("");
      setNextPassword("");
      setConfirmPassword("");
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      console.error(err);
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-page">
      <section className="settings-group-page" aria-labelledby="settings-you">
        <h2 id="settings-you" className="settings-group-title">Your account</h2>
        <div className="settings-cards">
          <section className="modal-section">
            <h3>Account</h3>
            <p className="muted small">
              Signed in as <strong>{currentDesigner.name}</strong>
              {currentDesigner.email ? ` · ${currentDesigner.email}` : ""}
            </p>
          </section>

          <MyLocationSection
            currentDesigner={currentDesigner}
            hubs={hubs}
            onSaveHub={onSaveHub}
            onUpdateDesignerHub={onUpdateDesignerHub}
          />

          <ProfilePhotoSection
            currentDesigner={currentDesigner}
            onSave={onUpdatePhotoUrl}
          />

          <section className="modal-section">
            <h3>Display</h3>
            <div className="preference-group">
              <label className="preference-label">Theme</label>
              <div className="theme-row">
                <button
                  className={`theme-btn ${!darkMode ? "on" : ""}`}
                  onClick={() => onDarkModeChange(false)}
                  title="Light mode"
                >
                  Light
                </button>
                <button
                  className={`theme-btn ${darkMode ? "on" : ""}`}
                  onClick={() => onDarkModeChange(true)}
                  title="Dark mode"
                >
                  Dark
                </button>
              </div>
            </div>
            <div className="preference-group">
              <label className="preference-label">Text size</label>
              <div className="size-row">
                <button
                  className={`size-btn s1 ${textSize === "small" ? "on" : ""}`}
                  onClick={() => onTextSizeChange("small")}
                  title="Small"
                >
                  A
                </button>
                <button
                  className={`size-btn s2 ${textSize === "default" ? "on" : ""}`}
                  onClick={() => onTextSizeChange("default")}
                  title="Default"
                >
                  A
                </button>
                <button
                  className={`size-btn s3 ${textSize === "large" ? "on" : ""}`}
                  onClick={() => onTextSizeChange("large")}
                  title="Large"
                >
                  A
                </button>
              </div>
            </div>
            {activeThemeInfo && (
              <div className="preference-group">
                <label className="preference-label">Seasonal theme</label>
                <div className="seasonal-row">
                  <span>
                    {activeThemeInfo.emoji} {activeThemeInfo.label}
                  </span>
                  <button className="btn btn-secondary" onClick={() => onThemeChange(null)}>
                    Turn off
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="modal-section">
            <h3>Change password</h3>
            <label className="field">
              <span>Current password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setError(null);
                }}
                disabled={busy}
              />
            </label>
            <label className="field">
              <span>New password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={nextPassword}
                onChange={(e) => {
                  setNextPassword(e.target.value);
                  setError(null);
                }}
                disabled={busy}
              />
            </label>
            <label className="field">
              <span>Confirm new password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && !busy && savePassword()}
                disabled={busy}
              />
            </label>
            {error && <p className="login-error">{error}</p>}
            <div className="section-actions">
              {saved && <span className="muted small">Password updated</span>}
              <button className="primary" onClick={savePassword} disabled={busy}>
                {busy ? "Saving…" : "Save password"}
              </button>
            </div>
          </section>

          <OutlookAddInSection />

          <section className="modal-section">
            <h3>Suggest a feature</h3>
            <p className="muted small">
              Got an idea for Waypoint, something that could work better, or a bug
              to report? Send it to the people who build it. Your name and the
              version you're on go with it.
            </p>
            {isAdmin && (
              <p className="muted small">
                {suggestions.length === 0
                  ? "Nobody has sent a suggestion yet."
                  : openSuggestions === 0
                    ? `${suggestions.length} sent, all decided.`
                    : `${openSuggestions} open of ${suggestions.length} sent.`}
              </p>
            )}
            <div className="section-actions">
              {isAdmin && (
                <button
                  className="btn btn-secondary"
                  onClick={() => setReviewSuggestionsOpen(true)}
                >
                  Review suggestions{openSuggestions > 0 ? ` (${openSuggestions})` : ""} →
                </button>
              )}
              <button className="primary" onClick={() => setSuggestOpen(true)}>
                <Icon name="lightbulb" size={14} /> Suggest a feature
              </button>
            </div>
          </section>
        </div>
      </section>

      {/* Shared setup. Super users get the three lists everyone's pickers
          and automations run on; admins get those and the rest. */}
      {isSuperUser && (
        <section className="settings-group-page" aria-labelledby="settings-admin">
          <h2 id="settings-admin" className="settings-group-title">Shared setup</h2>
          <p className="muted small settings-group-sub">
            {isAdmin
              ? "Set-up shared by everyone on Waypoint. Only admins see all of this."
              : "The shared lists everyone's pickers and workflows run on. Only super users and admins see this."}
          </p>
          <div className="settings-cards">
            {isAdmin && (
            <section className="modal-section">
              <h3>Manage users</h3>
              <p className="muted small">
                Set roles (Admin / Super user / Reviewer) and team membership
                for every designer on the platform. Opens in a dedicated
                window.
              </p>
              <div className="section-actions">
                <button
                  className="primary"
                  onClick={() => setManageUsersOpen(true)}
                >
                  Manage users →
                </button>
              </div>
            </section>
            )}

            {isAdmin && (
              <TeamBoardsSection workspaces={workspaces} onCreate={onCreateWorkspace} />
            )}

            {isAdmin && (
            <section className="modal-section">
              <h3>Access requests</h3>
              <p className="muted small">
                {!canDecideAccess
                  ? "Deciding requests needs the Admin flag on your own profile. Turn it on in Manage users."
                  : waitingRequests === 0
                    ? "Nobody is waiting to join Waypoint."
                    : `${waitingRequests} ${waitingRequests === 1 ? "person is" : "people are"} waiting to join Waypoint.`}
              </p>
              {canDecideAccess && (
                <div className="section-actions">
                  <button
                    className={waitingRequests > 0 ? "btn btn-primary" : "btn btn-secondary"}
                    onClick={() => setAccessRequestsOpen(true)}
                  >
                    Review requests{waitingRequests > 0 ? ` (${waitingRequests})` : ""} →
                  </button>
                </div>
              )}
            </section>
            )}

            <section className="modal-section">
              <h3>Types &amp; tags</h3>
              <p className="muted small">
                The shared lists behind the pickers. Opens in a dedicated
                window.
              </p>
              <ul className="types-summary">
                {[
                  ["Category types", socialConfig.categories.length],
                  ["Company hashtags", socialConfig.hashtags.length],
                  ["Milestone types", socialConfig.milestoneTypes?.length ?? 0],
                  ["Content types", socialConfig.contentTypes?.length ?? 0],
                ].map(([label, n]) => (
                  <li key={label}>
                    <strong>{n}</strong> {label}
                  </li>
                ))}
              </ul>
              <div className="section-actions">
                <button
                  className="primary"
                  onClick={() => setManageSocialOpen(true)}
                >
                  Manage types &amp; tags →
                </button>
              </div>
            </section>

            <WorkflowsSettingsSection designers={designers} workspaces={workspaces} socialConfig={socialConfig} />

            {isAdmin && <IntegrationsSettingsSection channels={[...SOCIAL_CHANNELS]} />}

            <section className="modal-section">
              <h3>Big Rocks</h3>
              <p className="muted small">
                The few things the team is working towards. Campaigns and
                projects are tagged with the rock they serve, and the Big Rocks
                page reports what has been done for each. Opens in a dedicated
                window.
              </p>
              {bigRocks.length > 0 && (
                <div className="hub-summary">
                  {bigRocks.map((r) => (
                    <span key={r.id} className="hub-summary-item rock-tag">
                      <i className="rock-dot" style={{ background: r.color }} aria-hidden="true" />
                      {r.name}
                      {r.retired ? " · retired" : ""}
                    </span>
                  ))}
                </div>
              )}
              <div className="section-actions">
                <button
                  className="primary"
                  onClick={() => setManageRocksOpen(true)}
                >
                  Manage Big Rocks →
                </button>
              </div>
            </section>

            {isAdmin && (
            <section className="modal-section">
              <h3>Locations &amp; time zones</h3>
              <p className="muted small">
                Locations are shared. Everyone sets their own under Your
                location, as a city and country; here you choose which ones
                have a live clock in every teammate's sidebar, and can rename
                one, give it its country, fix its time zone or remove it.
                Opens in a dedicated window.
              </p>
              {hubs.length > 0 && (
                <div className="hub-summary">
                  {/* Same east-to-west order as the sidebar clocks. The
                      editable table below stays alphabetical — that one is
                      for finding a location, not reading the time. */}
                  {sortHubsByOffset(hubs.filter(showsInSidebar)).map((h) => (
                    <span key={h.id} className="hub-summary-item" title={h.countryCode ? countryName(h.countryCode) : "No country set"}>
                      <strong>{h.name}</strong> {hubClock(h)}
                    </span>
                  ))}
                  {hubs.some((h) => !showsInSidebar(h)) && (
                    <span className="hub-summary-item hub-summary-more">
                      {(() => {
                        const n = hubs.filter((h) => !showsInSidebar(h)).length;
                        return `${n} more not in the sidebar`;
                      })()}
                    </span>
                  )}
                </div>
              )}
              <div className="section-actions">
                <button
                  className="primary"
                  onClick={() => setManageHubsOpen(true)}
                >
                  Manage locations →
                </button>
              </div>
            </section>
            )}

            {isAdmin && (
            <section className="modal-section">
              <h3>Themes</h3>
              <p className="muted small">
                Seasonal themes are a bit of fun hidden in the search at the
                top of every page. Each person turns one on for themselves,
                and off again the same way or under Display.
              </p>
              <label className="soc-check">
                <input
                  type="checkbox"
                  checked={themesEnabled}
                  disabled={themesBusy}
                  onChange={(e) => saveThemesEnabled(e.target.checked)}
                />
                <span>
                  Allow seasonal themes
                  <span className="soc-check-hint">
                    While this is off the searches below do nothing, and
                    anyone with a theme on sees the normal look.
                  </span>
                </span>
              </label>
              <ul className="seasonal-phrases muted small">
                {SEASONAL_THEMES.map((t) => (
                  <li key={t.id}>
                    {t.emoji} <strong>{t.phrase}</strong> · {t.label}
                  </li>
                ))}
              </ul>
              {themesError && <p className="login-error">{themesError}</p>}
            </section>
            )}

            {isAdmin && (
            <section className="modal-section">
              <h3>Public holidays</h3>
              <p className="muted small">
                Days off by country, or by location for a state holiday.
                Everyone in a location a holiday covers shows as away that
                day, on the Executive calendar and their team board. Opens
                in a dedicated window.
              </p>
              {(() => {
                const today = todayIso();
                const next = publicHolidays
                  .filter((h) => h.date >= today)
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .slice(0, 4);
                return next.length > 0 ? (
                  <div className="hub-summary">
                    {next.map((h) => (
                      <span key={h.id} className="hub-summary-item" title={countryName(h.countryCode)}>
                        <strong>{h.name}</strong> {h.countryCode} ·{" "}
                        {new Date(`${h.date}T00:00:00`).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="muted small">No upcoming public holidays have been added.</p>
                );
              })()}
              <div className="section-actions">
                <button className="primary" onClick={() => setManageHolidaysOpen(true)}>
                  Manage public holidays →
                </button>
              </div>
            </section>
            )}
          </div>
        </section>
      )}

      <p
        className="muted small settings-version"
        title={`Built ${new Date(APP_BUILT_AT).toLocaleString()}`}
      >
        {versionLabel()}
      </p>

      {manageUsersOpen && (
        <ManageUsersModal
          designers={designers}
          admins={admins}
          superUsers={superUsers}
          reviewers={reviewers}
          workspaces={workspaces}
          hubs={hubs}
          currentDesignerId={currentDesigner.id}
          onUpdateDesignerRoles={onUpdateDesignerRoles}
          onRenameDesigner={onRenameDesigner}
          onUpdateDesignerReviewer={onUpdateDesignerReviewer}
          onUpdateWorkspaceMembers={onUpdateWorkspaceMembers}
          onUpdateDesignerHub={onUpdateDesignerHub}
          onCreateDesigner={onCreateDesigner}
          onDeleteDesigner={onDeleteDesigner}
          onClose={() => setManageUsersOpen(false)}
        />
      )}

      {accessRequestsOpen && (
        <AccessRequestsModal
          requests={accessRequests}
          designers={designers}
          onApprove={onApproveAccessRequest}
          onDecline={onDeclineAccessRequest}
          onDelete={onDeleteAccessRequest}
          onClose={() => setAccessRequestsOpen(false)}
        />
      )}

      {manageHolidaysOpen && (
        <ManagePublicHolidaysModal
          holidays={publicHolidays}
          hubs={hubs}
          designers={designers}
          onAdd={onAddPublicHoliday}
          onDelete={onDeletePublicHoliday}
          onClose={() => setManageHolidaysOpen(false)}
        />
      )}

      {manageHubsOpen && (
        <ManageHubsModal
          hubs={hubs}
          designers={designers}
          onSaveHub={onSaveHub}
          onDeleteHub={onDeleteHub}
          onClose={() => setManageHubsOpen(false)}
        />
      )}

      {manageRocksOpen && (
        <ManageBigRocksModal
          rocks={bigRocks}
          usage={bigRockUsage}
          onSave={onSaveBigRocks}
          onClose={() => setManageRocksOpen(false)}
        />
      )}

      {suggestOpen && (
        <SuggestFeatureModal
          currentDesigner={currentDesigner}
          onSubmit={onCreateSuggestion}
          onClose={() => setSuggestOpen(false)}
        />
      )}

      {reviewSuggestionsOpen && (
        <SuggestionsReviewModal
          suggestions={suggestions}
          onUpdate={onUpdateSuggestion}
          onDelete={onDeleteSuggestion}
          onClose={() => setReviewSuggestionsOpen(false)}
        />
      )}

      {manageSocialOpen && (
        <ManageSocialModal
          config={socialConfig}
          categoryUsage={socialCategoryUsage}
          onSave={onSaveSocialConfig}
          onRelabelCategory={onRelabelSocialCategory}
          onClose={() => setManageSocialOpen(false)}
        />
      )}
    </div>
  );
}

// Icons offered for a new team board: the ones in the set that read as a
// kind of work. The folder is the default, as it is for a board with none.
const TEAM_ICON_CHOICES: IconName[] = [
  "folder",
  "edit",
  "rocket",
  "message-chat",
  "ticket",
  "clapperboard",
  "video-camera",
  "globe",
  "browser",
  "laptop-code",
  "group-user-people",
  "handshake",
  "lightbulb",
  "target",
  "trophy",
  "book",
  "tag",
  "store",
  "box-package",
  "truck",
  "plane",
  "calendar",
  "graph-chart",
  "dollar-sign",
  "email",
  "printer",
  "leaf",
  "heart",
];

const TEAM_NAME_MAX = 40;

type TeamBoardsSectionProps = {
  workspaces: Workspace[];
  onCreate: (name: string, icon: IconName) => Promise<void>;
};

// Admin card listing the team boards, with an inline form to add one. A
// new board shows up in everyone's sidebar straight away and starts open
// to everyone; its members are chosen in Manage users like any other's.
function TeamBoardsSection({ workspaces, onCreate }: TeamBoardsSectionProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<IconName>("folder");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function cancel() {
    setAdding(false);
    setName("");
    setIcon("folder");
    setError(null);
  }

  async function submit() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    if (workspaces.some((w) => w.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setError(`There's already a team board called "${trimmed}".`);
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await onCreate(trimmed, icon);
      setNote(
        `${trimmed} is in the sidebar under Teams. It's open to everyone until you choose its members in Manage users.`,
      );
      setAdding(false);
      setName("");
      setIcon("folder");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="modal-section">
      <h3>Team boards</h3>
      <p className="muted small">
        Each team has a board in the sidebar for its projects. Add one here;
        choose who is on it in Manage users.
      </p>
      <div className="hub-summary">
        {workspaces.map((w) => (
          <span key={w.id} className="hub-summary-item team-board-chip">
            <Icon name={workspaceIcon(w)} size={14} />
            <strong>{w.name}</strong>
            {w.memberIds?.length
              ? `${w.memberIds.length} ${w.memberIds.length === 1 ? "member" : "members"}`
              : "Open to everyone"}
          </span>
        ))}
      </div>
      {adding && (
        <div className="team-board-add">
          <label className="field">
            <span>Team name</span>
            <input
              autoFocus
              type="text"
              placeholder="e.g. Product marketing"
              maxLength={TEAM_NAME_MAX}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
                if (e.key === "Escape") cancel();
              }}
              disabled={busy}
            />
          </label>
          <div className="preference-group">
            <span className="preference-label" id="team-board-icon-label">Sidebar icon</span>
            <div className="team-icon-picker" role="radiogroup" aria-labelledby="team-board-icon-label">
              {TEAM_ICON_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={icon === choice}
                  aria-label={choice.replace(/-/g, " ")}
                  title={choice.replace(/-/g, " ")}
                  className={`team-icon-btn ${icon === choice ? "on" : ""}`}
                  onClick={() => setIcon(choice)}
                  disabled={busy}
                >
                  <Icon name={choice} size={16} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {error && <p className="login-error">{error}</p>}
      {note && !adding && (
        <p className="muted small" role="status">
          {note}
        </p>
      )}
      <div className="section-actions">
        {adding ? (
          <>
            <button className="btn btn-secondary" onClick={cancel} disabled={busy}>
              Cancel
            </button>
            <button className="primary" onClick={submit} disabled={!name.trim() || busy}>
              {busy ? "Adding…" : "Add team board"}
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => setAdding(true)}>
            + New team board
          </button>
        )}
      </div>
    </section>
  );
}

type HubRowProps = {
  hub: Hub;
  zones: string[];
  assignedCount: number;
  busy: boolean;
  deleting: boolean;
  onPatch: (patch: Partial<Hub>) => Promise<void> | void;
  onDelete: () => void;
};

function clampHour(value: string): number {
  return Math.min(23, Math.max(0, Number(value) || 0));
}

// One editable location. The free-text and numeric fields keep a local draft
// and only write on blur or Enter — writing per keystroke would hammer a
// collection every client subscribes to, and because the input's value comes
// back from that live snapshot, the round-trip would fight the cursor
// mid-word. The zone dropdown commits immediately: it's a single discrete
// choice, so there's nothing to interrupt.
function HubRow({
  hub,
  zones,
  assignedCount,
  busy,
  deleting,
  onPatch,
  onDelete,
}: HubRowProps) {
  const [name, setName] = useState(hub.name);
  const [start, setStart] = useState(
    String(hub.workStartHour ?? DEFAULT_WORK_START_HOUR),
  );
  const [end, setEnd] = useState(
    String(hub.workEndHour ?? DEFAULT_WORK_END_HOUR),
  );

  function commitName() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(hub.name);
      return;
    }
    // The name leads with the city ("Sydney, AU"): keep the two in step.
    if (trimmed !== hub.name) {
      void onPatch({ name: trimmed, city: hubCity({ name: trimmed }) });
    }
  }

  function commitHours() {
    const nextStart = clampHour(start);
    const nextEnd = clampHour(end);
    setStart(String(nextStart));
    setEnd(String(nextEnd));
    if (
      nextStart !== (hub.workStartHour ?? DEFAULT_WORK_START_HOUR) ||
      nextEnd !== (hub.workEndHour ?? DEFAULT_WORK_END_HOUR)
    ) {
      void onPatch({ workStartHour: nextStart, workEndHour: nextEnd });
    }
  }

  // A zone saved from another browser may not be in this one's enumerated
  // list; keep it selectable so editing anything else can't silently rewrite
  // the zone to the first option.
  const zoneOptions = zones.includes(hub.timeZone)
    ? zones
    : [hub.timeZone, ...zones];

  return (
    <div className="manage-hub-row">
      <div className="manage-hub-main">
        <input
          className="manage-hub-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setName(hub.name);
          }}
          disabled={busy}
          aria-label={`Name for ${hub.name}`}
        />
        <select
          className="manage-hub-country"
          value={hub.countryCode ?? ""}
          onChange={(e) => {
            // Choosing the country names the location the way new ones
            // are, "Sydney, AU"; a name someone has written themselves
            // (anything but the city, with or without a code) is kept.
            const code = e.target.value;
            const city = hubCity(hub);
            const standard =
              hub.name === city ||
              (hub.countryCode ? hub.name === hubName(city, hub.countryCode) : false);
            const nextName = standard ? (code ? hubName(city, code) : city) : hub.name;
            setName(nextName);
            void onPatch({ countryCode: code, city, name: nextName });
          }}
          disabled={busy}
          aria-label={`Country for ${hub.name}`}
        >
          <option value="">Country…</option>
          {countryOptions().map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={hub.timeZone}
          onChange={(e) => void onPatch({ timeZone: e.target.value })}
          disabled={busy}
          aria-label={`Time zone for ${hub.name}`}
        >
          {zoneOptions.map((z) => (
            <option key={z} value={z}>
              {z} {timeZoneOffsetLabel(z)}
            </option>
          ))}
        </select>
      </div>
      <div className="manage-hub-hours">
        <span className="manage-user-chip-label">Working</span>
        <input
          type="number"
          min={0}
          max={23}
          value={start}
          onChange={(e) => setStart(e.target.value)}
          onBlur={commitHours}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          disabled={busy}
          aria-label={`Work start hour for ${hub.name}`}
        />
        <span className="muted small">to</span>
        <input
          type="number"
          min={0}
          max={23}
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          onBlur={commitHours}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          disabled={busy}
          aria-label={`Work end hour for ${hub.name}`}
        />
      </div>
      <label
        className="manage-hub-sidebar"
        title={
          showsInSidebar(hub)
            ? `${hub.name} has a clock in everyone's sidebar`
            : `${hub.name} has no clock in the sidebar`
        }
      >
        <input
          type="checkbox"
          checked={showsInSidebar(hub)}
          onChange={(e) => void onPatch({ showInSidebar: e.target.checked })}
          disabled={busy}
        />
        In sidebar
      </label>
      <div className="manage-hub-now">
        <span className={isWithinWorkHours(hub) ? "" : "manage-hub-offhours"}>
          {hubClock(hub)}
        </span>
        <span className="muted small">
          {assignedCount} {assignedCount === 1 ? "person" : "people"}
        </span>
      </div>
      <button
        type="button"
        className="manage-user-delete"
        onClick={onDelete}
        disabled={deleting}
        title={`Remove ${hub.name}`}
      >
        {deleting ? "Removing…" : "Remove"}
      </button>
    </div>
  );
}

type ManageHubsModalProps = {
  hubs: Hub[];
  designers: Designer[];
  onSaveHub: (hub: Hub) => Promise<void>;
  onDeleteHub: (hubId: string) => Promise<void>;
  onClose: () => void;
};

function slugifyHubId(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `hub-${Date.now()}`
  );
}

// Admin CRUD over the shared location list. One row per location with
// its name, IANA zone and working hours editable in place, plus an add form.
function ManageHubsModal({
  hubs,
  designers,
  onSaveHub,
  onDeleteHub,
  onClose,
}: ManageHubsModalProps) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCountry, setNewCountry] = useState("");
  const [newZone, setNewZone] = useState(() => localTimeZone());

  // Enumerated once — the IANA list runs to ~400 entries and never changes
  // during a session.
  const zones = useMemo(() => supportedTimeZones(), []);

  async function run<T>(key: string, op: () => Promise<T>) {
    setBusyKey(key);
    setError(null);
    try {
      await op();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  }

  function patchHub(hub: Hub, patch: Partial<Hub>) {
    return run(`hub:${hub.id}`, () => onSaveHub({ ...hub, ...patch }));
  }

  async function submitNew() {
    const name = newName.trim();
    if (!name) return;
    if (!isValidTimeZone(newZone)) {
      setError(`"${newZone}" isn't a time zone this browser recognises.`);
      return;
    }
    const id = slugifyHubId(newCountry ? `${name} ${newCountry}` : name);
    if (hubs.some((h) => h.id === id)) {
      setError(`A location called "${name}" already exists.`);
      return;
    }
    await run("create", () =>
      onSaveHub({
        id,
        name: newCountry ? hubName(name, newCountry) : name,
        city: name,
        ...(newCountry ? { countryCode: newCountry } : {}),
        showInSidebar: true,
        timeZone: newZone,
        workStartHour: DEFAULT_WORK_START_HOUR,
        workEndHour: DEFAULT_WORK_END_HOUR,
      }),
    );
    setNewName("");
    setAdding(false);
  }

  function confirmDelete(hub: Hub) {
    const assigned = designers.filter((d) => d.hubId === hub.id);
    const warning = assigned.length
      ? `\n\n${assigned.length} ${assigned.length === 1 ? "person is" : "people are"} assigned to it (${assigned
          .map((d) => d.name)
          .join(", ")}). They'll become unassigned.`
      : "";
    const ok = window.confirm(
      `Remove ${hub.name}?${showsInSidebar(hub) ? " Its clock disappears from everyone's sidebar." : ""}${warning}`,
    );
    if (!ok) return;
    void run(`delete:${hub.id}`, () => onDeleteHub(hub.id));
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <header className="modal-head">
          <h2 className="modal-title-static">Locations &amp; time zones</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="modal-body">
          <p className="muted small" style={{ marginTop: 0 }}>
            Each location stores an IANA time zone, so daylight saving is
            handled for you — Sydney and Chicago sit 15 to 17 hours apart
            depending on the month. Working hours only decide when a clock is
            greyed out as “outside working hours”; nothing is ever blocked.
            Tick <strong>In sidebar</strong> on the locations that should have
            a clock in everyone's sidebar; one someone adds for themselves
            starts without.
          </p>
          <p className="muted small">
            Due dates stay plain calendar dates. The 20th is the 20th in every
            location — what differs is when the day starts, which is why a
            countdown can honestly disagree by one between offices.
          </p>

          <div className="manage-users-toolbar">
            {!adding ? (
              <button
                className="primary"
                onClick={() => setAdding(true)}
                disabled={busyKey === "create"}
              >
                + Add location
              </button>
            ) : (
              <div className="manage-users-add">
                <input
                  autoFocus
                  type="text"
                  placeholder="City, e.g. London"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newName.trim()) void submitNew();
                    if (e.key === "Escape") setAdding(false);
                  }}
                  disabled={busyKey === "create"}
                />
                <select
                  value={newCountry}
                  onChange={(e) => setNewCountry(e.target.value)}
                  disabled={busyKey === "create"}
                  aria-label="Country"
                >
                  <option value="">Country…</option>
                  {countryOptions().map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value)}
                  disabled={busyKey === "create"}
                >
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z} {timeZoneOffsetLabel(z)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => {
                    setAdding(false);
                    setNewName("");
                  }}
                  disabled={busyKey === "create"}
                >
                  Cancel
                </button>
                <button
                  className="primary"
                  onClick={submitNew}
                  disabled={!newName.trim() || busyKey === "create"}
                >
                  {busyKey === "create" ? "Adding…" : "Add"}
                </button>
              </div>
            )}
          </div>

          {hubs.length === 0 ? (
            <p className="muted small">
              No locations yet. Add one to put a clock in everyone's sidebar.
              People can also add their own under Your location.
            </p>
          ) : (
            <div className="manage-hubs">
              {hubs.map((hub) => (
                <HubRow
                  key={hub.id}
                  hub={hub}
                  zones={zones}
                  assignedCount={
                    designers.filter((d) => d.hubId === hub.id).length
                  }
                  busy={busyKey === `hub:${hub.id}`}
                  deleting={busyKey === `delete:${hub.id}`}
                  onPatch={(patch) => patchHub(hub, patch)}
                  onDelete={() => confirmDelete(hub)}
                />
              ))}
            </div>
          )}
          {error && <p className="login-error">{error}</p>}
        </div>
        <footer className="modal-foot">
          <button onClick={onClose}>Done</button>
        </footer>
      </div>
    </div>
  );
}

type ProfilePhotoSectionProps = {
  currentDesigner: Designer;
  onSave: (url: string) => Promise<void>;
};

function ProfilePhotoSection({
  currentDesigner,
  onSave,
}: ProfilePhotoSectionProps) {
  const initial = currentDesigner.photoUrl ?? "";
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Re-sync if the upstream doc changes (e.g. saved on another tab).
  useEffect(() => {
    setUrl(currentDesigner.photoUrl ?? "");
  }, [currentDesigner.photoUrl]);

  const trimmed = url.trim();
  const dirty = trimmed !== (currentDesigner.photoUrl ?? "");

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(trimmed);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  // Preview reflects the as-typed URL so you can see whether your link works
  // before saving. Falls back to the saved avatar (or initials) if blank.
  const previewDesigner: Designer = {
    ...currentDesigner,
    photoUrl: trimmed || undefined,
  };

  return (
    <section className="modal-section">
      <h3>Profile photo</h3>
      <p className="muted small">
        Paste a link to a hosted headshot (e.g. a public OneDrive or
        SharePoint image URL). Leave blank to fall back to your initials.
      </p>
      <div className="profile-photo-row">
        <Avatar
          key={previewDesigner.photoUrl ?? "initials"}
          designer={previewDesigner}
          className="dot-avatar profile-photo-preview"
        />
        <label className="field profile-photo-field">
          <span>Photo URL</span>
          <input
            type="url"
            placeholder="https://…"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && dirty && !busy && save()}
            disabled={busy}
          />
        </label>
      </div>
      {error && <p className="login-error">{error}</p>}
      <div className="section-actions">
        {saved && <span className="muted small">Saved</span>}
        <button
          className="primary"
          onClick={save}
          disabled={busy || !dirty}
        >
          {busy ? "Saving…" : "Save photo"}
        </button>
      </div>
    </section>
  );
}

type ManageUsersModalProps = {
  designers: Designer[];
  admins: Designer[];
  superUsers: Designer[];
  reviewers: Designer[];
  workspaces: Workspace[];
  hubs: Hub[];
  currentDesignerId: string;
  onUpdateDesignerHub: (designerId: string, hubId: string) => Promise<void>;
  // Both flags go in every call, even when only one chip moved — see
  // setDesignerRoles in src/firestore.ts for why.
  onUpdateDesignerRoles: (
    designerId: string,
    roles: { isAdmin: boolean; isSuperUser: boolean },
  ) => Promise<void>;
  onRenameDesigner: (designerId: string, name: string) => Promise<void>;
  onUpdateDesignerReviewer: (
    designerId: string,
    isReviewer: boolean,
  ) => Promise<void>;
  onUpdateWorkspaceMembers: (
    workspaceId: string,
    memberIds: string[],
  ) => Promise<void>;
  onCreateDesigner: (name: string, email?: string, password?: string) => Promise<CreateUserResult>;
  onDeleteDesigner: (designerId: string) => Promise<void>;
  onClose: () => void;
};

// Dedicated sub-modal that opens on top of Settings. One row per designer,
// with Role chips (Admin / Super user / Reviewer) stacked above the Teams
// chips for every workspace. Replaces the trio of ManageSuperUsers /
// ManageReviewers / ManageWorkspaces sections that used to live inline.
function ManageUsersModal({
  designers,
  admins,
  superUsers,
  reviewers,
  workspaces,
  hubs,
  currentDesignerId,
  onUpdateDesignerHub,
  onUpdateDesignerRoles,
  onRenameDesigner,
  onUpdateDesignerReviewer,
  onUpdateWorkspaceMembers,
  onCreateDesigner,
  onDeleteDesigner,
  onClose,
}: ManageUsersModalProps) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // A composite busy key like "super:abc123" or "team:design:abc123" so
  // each chip can show its own loading state without locking the entire
  // row.
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Inline "Add user" form state. Collapsed by default; expands when the
  // admin clicks the + Add user button.
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  // The starting password for the account, typed by the admin for
  // this one person. Only asked for (and only sent) with an email.
  const [newPassword, setNewPassword] = useState("");
  // What the last add did, in a sentence: whether they got an account and
  // whether the welcome email went out.
  const [note, setNote] = useState<string | null>(null);
  // Name / email filter, and the one row whose editor is expanded. Rows
  // collapse to a summary of what's assigned so the list stays scannable.
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // The text of a CSV picked with Import, while its preview is showing.
  const [importText, setImportText] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const visibleDesigners = q
    ? designers.filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          (d.email ?? "").toLowerCase().includes(q),
      )
    : designers;

  const adminIds = new Set(admins.map((d) => d.id));
  // An admin is a super user too, but the chip isn't lit for them: Admin
  // is the role they hold, and turning Super user off wouldn't take the
  // access away. Demote them to Admin off / Super user on to get there.
  const superUserIds = new Set(superUsers.map((d) => d.id));
  const reviewerIds = new Set(reviewers.map((d) => d.id));
  const workspaceMembership = new Map(
    workspaces.map((w) => [w.id, new Set(w.memberIds ?? [])]),
  );

  // Everything Export writes out and Import compares a file against.
  const directory: UserDirectory = {
    designers,
    adminIds,
    superUserIds,
    reviewerIds,
    workspaces,
    hubs,
    currentDesignerId,
  };

  function exportUsers() {
    downloadCsv(`waypoint-users-${new Date().toISOString().slice(0, 10)}.csv`, usersCsv(directory));
  }

  async function pickImportFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNote(null);
    try {
      setImportText(await file.text());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  // Returns what the operation gave back, or undefined when it failed —
  // the error is shown rather than thrown.
  async function run<T>(key: string, op: () => Promise<T>): Promise<T | undefined> {
    setBusyKey(key);
    setError(null);
    try {
      return await op();
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : String(err));
      return undefined;
    } finally {
      setBusyKey(null);
    }
  }

  function toggleTeamMembership(workspace: Workspace, designerId: string) {
    const current = workspace.memberIds ?? [];
    const next = current.includes(designerId)
      ? current.filter((x) => x !== designerId)
      : [...current, designerId];
    return run(`team:${workspace.id}:${designerId}`, () =>
      onUpdateWorkspaceMembers(workspace.id, next),
    );
  }

  // An email address means a real account: Waypoint creates their sign-in
  // on the starting password typed here, emails it to them and makes them
  // a member straight away. No address means the profile only — someone who should
  // show up in pickers and on team rosters but isn't on Waypoint yet.
  async function submitNew() {
    const name = newName.trim();
    const email = newEmail.trim();
    if (!name) return;
    if (email && !email.toLowerCase().endsWith(`@${ALLOWED_EMAIL_DOMAIN}`)) {
      setNote(null);
      setError(`A Waypoint account needs an @${ALLOWED_EMAIL_DOMAIN} address.`);
      return;
    }
    if (email && newPassword.length < MIN_PASSWORD_LENGTH) {
      setNote(null);
      setError(`Give them a starting password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    setNote(null);
    const result = await run("create", () =>
      onCreateDesigner(name, email || undefined, email ? newPassword : undefined),
    );
    // run() shows the error rather than throwing; leave the form filled
    // in so it can be corrected rather than typed again.
    if (!result) return;
    const { account, emailed } = result;
    setNote(
      !account
        ? `${name} has a profile but no Waypoint account. They can be assigned work now, and when they ask for access you can hand them this profile.`
        : emailed
          ? `${name} is in. We've emailed ${email} the starting password you set; Waypoint asks them to choose their own the first time they sign in.`
          : `${name} is in, but the welcome email didn't send. Tell them to sign in as ${email} with the starting password you set — Waypoint asks them to choose their own.`,
    );
    setNewName("");
    setNewEmail("");
    setNewPassword("");
    setAdding(false);
  }

  function cancelNew() {
    setNewName("");
    setNewEmail("");
    setNewPassword("");
    setAdding(false);
  }

  function confirmDelete(designerId: string, name: string) {
    const ok = window.confirm(
      `Delete ${name}? Their profile is removed but any existing project assignments stay referenced by their ID. They can sign up again as a new user.`,
    );
    if (!ok) return;
    void run(`delete:${designerId}`, () => onDeleteDesigner(designerId));
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <header className="modal-head">
          <h2 className="modal-title-static">Manage users</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="modal-body">
          <p className="muted small" style={{ marginTop: 0 }}>
            <strong>Add user</strong> with an @{ALLOWED_EMAIL_DOMAIN} address creates their
            Waypoint account there and then, on a starting password you choose: they're emailed
            it and asked to choose their own the first time they sign in. Leave the address out to set up a
            profile for someone who isn't on Waypoint yet.
          </p>
          <p className="muted small">
            Click a user to change their name, roles, location and teams. Anyone
            can be assigned to a project regardless of team, but only team
            members appear as columns on that team's board. A team with no
            members chosen stays open to everyone.
          </p>
          <p className="muted small">
            <strong>Export</strong> downloads everyone as a CSV. <strong>Import</strong> reads
            the same columns back to add people and update roles, locations and teams, and
            shows what it would change before anything is saved.
          </p>
          <div className="manage-users-toolbar">
            {!adding ? (
              <>
              <input
                type="search"
                className="manage-users-search"
                placeholder="Search by name or email"
                aria-label="Search users"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Clear the search first; a second Escape closes the modal.
                  if (e.key === "Escape" && query) {
                    e.stopPropagation();
                    e.nativeEvent.stopImmediatePropagation();
                    setQuery("");
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={exportUsers}
                title="Download everyone as a CSV: name, email, role, reviewer, location and teams"
              >
                Export
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => importInput.current?.click()}
                disabled={importText !== null}
                title="Add or update people from a CSV with the same columns as the export"
              >
                Import
              </button>
              <input
                ref={importInput}
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  void pickImportFile(e.target.files?.[0]);
                  // So picking the same file again still fires.
                  e.target.value = "";
                }}
              />
              <button
                className="primary"
                onClick={() => setAdding(true)}
                disabled={busyKey === "create"}
              >
                + Add user
              </button>
              </>
            ) : (
              <div className="manage-users-add">
                <input
                  autoFocus
                  type="text"
                  placeholder="Full name (required)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newName.trim()) void submitNew();
                    if (e.key === "Escape") cancelNew();
                  }}
                  disabled={busyKey === "create"}
                />
                <input
                  type="email"
                  placeholder="Work email — makes their account (optional)"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newName.trim()) void submitNew();
                    if (e.key === "Escape") cancelNew();
                  }}
                  disabled={busyKey === "create"}
                />
                {/* Only an account needs a password. Shown as typed, not
                    masked: it's about to be emailed to them, and a typo
                    here would lock them out before they start. */}
                {newEmail.trim() && (
                  <input
                    type="text"
                    placeholder={`Starting password (at least ${MIN_PASSWORD_LENGTH} characters)`}
                    aria-label="Starting password"
                    autoComplete="off"
                    spellCheck={false}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newName.trim()) void submitNew();
                      if (e.key === "Escape") cancelNew();
                    }}
                    disabled={busyKey === "create"}
                  />
                )}
                <button onClick={cancelNew} disabled={busyKey === "create"}>
                  Cancel
                </button>
                <button
                  className="primary"
                  onClick={submitNew}
                  disabled={
                    !newName.trim() ||
                    (!!newEmail.trim() && newPassword.length < MIN_PASSWORD_LENGTH) ||
                    busyKey === "create"
                  }
                >
                  {busyKey === "create" ? "Adding…" : "Add"}
                </button>
              </div>
            )}
          </div>
          {note && (
            <p className="muted small manage-users-note" role="status">
              {note}
            </p>
          )}
          {importText !== null && (
            <UserImportPanel
              text={importText}
              directory={directory}
              onCreateDesigner={onCreateDesigner}
              onUpdateDesignerRoles={onUpdateDesignerRoles}
              onUpdateDesignerReviewer={onUpdateDesignerReviewer}
              onUpdateDesignerHub={onUpdateDesignerHub}
              onUpdateWorkspaceMembers={onUpdateWorkspaceMembers}
              onClose={() => setImportText(null)}
            />
          )}
          {designers.length > 0 && (
            <p className="muted small manage-users-count">
              {query.trim()
                ? `${visibleDesigners.length} of ${designers.length} users match`
                : `${designers.length} users`}
            </p>
          )}
          <div className="manage-users">
        {visibleDesigners.length === 0 && (
          <p className="muted small">No users match “{query.trim()}”.</p>
        )}
        {visibleDesigners.map((d) => {
          const isSelf = d.id === currentDesignerId;
          const isAdminRow = adminIds.has(d.id);
          const isSuper = superUserIds.has(d.id);
          const isReviewerActive = reviewerIds.has(d.id);
          const isPlaceholder = d.id.startsWith("placeholder-");
          const hub = hubs.find((h) => h.id === d.hubId);
          const teams = workspaces.filter(
            (w) => workspaceMembership.get(w.id)?.has(d.id) ?? false,
          );
          const open = openId === d.id;
          const editorId = `manage-user-editor-${d.id}`;
          return (
            <div
              key={d.id}
              className={`manage-user-row ${open ? "open" : ""}`}
            >
              <button
                type="button"
                className="manage-user-summary"
                onClick={() => setOpenId(open ? null : d.id)}
                aria-expanded={open}
                aria-controls={editorId}
                title={open ? "Close" : `Edit ${d.name}`}
              >
                <span className="manage-user-identity">
                  <Avatar designer={d} />
                  <span>
                    <span className="manage-user-name">
                      {d.name}
                      {isSelf && <span className="muted"> (you)</span>}
                    </span>
                    <span className="muted small manage-user-email">
                      {d.email
                        ? d.email
                        : isPlaceholder
                          ? "Pending sign-in"
                          : "—"}
                    </span>
                  </span>
                </span>
                {/* Only what's assigned. The full set of toggles lives in
                    the editor below, one click away. */}
                <span className="manage-user-tags">
                  {/* Added here with an account, and still on the starting
                      password: they haven't signed in yet. */}
                  {d.mustChangePassword && (
                    <span
                      className="manage-user-tag pending"
                      title="Still on the starting password. Waypoint asks them to choose their own the first time they sign in."
                    >
                      Hasn't signed in
                    </span>
                  )}
                  {isAdminRow && <span className="manage-user-tag role">Admin</span>}
                  {isSuper && !isAdminRow && (
                    <span className="manage-user-tag role">Super user</span>
                  )}
                  {isReviewerActive && (
                    <span className="manage-user-tag role">Reviewer</span>
                  )}
                  {hub && (
                    <span className="manage-user-tag location">
                      {hub.name}
                      <span className="muted">
                        {" "}
                        · {hubClock(hub)}
                        {isWithinWorkHours(hub) ? "" : " · outside hours"}
                      </span>
                    </span>
                  )}
                  {teams.map((w) => (
                    <span key={w.id} className="manage-user-tag">
                      {w.name}
                    </span>
                  ))}
                  {!isAdminRow && !isSuper && !isReviewerActive && !hub && teams.length === 0 && (
                    <span className="muted small">No roles, location or teams</span>
                  )}
                </span>
                <span className="manage-user-caret" aria-hidden>
                  ▾
                </span>
              </button>
              {open && (
              <div className="manage-user-editor" id={editorId}>
              <RenameUserField
                name={d.name}
                busy={busyKey === `name:${d.id}`}
                onSave={(name) => run(`name:${d.id}`, () => onRenameDesigner(d.id, name))}
              />
              <div className="manage-user-chips">
                <div className="manage-user-chip-group">
                  <span className="manage-user-chip-label">Role</span>
                  {/* Admin and Super user are separate chips, and Admin is
                      the larger of the two: granting it leaves the super
                      user chip off, because an admin has that role anyway.
                      Both flags are written on every click. */}
                  <button
                    type="button"
                    className={`assignee-chip ${isAdminRow ? "active" : ""}`}
                    onClick={() =>
                      run(`admin:${d.id}`, () =>
                        onUpdateDesignerRoles(d.id, {
                          isAdmin: !isAdminRow,
                          isSuperUser: isAdminRow ? isSuper : false,
                        }),
                      )
                    }
                    disabled={busyKey === `admin:${d.id}`}
                    title={
                      isSelf && isAdminRow
                        ? "Remove admin status from yourself"
                        : isAdminRow
                          ? `Remove ${d.name} as an admin`
                          : `Make ${d.name} an admin — users, access requests, the connected services and everything a super user can do`
                    }
                  >
                    Admin
                  </button>
                  <button
                    type="button"
                    className={`assignee-chip ${isSuper && !isAdminRow ? "active" : ""}`}
                    onClick={() =>
                      run(`super:${d.id}`, () =>
                        onUpdateDesignerRoles(d.id, {
                          isAdmin: false,
                          isSuperUser: !(isSuper && !isAdminRow),
                        }),
                      )
                    }
                    disabled={busyKey === `super:${d.id}`}
                    title={
                      isAdminRow
                        ? `${d.name} is an admin, so they already keep the shared setup. This makes them a super user instead.`
                        : isSuper
                          ? `Remove ${d.name} as a super user`
                          : `Make ${d.name} a super user — Types & tags, Workflows and Big Rocks`
                    }
                  >
                    Super user
                  </button>
                  <button
                    type="button"
                    className={`assignee-chip ${isReviewerActive ? "active" : ""}`}
                    onClick={() =>
                      run(`reviewer:${d.id}`, () =>
                        onUpdateDesignerReviewer(d.id, !isReviewerActive),
                      )
                    }
                    disabled={busyKey === `reviewer:${d.id}`}
                    title={
                      isReviewerActive
                        ? `Remove ${d.name} as reviewer`
                        : `Make ${d.name} a reviewer`
                    }
                  >
                    Reviewer
                  </button>
                </div>
                {hubs.length > 0 && (
                  <div className="manage-user-chip-group">
                    <span className="manage-user-chip-label">Location</span>
                    {hubs.map((h) => {
                      const active = d.hubId === h.id;
                      const key = `hub:${h.id}:${d.id}`;
                      return (
                        <button
                          type="button"
                          key={h.id}
                          className={`assignee-chip ${active ? "active" : ""}`}
                          // Clicking the active location clears it, so
                          // "no location" stays reachable without a
                          // separate control.
                          onClick={() =>
                            run(key, () =>
                              onUpdateDesignerHub(d.id, active ? "" : h.id),
                            )
                          }
                          disabled={busyKey === key}
                          title={
                            active
                              ? `Clear ${d.name}'s location`
                              : `Put ${d.name} in ${hubPlace(h)} (${h.timeZone})`
                          }
                        >
                          {h.name}
                        </button>
                      );
                    })}
                    {d.hubId && (
                      <span className="muted small manage-user-localtime">
                        {(() => {
                          const hub = hubs.find((h) => h.id === d.hubId);
                          if (!hub) return "";
                          return `${hubClock(hub)}${
                            isWithinWorkHours(hub) ? "" : " · outside hours"
                          }`;
                        })()}
                      </span>
                    )}
                  </div>
                )}
                <div className="manage-user-chip-group">
                  <span className="manage-user-chip-label">Teams</span>
                  {workspaces.map((w) => {
                    const active =
                      workspaceMembership.get(w.id)?.has(d.id) ?? false;
                    const key = `team:${w.id}:${d.id}`;
                    return (
                      <button
                        type="button"
                        key={w.id}
                        className={`assignee-chip ${active ? "active" : ""}`}
                        onClick={() => toggleTeamMembership(w, d.id)}
                        disabled={busyKey === key}
                        title={
                          active
                            ? `Remove ${d.name} from ${w.name}`
                            : `Add ${d.name} to ${w.name}`
                        }
                      >
                        {w.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                className="manage-user-delete"
                onClick={() => confirmDelete(d.id, d.name)}
                disabled={isSelf || busyKey === `delete:${d.id}`}
                title={
                  isSelf
                    ? "You can't delete your own account"
                    : `Delete ${d.name}`
                }
              >
                {busyKey === `delete:${d.id}` ? "Deleting…" : "Delete user"}
              </button>
              </div>
              )}
            </div>
          );
        })}
          </div>
          {error && <p className="login-error">{error}</p>}
        </div>
        <footer className="modal-foot">
          <button onClick={onClose}>Done</button>
        </footer>
      </div>
    </div>
  );
}

// ── Outlook add-in ───────────────────────────────────────────────────────
// Walks the user through sideloading "Brief to Waypoint" into Outlook: grab
// the latest manifest from the add-in's GitHub Pages deploy, then add it as
// a custom add-in from Outlook's store page. The manifest is fetched and
// saved as a download (rather than linked) because browsers show an XML
// file inline when the link is cross-origin, and Outlook needs it as a file.
function OutlookAddInSection() {
  const [busy, setBusy] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(OUTLOOK_ADDIN_MANIFEST_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`The manifest couldn't be fetched (HTTP ${res.status}).`);
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = "waypoint-outlook-addin.xml";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
      setDownloaded(true);
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error
          ? `${err.message} You can also save it from the link below.`
          : String(err),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="modal-section">
      <h3>Outlook add-in</h3>
      <p className="muted small">
        <strong>Brief to Waypoint</strong> adds a button to Outlook that turns
        the email you're reading into a project on a team board, pre-filled
        from the message. Install it once per mailbox; the add-in itself
        updates automatically.
      </p>
      <ol className="install-steps">
        <li>
          <strong>Download the manifest.</strong> It's a small XML file that
          tells Outlook where the add-in lives.
        </li>
        <li>
          <strong>Open the Outlook add-in store</strong> and go to{" "}
          <strong>My add-ins → Add a custom add-in → Add from file…</strong>
        </li>
        <li>
          <strong>Choose the downloaded file.</strong> The{" "}
          <strong>Brief to Waypoint</strong> button then appears on the ribbon
          whenever you're reading an email.
        </li>
      </ol>
      {error && (
        <p className="login-error">
          {error}{" "}
          <a href={OUTLOOK_ADDIN_MANIFEST_URL} target="_blank" rel="noreferrer">
            Open the manifest
          </a>
        </p>
      )}
      <div className="section-actions">
        {downloaded && !error && (
          <span className="muted small">Saved as waypoint-outlook-addin.xml</span>
        )}
        <button className="primary" onClick={download} disabled={busy}>
          {busy ? "Downloading…" : "Download manifest"}
        </button>
        <a
          className="btn btn-secondary button-link"
          href={OUTLOOK_ADDIN_STORE_URL}
          target="_blank"
          rel="noreferrer"
        >
          Open Outlook add-in store →
        </a>
      </div>
    </section>
  );
}

// Manage users → a user's editor: the name on their profile. It's what
// shows on their avatar, in pickers and on their comments, so an admin
// can correct it without the person having to sign up again.
function RenameUserField({
  name,
  busy,
  onSave,
}: {
  name: string;
  busy: boolean;
  onSave: (name: string) => void;
}) {
  const [value, setValue] = useState(name);
  const next = value.trim().replace(/\s+/g, " ");
  const changed = next !== "" && next !== name;
  return (
    <div className="manage-users-add manage-user-rename">
      <input
        type="text"
        aria-label="Name"
        placeholder="Full name"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && changed && !busy) onSave(next);
          if (e.key === "Escape" && value !== name) {
            // Put the name back first; a second Escape closes the window.
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            setValue(name);
          }
        }}
        disabled={busy}
      />
      <button className="primary" onClick={() => onSave(next)} disabled={!changed || busy}>
        {busy ? "Saving…" : "Save name"}
      </button>
    </div>
  );
}
