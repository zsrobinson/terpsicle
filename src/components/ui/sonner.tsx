import { type CSSProperties, useEffect, useRef } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { RADIUS } from "~/ui/radius";
import { NOTE_MS } from "~/ui/toast";

const toasterAt = (at: EventTarget | null) =>
  at instanceof Element ? at.closest("[data-sonner-toaster]") : null;

/**
 * A toast counts as hovered only once the pointer has moved over it. Sonner
 * holds every toast while the pointer is on one, and one that appears under
 * a pointer at rest (Undo's answer, where Undo was) is reported as the
 * pointer coming in: it stayed for good, over what was beneath it. As with
 * a tooltip (`movedSinceQuiet`, ./tooltip), a pointer that hasn't moved
 * didn't come for it.
 */
function useHoverByMoving() {
  useEffect(() => {
    let at: { x: number; y: number } | null = null;
    const moved = (event: MouseEvent) =>
      at === null || event.clientX !== at.x || event.clientY !== at.y;
    // The browser also says "move" when the page moves under the pointer.
    const onMove = (event: MouseEvent) => {
      if (toasterAt(event.target) && at !== null && !moved(event))
        event.stopPropagation();
      at = { x: event.clientX, y: event.clientY };
    };
    const onOver = (event: MouseEvent) => {
      const toaster = toasterAt(event.target);
      // From one toast to the next, it was already there.
      if (!toaster || toasterAt(event.relatedTarget) === toaster) return;
      if (at !== null && moved(event)) return;
      // Sonner has taken it as a hover: it ends as any hover does. A pointer
      // that's moving says so next, and holds the toast.
      toaster.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    };
    // Moves on the way down, before sonner's; arrivals once it has them.
    document.addEventListener("mousemove", onMove, true);
    window.addEventListener("mouseover", onOver);
    return () => {
      document.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("mouseover", onOver);
    };
  }, []);
}

/**
 * Tab goes to a toast's button, never to the toast. Sonner makes each one a
 * stop where no key does anything, and it can leave with the focus on it:
 * what it says is read out, and its Undo is the stop that holds it.
 */
function useNoStopOnToasts() {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const unstop = () => {
      for (const toast of el.querySelectorAll<HTMLElement>(
        '[data-sonner-toast][tabindex="0"]',
      ))
        toast.tabIndex = -1;
    };
    unstop();
    const observer = new MutationObserver(unstop);
    observer.observe(el, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return section;
}

/**
 * How far up a toast's foot is: `--toast-lift`, or `least` over the home
 * indicator where a page sets none. Never so far that its top passes
 * `--toast-ceiling` (a resting drawer's top): a message too long for that
 * room comes down over what's below instead. Sonner gives the front toast's
 * height.
 */
const restsAt = (least: string) =>
  `calc(min(var(--toast-lift, calc(${least} + var(--safe-bottom))), var(--toast-ceiling, 100vh) - var(--front-toast-height, 0px)) + var(--toast-footer, 0px))`;

// Pop-up messages (undo, errors). Themed from our tokens; `theme="system"`
// only picks sonner's icon set, colors come from the CSS variables. Sonner's
// own stylesheet sets a system font stack and roomy padding, so the app font
// and the prototype's compact toast (12.5px, py-2 pr-2 pl-3) are forced here.
function Toaster(props: ToasterProps) {
  useHoverByMoving();
  const section = useNoStopOnToasts();
  return (
    <Sonner
      ref={section}
      theme="system"
      position="bottom-center"
      // Twice sonner's default, so a message can be read to the end (WCAG
      // 2.2.1); hovering holds it. Undo toasts set their own (`~/ui/toast`).
      duration={NOTE_MS}
      // At the page's foot, clear of the home indicator and Safari's toolbar;
      // on a phone, over a workbench's drawer or the tab bar's edge, never
      // over its canvas (styles.css sets --toast-lift). Pages with the footer
      // add its height, so a toast never covers its links on a short page
      // (--toast-footer).
      offset={{ bottom: restsAt("24px") }}
      mobileOffset={{ bottom: restsAt("16px") }}
      // Wide enough for a sentence and its button on one line (sonner's 356px
      // left "Schedule A" its last word on a second), and no wider than the
      // canvas it's over. A phone's is the screen's width (sonner's own).
      style={
        { "--width": "min(26rem, var(--toast-room, 100vw))" } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: `font-sans! bg-popover! text-fg! border-hairline! shadow-pop! text-sm! gap-3! py-1.5! md:py-2! pr-2! pl-3! items-center! ${RADIUS.containerForced}`,
          title: "font-normal! leading-snug! text-balance",
          description: "text-muted! text-xs!",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
