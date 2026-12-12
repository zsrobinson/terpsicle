import { Toaster as Sonner, type ToasterProps } from "sonner";
import { RADIUS } from "~/ui/radius";
import { NOTE_MS } from "~/ui/toast";

// Pop-up messages (undo, errors). Themed from our tokens; `theme="system"`
// only picks sonner's icon set, colors come from the CSS variables. Sonner's
// own stylesheet sets a system font stack and roomy padding, so the app font
// and the prototype's compact toast (12.5px, py-2 pr-2 pl-3) are forced here.
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="system"
      position="bottom-center"
      // Twice sonner's default, so a message can be read to the end (WCAG
      // 2.2.1); hovering holds it. Undo toasts set their own (`~/ui/toast`).
      duration={NOTE_MS}
      // Above a workbench drawer on a phone, at rest or half open, not over
      // its tabs or panel: styles.css sets --toast-lift while one is there.
      // Elsewhere, clear of the home indicator and Safari's toolbar. Pages
      // with the footer add its height, so a toast never covers its links
      // on a short page (styles.css sets --toast-footer).
      offset={{
        bottom:
          "calc(var(--toast-lift, calc(24px + var(--safe-bottom))) + var(--toast-footer, 0px))",
      }}
      mobileOffset={{
        bottom:
          "calc(var(--toast-lift, calc(16px + var(--safe-bottom))) + var(--toast-footer, 0px))",
      }}
      toastOptions={{
        classNames: {
          // A card's corner (R3), not a pill's: a toast can take two lines.
          toast: `font-sans! bg-raised! text-fg! border-fg/5! shadow-lg! text-sm! gap-3! py-2! pr-2! pl-3! items-center! ${RADIUS.containerForced}`,
          title: "font-normal! leading-snug!",
          description: "text-muted! text-xs!",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
