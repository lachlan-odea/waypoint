import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { LinkedInSettingsSection } from "./LinkedInSettingsSection";
import { SproutSettingsSection } from "./SproutSettingsSection";
import { GoogleAnalyticsSettingsSection } from "./GoogleAnalyticsSettingsSection";
import { BasecampSettingsSection } from "./BasecampSettingsSection";
import { useLinkedIn } from "../linkedin";
import { useSprout } from "../sprout";
import { useWebsiteAnalytics } from "../googleAnalytics";
import { useBasecampStatus } from "../basecamp";

type IntegrationId = "linkedin" | "sprout" | "googleAnalytics" | "basecamp";

// How an integration is doing, for its row on the card and its tab.
//   ok      connected (or set up) and its last read went through
//   warn    connected, but something needs looking at
//   off     not connected yet
//   unknown still checking, or the status couldn't be read
type Tone = "ok" | "warn" | "off" | "unknown";

type Summary = {
  id: IntegrationId;
  name: string;
  tone: Tone;
  // The badge, e.g. "Connected".
  label: string;
  // One line on who it's connected as and what's linked.
  detail: string;
};

const TONE_LABEL: Record<Tone, string> = {
  ok: "Connected",
  warn: "Needs attention",
  off: "Not connected",
  unknown: "Checking…",
};

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  return Math.floor((Date.parse(iso) - Date.now()) / 86_400_000);
}

function unread(id: IntegrationId, name: string): Summary {
  return { id, name, tone: "unknown", label: "Can't be read", detail: "The status couldn't be read." };
}

function checking(id: IntegrationId, name: string): Summary {
  return { id, name, tone: "unknown", label: TONE_LABEL.unknown, detail: "Checking the connection…" };
}

// Each integration's status in one line. Reads the same documents the
// sections themselves listen to.
function useIntegrationSummaries(): Summary[] {
  const linkedIn = useLinkedIn(false);
  const sprout = useSprout(false);
  const website = useWebsiteAnalytics();
  const basecamp = useBasecampStatus();

  function linkedInSummary(): Summary {
    const id = "linkedin";
    const name = "LinkedIn";
    const { status, mappings, error } = linkedIn;
    if (error) return unread(id, name);
    if (status === null) return checking(id, name);
    if (!status.connected) {
      return { id, name, tone: "off", label: TONE_LABEL.off, detail: "Publishes posts to company pages and reads their results." };
    }
    const endsIn = daysUntil(status.refreshExpiresAt ?? status.accessExpiresAt);
    const problem =
      endsIn !== null && endsIn < 0
        ? "The sign-in has expired."
        : endsIn !== null && endsIn <= 14
          ? `The sign-in ends in ${count(endsIn, "day")}.`
          : status.lastSyncError
            ? "The last read failed."
            : "";
    const detail = `As ${status.memberName ?? "a LinkedIn member"} · ${count(mappings.length, "channel")} linked`;
    return problem
      ? { id, name, tone: "warn", label: TONE_LABEL.warn, detail: `${problem} ${detail}` }
      : { id, name, tone: "ok", label: TONE_LABEL.ok, detail };
  }

  function sproutSummary(): Summary {
    const id = "sprout";
    const name = "Sprout Social";
    const { status, mappings, error } = sprout;
    if (error) return unread(id, name);
    if (status === null) return checking(id, name);
    if (!status.connected) {
      return { id, name, tone: "off", label: TONE_LABEL.off, detail: "Sends posts to Sprout as drafts and reads published posts back." };
    }
    const detail = `${status.customerName ?? "Sprout account"} · ${count(mappings.length, "channel")} linked`;
    return status.lastSyncError
      ? { id, name, tone: "warn", label: TONE_LABEL.warn, detail: `The last read failed. ${detail}` }
      : { id, name, tone: "ok", label: TONE_LABEL.ok, detail };
  }

  // Google Analytics has no sign-in, so "connected" here means a website
  // has a property to read.
  function websiteSummary(): Summary {
    const id = "googleAnalytics";
    const name = "Google Analytics";
    const { status, config, error } = website;
    if (error) return unread(id, name);
    const withProperty = config.filter((c) => c.propertyId).length;
    if (withProperty === 0) {
      return { id, name, tone: "off", label: "Not set up", detail: "Brings each website's visitors and page views onto the dashboards." };
    }
    const detail = `${count(withProperty, "website")} with a property`;
    if (status?.lastSyncError) {
      return { id, name, tone: "warn", label: TONE_LABEL.warn, detail: `The last read failed. ${detail}` };
    }
    return status?.lastSyncAt
      ? { id, name, tone: "ok", label: "Set up", detail }
      : { id, name, tone: "ok", label: "Set up", detail: `${detail} · not read yet` };
  }

  function basecampSummary(): Summary {
    const id = "basecamp";
    const name = "Basecamp";
    const { status, error } = basecamp;
    if (error) return unread(id, name);
    if (status === null) return checking(id, name);
    if (!status.connected) {
      return { id, name, tone: "off", label: TONE_LABEL.off, detail: "Shows the team's Basecamp projects and creates synced ones." };
    }
    const detail = `As ${status.identityName ?? "a Basecamp person"}${status.accountName ? ` in ${status.accountName}` : ""}`;
    return status.lastSyncError
      ? { id, name, tone: "warn", label: TONE_LABEL.warn, detail: `The last read failed. ${detail}` }
      : { id, name, tone: "ok", label: TONE_LABEL.ok, detail };
  }

  return [linkedInSummary(), sproutSummary(), websiteSummary(), basecampSummary()];
}

