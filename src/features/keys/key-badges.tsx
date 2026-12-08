import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { badgeSpot } from "~/core/keys";
import { track } from "~/lib/analytics";
import { Kbd } from "~/ui/kbd";

// The key badges (CONTEXT.md, "Key badges"): while ⌘ (Ctrl) is held, each
// control on screen that has a shortcut shows its key on its top-right
// corner. A control says it has one through its tooltip (`WithTooltip`'s
// `shortcut`, which marks the trigger `data-shortcut`), so the badge, the
// tooltip and the control never disagree. Drawn over the page in a layer of
// their own, so nothing moves; hidden from assistive tech, which has the list
// `?` opens (./shortcuts-dialog). Loaded the first time a hold starts
// (./keys-layer).

const MARKED = "[data-shortcut]";

interface Badge {
  readonly keys: string;
  readonly x: number;
  readonly y: number;
}

/**
 * A control a person can see now: not hidden from them or behind a modal,
 * and not covered at its middle by something else (a sheet, a popover, a
 * list scrolled past it).
 */
function onScreen(el: HTMLElement): DOMRect | null {
  if (el.closest("[inert],[aria-hidden='true']")) return null;
  const box = el.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return null;
  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  );
  return hit === null || el.contains(hit) ? box : null;
}

function findBadges(): Badge[] {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const badges: Badge[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(MARKED)) {
    const keys = el.dataset.shortcut;
    const box = keys ? onScreen(el) : null;
    const spot = box ? badgeSpot(box, viewport) : null;
    if (keys && spot) badges.push({ keys, ...spot });
  }
  return badges;
}

export function KeyBadges() {
  const [badges, setBadges] = useState<readonly Badge[]>([]);

  // Measured before paint, and again after a scroll or a resize, a frame at
  // a time.
  useLayoutEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      setBadges(findBadges());
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", soon);
    };
  }, []);

  useEffect(() => track("keys_shown", { via: "hold" }), []);

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="key-badges"
      // Over everything, toasts too (sonner's are at 999999999): an Undo's
      // key shows on its toast.
      className="pointer-events-none fixed inset-0 z-[1000000000]"
    >
      {badges.map((badge, i) => (
        <Kbd
          // Positions change with a scroll; the list's order doesn't.
          // biome-ignore lint/suspicious/noArrayIndexKey: one badge per marked control, in document order
          key={i}
          style={{ left: badge.x, top: badge.y }}
          className={
            // Raised over whatever is under it, in both themes, and popping
            // in with the popups' motion (Reduce Motion: there at once).
            "-translate-x-1/2 -translate-y-1/2 absolute border-keyline bg-raised text-fg shadow-pop transition-[opacity,scale] duration-(--dur-quick) ease-out starting:scale-90 starting:opacity-0 motion-reduce:transition-none"
          }
        >
          {badge.keys}
        </Kbd>
      ))}
    </div>,
    document.body,
  );
}
