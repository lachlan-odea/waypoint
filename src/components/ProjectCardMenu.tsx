import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Project } from "../types";
import { Icon } from "./Icon";
import { CARD_COLORS, cardColor, type ProjectCardActions } from "../projectCopy";
import { copyText, itemShareUrl } from "../share";

type Props = {
  project: Project;
  actions: ProjectCardActions;
  // Where the right-click landed, in viewport coordinates.
  x: number;
  y: number;
  onClose: () => void;
};

type Sub = "color" | "manage";

// Room the menu keeps from the viewport's edges.
const EDGE = 8;

// A project card's right-click menu: open it in a new window, jump to its
// tasks, copy its link, recolour the card, and Manage (duplicate, archive,
// delete). Recolour and Manage open a submenu beside the item on hover,
// click or →. Closes on a pick, Escape, or a click, scroll or resize
// anywhere else. Rendered into <body> so a transformed or clipped column
// can't move or crop it.
export function ProjectCardMenu({ project, actions, x, y, onClose }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [sub, setSub] = useState<Sub | null>(null);
  // Submenus open to the left when there's no room on the right.
  const [flip, setFlip] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const current = cardColor(project);

  // Keep the whole menu on screen, then put the keyboard in it.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      left: Math.max(EDGE, Math.min(x, window.innerWidth - width - EDGE)),
      top: Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE)),
    });
    setFlip(x + width + 200 > window.innerWidth);
    el.querySelector<HTMLButtonElement>("button")?.focus();
  }, [x, y]);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (!root.current?.contains(e.target as Node)) onClose();
    }
    function onScroll(e: Event) {
      if (!root.current?.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  function run(action: () => void) {
    onClose();
    action();
  }

  function openSub(which: Sub, focus: boolean) {
    setSub(which);
    setConfirmingDelete(false);
    if (focus) {
      // The submenu isn't in the DOM until the next render.
      requestAnimationFrame(() =>
        root.current?.querySelector<HTMLButtonElement>(`[data-sub="${which}"] button`)?.focus(),
      );
    }
  }

  // ↑ ↓ move within a menu, → opens a submenu, ← leaves it, Escape closes.
  function onKeyDown(e: React.KeyboardEvent) {
    const target = e.target as HTMLElement;
    const list = target.closest('[role="menu"]');
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      onClose();
      return;
    }
    if (!list) return;
    const inSub = list.getAttribute("data-sub") as Sub | null;
    const parentOf = target.getAttribute("data-opens") as Sub | null;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [...list.querySelectorAll<HTMLButtonElement>("button")].filter(
        (b) => b.closest('[role="menu"]') === list,
      );
      const at = items.indexOf(target as HTMLButtonElement);
      const next = e.key === "ArrowDown" ? at + 1 : at - 1;
      items[(next + items.length) % items.length]?.focus();
    } else if (parentOf && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      openSub(parentOf, true);
    } else if (inSub && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      root.current?.querySelector<HTMLButtonElement>(`[data-opens="${inSub}"]`)?.focus();
      setSub(null);
    }
  }

  async function copyLink() {
    const ok = await copyText(itemShareUrl("project", project.id));
    actions.notify(ok ? "Link copied." : "Couldn't copy the link.");
  }

  // A window of its own rather than a tab: naming a size is what asks the
  // browser for one. If it's blocked, say so instead of doing nothing.
  function openInNewWindow() {
    const w = Math.min(1440, window.screen.availWidth);
    const h = Math.min(960, window.screen.availHeight);
    const opened = window.open(itemShareUrl("project", project.id), "_blank", `width=${w},height=${h}`);
    if (!opened) actions.notify("The browser blocked the new window. Allow pop-ups for Waypoint and try again.");
  }

  const title = project.title || "Untitled project";

  return createPortal(
    <div
      ref={root}
      className={`ctx-menu ${flip ? "flip" : ""}`}
      style={pos}
      onKeyDown={onKeyDown}
      // The card underneath is a button: nothing done in here is a click on it.
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <ul className="ctx-menu-list" role="menu" aria-label={`Actions for ${title}`}>
        <li role="none" onMouseEnter={() => setSub(null)}>
          <button type="button" role="menuitem" className="ctx-menu-item" onClick={() => run(openInNewWindow)}>
            Open in new window
          </button>
        </li>
        <li role="none" onMouseEnter={() => setSub(null)}>
          <button type="button" role="menuitem" className="ctx-menu-item" onClick={() => run(() => actions.openTasks(project.id))}>
            View tasks
          </button>
        </li>
        <li role="none" onMouseEnter={() => setSub(null)}>
          <button type="button" role="menuitem" className="ctx-menu-item" onClick={() => run(copyLink)}>
            Copy link
          </button>
        </li>
        <li role="separator" className="ctx-menu-sep" />
        <li role="none" className={`ctx-menu-parent ${sub === "color" ? "open" : ""}`} onMouseEnter={() => openSub("color", false)}>
          <button
            type="button"
            role="menuitem"
            className="ctx-menu-item"
            data-opens="color"
            aria-haspopup="menu"
            aria-expanded={sub === "color"}
            onClick={() => openSub("color", true)}
          >
            Recolour card
            <Icon name="chevron-right" size={14} className="ctx-menu-caret" />
          </button>
          {sub === "color" && (
            <div className="ctx-menu-list ctx-menu-sub" role="menu" data-sub="color" aria-label="Card colour">
              <div className="ctx-menu-swatches">
                {CARD_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current?.toLowerCase() === c.value}
                    aria-label={c.name}
                    title={c.name}
                    className="ctx-menu-swatch"
                    style={{ background: c.value }}
                    onClick={() => run(() => actions.setColor(project.id, c.value))}
                  >
                    {current?.toLowerCase() === c.value && <Icon name="checkmark" size={12} />}
                  </button>
                ))}
              </div>
              <button
                type="button"
                role="menuitem"
                className="ctx-menu-item"
                disabled={!current}
                onClick={() => run(() => actions.setColor(project.id, undefined))}
              >
                No colour
              </button>
            </div>
          )}
        </li>
        <li role="none" className={`ctx-menu-parent ${sub === "manage" ? "open" : ""}`} onMouseEnter={() => sub !== "manage" && openSub("manage", false)}>
          <button
            type="button"
            role="menuitem"
            className="ctx-menu-item"
            data-opens="manage"
            aria-haspopup="menu"
            aria-expanded={sub === "manage"}
            onClick={() => openSub("manage", true)}
          >
            Manage
            <Icon name="chevron-right" size={14} className="ctx-menu-caret" />
          </button>
          {sub === "manage" && (
            <div className="ctx-menu-list ctx-menu-sub" role="menu" data-sub="manage" aria-label="Manage">
              <button
                type="button"
                role="menuitem"
                className="ctx-menu-item"
                title='A copy of this project, with "(copy)" after its title'
                onClick={() => run(() => actions.duplicate(project.id))}
              >
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                className="ctx-menu-item"
                title={project.archived ? undefined : "Also removes this project's social posts that haven't been published"}
                onClick={() => run(() => actions.setArchived(project.id, !project.archived))}
              >
                {project.archived ? "Unarchive" : "Archive"}
              </button>
              {/* One button, so focus stays put: the first click asks, the
                  second, on the same spot, is the confirmation. */}
              <button
                type="button"
                role="menuitem"
                className={`ctx-menu-item danger ${confirmingDelete ? "confirming" : ""}`}
                onClick={() => (confirmingDelete ? run(() => actions.remove(project.id)) : setConfirmingDelete(true))}
              >
                {confirmingDelete ? "Yes, delete. It can't be undone" : "Delete…"}
              </button>
            </div>
          )}
        </li>
      </ul>
    </div>,
    document.body,
  );
}
