import { useEffect, useRef } from "react";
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
      // Above a workbench drawer on a phone, at rest or half open, not over
      // its tabs or panel: styles.css sets --toast-lift while one is there.
      // Elsewhere, clear of the home indicator and Safari's toolbar. Pages
      // with the footer add its height, so a toast never covers its links
      // on a short page (styles.css sets --toast-footer). Above a canvas's
      // hint while one is up (src/lib/toasts-above-hint.ts).
      offset={{
        bottom:
          "calc(max(var(--toast-lift, calc(24px + var(--safe-bottom))), var(--toast-over-hint, 0px)) + var(--toast-footer, 0px))",
      }}
      mobileOffset={{
        bottom:
          "calc(max(var(--toast-lift, calc(16px + var(--safe-bottom))), var(--toast-over-hint, 0px)) + var(--toast-footer, 0px))",
      }}
      toastOptions={{
        classNames: {
          toast: `font-sans! bg-popover! text-fg! border-hairline! shadow-pop! text-sm! gap-3! py-2! pr-2! pl-3! items-center! ${RADIUS.containerForced}`,
          title: "font-normal! leading-snug!",
          description: "text-muted! text-xs!",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
