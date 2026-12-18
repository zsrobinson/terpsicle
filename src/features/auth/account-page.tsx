import type { ReactNode } from "react";
import { Mark } from "~/components/brand/mark";
import { SitePage } from "~/features/site/site-page";
import { Card } from "~/ui/card";
import { PageHeader } from "~/ui/page-header";

/**
 * The page for /signin and /auth/test: the kit's card in the 560 column
 * (`note`), centred under the bar, the way a sign-in is drawn everywhere:
 * Terpsicle's mark, the title, then what to do. The page's one task, so
 * nothing else is on the sheet but its footer (Privacy, Terms, AI agents,
 * About), which a sign-in is where people look for.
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
    <SitePage layout="note" footer>
      <Card className="gap-6 [--card-spacing:--spacing(6)] md:mt-4 md:[--card-spacing:--spacing(8)]">
        <div className="flex flex-col items-start gap-4">
          <Mark id="umbrella" size={40} />
          <PageHeader size="reading" title={title} />
        </div>
        <div
          aria-live="polite"
          aria-busy={busy}
          className="flex flex-col gap-4 text-base"
        >
          {children}
        </div>
        {foot ? (
          // Fine print on a page of words is 14px (docs/RULES.md §4).
          <div className="flex flex-col gap-3 border-hairline border-t pt-4 text-muted text-sm">
            {foot}
          </div>
        ) : null}
      </Card>
    </SitePage>
  );
}
