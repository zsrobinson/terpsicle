import { BetaChip } from "~/components/beta";
import { Logo } from "~/components/brand/logo";
import { LazyTooltip } from "~/components/lazy-tooltip";
import { SCHEDULE_PATH, STAY_PARAM } from "~/core/routing";
import { useAccount } from "~/features/auth/account-store";
import { ContactEmail } from "~/features/site/contact-email";
import { lazyComponent } from "~/lib/lazy-component";
import { Button } from "~/ui/button";
import { AppLink } from "./app-link";

// The marketing page's header and footer.

// Only a signed-in visitor at `/?stay` sees the account menu, so its code loads
// when they do, not with the page (scripts/check-bundle.ts). "Sign in" holds
// the place, unseen, while it comes, so the way back in and the avatar arrive
// together; if it doesn't arrive, "Open Terpsicle" stands alone until it does
// (~/lib/lazy-component), never an error.
const SignedIn = lazyComponent<object>(
  () =>
    import("~/features/auth/account-button").then(
      ({ AccountButton }) =>
        function SignedInWithMenu() {
          return (
            <>
              <OpenTerpsicle />
              <AccountButton />
            </>
          );
        },
    ),
  OpenTerpsicle,
  { Loading: () => <SignInLink hidden /> },
);

/**
 * Signed in, the header offers the way back in and the account, never "Sign
 * in", which reads as having been signed out. Until /api/me answers, "Sign in"
 * holds its place unseen, so it never flashes.
 */
export function MarketingHeader() {
  const status = useAccount((s) => s.status);
  return (
    // Large text, or 320px signed in: "Beta" goes first (it wraps out of its
    // one line), then the account goes under the name.
    <header className="mk-wrap flex min-h-14 flex-wrap items-center justify-between gap-x-2">
      <div className="flex h-7 min-w-0 shrink-0 grow basis-28 flex-wrap content-start items-center gap-2 overflow-clip [overflow-clip-margin:4px]">
        <LazyTooltip label="About Terpsicle">
          {/* ?stay: returning visitors would otherwise skip to the scheduler. */}
          <a href={`/?${STAY_PARAM}`} className="flex h-7 items-center">
            <Logo />
          </a>
        </LazyTooltip>
        <BetaChip Tooltip={LazyTooltip} />
      </div>
      <nav aria-label="Account" className="flex shrink-0 items-center gap-1">
        {status === "signed-in" ? (
          <SignedIn />
        ) : (
          <SignInLink hidden={status === "loading"} />
        )}
      </nav>
    </header>
  );
}

function OpenTerpsicle() {
  return (
    <LazyTooltip label="Back to your schedule">
      <Button variant="ghost" size="sm" render={<AppLink to={SCHEDULE_PATH} />}>
        Open Terpsicle
      </Button>
    </LazyTooltip>
  );
}

function SignInLink({ hidden }: { hidden: boolean }) {
  return (
    <LazyTooltip label="UMD accounts only: umd.edu or terpmail.umd.edu">
      <Button
        variant="ghost"
        size="sm"
        className={hidden ? "invisible" : undefined}
        render={<a href="/signin" />}
      >
        Sign in
      </Button>
    </LazyTooltip>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-hairline border-t py-4 text-muted text-xs">
      <div className="mk-wrap flex flex-wrap items-center gap-x-6 gap-y-3">
        <span className="text-fg">
          <Logo />
        </span>
        <LazyTooltip label="What Terpsicle keeps about you, and why">
          <a href="/privacy" className="mk-link hover:text-fg">
            Privacy
          </a>
        </LazyTooltip>
        <LazyTooltip label="How Terpsicle works, in plain words">
          <a href="/terms" className="mk-link hover:text-fg">
            Terms of use
          </a>
        </LazyTooltip>
        <span>
          Course data from Testudo. Reviews and grades from{" "}
          <LazyTooltip label="PlanetTerp, where the grade data and many reviews come from">
            <a href="https://planetterp.com" className="mk-link hover:text-fg">
              PlanetTerp
            </a>
          </LazyTooltip>
          .
        </span>
        <span>Not affiliated with the University of Maryland.</span>
        <span className="inline-flex flex-wrap items-center gap-2">
          Contact: <ContactEmail Tooltip={LazyTooltip} />
        </span>
      </div>
    </footer>
  );
}
