import { useEffect, useState } from "react";
import type { Designer, Hub } from "../types";
import { Icon } from "./Icon";
import { MyLocationSection } from "./MyLocationSection";

type Props = {
  currentDesigner: Designer;
  hubs: Hub[];
  onSaveHub: (hub: Hub) => Promise<void>;
  onUpdateDesignerHub: (designerId: string, hubId: string) => Promise<void>;
};

// How long "Not now" keeps the prompt away, per person, per browser.
const SNOOZE_DAYS = 7;
const snoozeKey = (designerId: string) => `waypoint.locationPrompt.snoozedUntil.${designerId}`;

function isSnoozed(designerId: string): boolean {
  try {
    const until = Number(window.localStorage.getItem(snoozeKey(designerId)) ?? 0);
    return until > Date.now();
  } catch {
    return false;
  }
}

// Asks someone with no location to set one, with the same card as
// Settings → Your location. It shows on opening Waypoint (so, for most
// people, the first time they load the version that added locations of
// their own) and goes as soon as a location is saved. "Not now" puts it
// off for a week; Settings is always there in the meantime.
export function LocationPrompt({ currentDesigner, hubs, onSaveHub, onUpdateDesignerHub }: Props) {
  const [dismissed, setDismissed] = useState(() => isSnoozed(currentDesigner.id));

  function notNow() {
    try {
      window.localStorage.setItem(
        snoozeKey(currentDesigner.id),
        String(Date.now() + SNOOZE_DAYS * 86400000),
      );
    } catch {
      // Private mode: it just asks again next time.
    }
    setDismissed(true);
  }

  const open = !currentDesigner.hubId && !dismissed;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDismissed(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-overlay">
      <div
        className="modal location-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-prompt-title"
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title-static" id="location-prompt-title">
              Where are you based?
            </h2>
            <div className="modal-sub">
              Waypoint now asks everyone for their own location, as a city and country. It tells
              teammates what time it is where you are, and will be used for public holidays.
            </div>
          </div>
          <button className="icon-btn" onClick={() => setDismissed(true)} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="modal-body">
          <MyLocationSection
            currentDesigner={currentDesigner}
            hubs={hubs}
            onSaveHub={onSaveHub}
            onUpdateDesignerHub={onUpdateDesignerHub}
          />
        </div>
        <footer className="modal-foot">
          <span className="muted small location-prompt-note">
            You can change it any time in Settings → Your account.
          </span>
          <button onClick={notNow}>Not now</button>
        </footer>
      </div>
    </div>
  );
}