type Props = {
  // Channels in use on the Social calendar, offered when linking pages and
  // profiles.
  channels: string[];
};

// Settings → Integrations, for admins: one card listing every outside
// service Waypoint is linked to and how each is doing, and the window they
// are all managed from.
export function IntegrationsSettingsSection({ channels }: Props) {
  const summaries = useIntegrationSummaries();
  const [open, setOpen] = useState<IntegrationId | null>(null);

  return (
    <section className="modal-section">
      <h3>Integrations</h3>
      <p className="muted small">
        The outside services Waypoint posts to and reads from. Opens in a dedicated window.
      </p>
      <ul className="int-list">
        {summaries.map((s) => (
          <li key={s.id}>
            <button type="button" className="int-row" onClick={() => setOpen(s.id)}>
              <span className="int-row-text">
                <strong>{s.name}</strong>
                <span className="muted">{s.detail}</span>
              </span>
              <span className={`int-badge int-${s.tone}`}>{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="section-actions">
        <button className="primary" onClick={() => setOpen(summaries[0].id)}>
          Manage integrations →
        </button>
      </div>

      {open && (
        <ManageIntegrationsModal
          summaries={summaries}
          channels={channels}
          active={open}
          onSelect={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

type ModalProps = {
  summaries: Summary[];
  channels: string[];
  active: IntegrationId;
  onSelect: (id: IntegrationId) => void;
  onClose: () => void;
};

function ManageIntegrationsModal({ summaries, channels, active, onSelect, onClose }: ModalProps) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Every panel stays mounted, so a half-filled form survives a look at
  // another integration.
  const panels: Record<IntegrationId, ReactNode> = {
    linkedin: <LinkedInSettingsSection channels={channels} />,
    sprout: <SproutSettingsSection channels={channels} />,
    googleAnalytics: <GoogleAnalyticsSettingsSection />,
    basecamp: <BasecampSettingsSection />,
  };

  return (
    <div className="modal-overlay">
      <div className="modal int-modal">
        <header className="modal-head">
          <h2 className="modal-title-static">Integrations</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="int-modal-body">
          <div className="int-tabs" role="tablist" aria-label="Integrations" aria-orientation="vertical">
            {summaries.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                id={`int-tab-${s.id}`}
                aria-selected={s.id === active}
                aria-controls={`int-panel-${s.id}`}
                className={s.id === active ? "int-tab active" : "int-tab"}
                onClick={() => onSelect(s.id)}
              >
                <i className={`int-dot int-${s.tone}`} aria-hidden="true" />
                <span className="int-row-text">
                  <strong>{s.name}</strong>
                  <span className="muted">{s.label}</span>
                </span>
              </button>
            ))}
          </div>
          {summaries.map((s) => (
            <div
              key={s.id}
              role="tabpanel"
              id={`int-panel-${s.id}`}
              aria-labelledby={`int-tab-${s.id}`}
              className="int-panel"
              hidden={s.id !== active}
            >
              {panels[s.id]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
