import { cn } from "cn";
import type { ReactNode } from "react";
import { Mark } from "~/components/brand/mark";
import { SitePage } from "~/features/site/site-page";
import { PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";

/**
 * The page for /signin and /auth/test: one small card, centred under the
 * bar, the way a sign-in is drawn everywhere: Terpsicle's mark, the title,
 * then what to do. The page's one task, so nothing else is on the sheet.
 */
export function AccountPage({
  title,
  children,
  foot,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  /** Under a rule at the card's foot: the way back, fine print. */
  foot?: ReactNode;
  busy?: boolean;
}) {
  return (
    <SitePage layout="wide">
      <div
        className={cn(
          "mx-auto flex w-full max-w-[400px] flex-col gap-6 md:mt-8 md:border md:border-hairline md:p-8",
          RADIUS.container,
        )}
      >
        <div className="flex flex-col items-start gap-4">
          <Mark id="umbrella" size={40} />
          <PageHeader size="reading" title={title} />
        </div>
        <div
          aria-live="polite"
          aria-busy={busy}
          className="flex flex-col gap-4 text-sm"
        >
          {children}
        </div>
        {foot ? (
          <div className="flex flex-col gap-3 border-hairline border-t pt-4 text-muted text-xs">
            {foot}
          </div>
        ) : null}
      </div>
    </SitePage>
  );
}
