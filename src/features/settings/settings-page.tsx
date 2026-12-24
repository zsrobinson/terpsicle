import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { SIGN_IN_PITCH } from "~/core/auth";
import { useAccount } from "~/features/auth/account-store";
import { deletionDay } from "~/features/auth/settings-account";
import { lazyComponent } from "~/lib/lazy-component";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";
import { RADIUS } from "~/ui/radius";
import {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  type SettingsSection,
  type SettingsSectionId,
  visibleSections,
} from "./sections";

// Two lines load after the list: Settings' first load carries neither
// Dexie nor the app's stores (scripts/check-bundle.ts). Until they're here,
// and if they can't be, the row says what it's for.
const words = ({ fallback }: { fallback: string }) => fallback;
const SavedTravelSummary = lazyComponent(
  () =>
    import("~/features/travel/saved-travel").then((m) => m.SavedTravelSummary),
  words,
  { Loading: words },
);
const WatchCountLine = lazyComponent(
  () => import("~/features/alerts/watch-count").then((m) => m.WatchCountLine),
  words,
  { Loading: words },
);

const TRAVEL_FALLBACK = "Your pace, extra time per trip and routes";
const WATCHING_FALLBACK = "The sections you're watching for a seat";

/**
 * `/settings`: Settings' sections, each its own page (docs/decisions.md,
 * "Settings is a list of sections"), in three groups. Each row is the section's
 * icon in a quiet tile, its name, a line on where it stands, and a chevron; the
 * whole row is the link. The sections that need an account show once you're
 * signed in.
 */
export function SettingsPage() {
  const status = useAccount((s) => s.status);
  const seatAlerts = useAccount((s) => s.flags.seatAlerts);
  // While the account answers, every row is drawn and CSS shows the ones
  // this browser had last time (~/lib/boot-hints), so the rows below them
  // don't drop as Notifications, Seat alerts and Connected apps arrive.
  const loading = status === "loading";
  const sections = loading
    ? SETTINGS_SECTIONS
    : visibleSections({ signedIn: status === "signed-in", seatAlerts });
  return (
    <ProductPage width="text">
      <PageHeader size="reading" title="Settings" />
      <nav
        aria-label="Settings"
        aria-busy={status === "loading"}
        className="flex flex-col gap-8"
      >
        {SETTINGS_GROUPS.map((group) => {
          const rows = sections.filter((s) => s.group === group.id);
          if (rows.length === 0) return null;
          return (
            <PageSection
              key={group.id}
              size="reading"
              aria-labelledby={`settings-${group.id}`}
              title={<span id={`settings-${group.id}`}>{group.title}</span>}
              // A group whose rows all wait on the account shows with them.
              className={
                loading && rows.every((r) => r.shows !== "always")
                  ? HELD_GROUP
                  : undefined
              }
            >
              <RowList as="ul" divided inset="tile" edge="column">
                {rows.map((section) => (
                  <SectionRow
                    key={section.id}
                    section={section}
                    className={loading ? HELD_ROW[section.shows] : undefined}
                  />
                ))}
              </RowList>
            </PageSection>
          );
        })}
      </nav>
    </ProductPage>
  );
}

/** A row's place while the account answers: shown where it was last time. */
const HELD_ROW: Record<SettingsSection["shows"], string | undefined> = {
  always: undefined,
  "signed-in": "hidden [:root[data-boot-account=in]_&]:flex",
  "seat-alerts":
    "hidden [:root[data-boot-account=in][data-boot-seat-alerts]_&]:flex",
};

/** A group all of whose rows wait on the account, held as they are. */
const HELD_GROUP = "hidden [:root[data-boot-account=in]_&]:flex";

function SectionRow({
  section,
  className,
}: {
  section: SettingsSection;
  className?: string;
}) {
  const Icon = section.icon;
  const lineId = useId();
  // No tooltip: the name and the line under it say what's there (RULES §7).
  return (
    <ListRow
      as="li"
      className={className}
      lead={
        <span
          className={cn(
            "flex size-8 items-center justify-center bg-hover text-muted",
            RADIUS.control,
          )}
        >
          <Icon
            size={16}
            aria-hidden="true"
            fill={section.filled ? "currentColor" : "none"}
          />
        </span>
      }
      secondary={
        <span id={lineId}>
          <SectionLine id={section.id} />
        </span>
      }
      trail={
        <ChevronRight size={16} aria-hidden="true" className="text-muted" />
      }
    >
      {/* The whole row answers: the link covers it. Its name is
          the section's; the line under it, where it stands, describes it. */}
      <Link
        to={section.path}
        aria-describedby={lineId}
        data-settings-section={section.id}
        className={cn("font-medium text-fg", ROW_COVER)}
      >
        <span data-section-title="">{section.title}</span>
      </Link>
    </ListRow>
  );
}

/** The line under a row's name: where that section stands. */
function SectionLine({ id }: { id: SettingsSectionId }): ReactNode {
  switch (id) {
    case "account":
      return <AccountLine />;
    case "notifications":
      return "Choose what Terpsicle sends you, and where";
    case "seat-alerts":
      return <SeatAlertsLine />;
    case "travel-times":
      return <TravelLine />;
    case "connected-apps":
      return "The apps that can act for you";
    case "your-data":
      return <YourDataLine />;
  }
}

/**
 * A line until the account answers: the words this browser last saw, as the
 * held rows are (~/lib/boot-hints). The longer one runs to two lines on a
 * phone, so the answer swapping them moved every row under it.
 */
function LineWhileLoading({
  out,
  in: signedIn,
}: {
  out: string;
  in: string;
}): ReactNode {
  return (
    <>
      <span className="[:root[data-boot-account=in]_&]:hidden">{out}</span>
      <span className="hidden [:root[data-boot-account=in]_&]:inline">
        {signedIn}
      </span>
    </>
  );
}

/** Who's signed in; signed out, what signing in adds. */
function AccountLine() {
  const status = useAccount((s) => s.status);
  const signInOn = useAccount((s) => s.flags.signIn);
  const user = useAccount((s) => s.user);
  const deleteAfter = useAccount((s) => s.deleteAfter);
  if (status === "signed-in" && user)
    return (
      <span data-private="" className="block truncate">
        {user.name} · {user.email}
      </span>
    );
  if (status === "loading")
    return (
      <LineWhileLoading
        out={SIGN_IN_PITCH}
        in="Your name, email and directory ID"
      />
    );
  if (deleteAfter)
    return `Deleting on ${deletionDay(deleteAfter)}. Sign in to keep it.`;
  return signInOn ? SIGN_IN_PITCH : "Signing in isn't available yet.";
}

/** How many sections you're watching. */
function SeatAlertsLine() {
  return <WatchCountLine fallback={WATCHING_FALLBACK} />;
}

/** "Typical pace · +2 min a trip · standard routes", as Problems' Walks say it. */
function TravelLine() {
  return <SavedTravelSummary fallback={TRAVEL_FALLBACK} />;
}

function YourDataLine() {
  const status = useAccount((s) => s.status);
  if (status === "loading") return <LineWhileLoading {...YOUR_DATA_LINE} />;
  return status === "signed-in" ? YOUR_DATA_LINE.in : YOUR_DATA_LINE.out;
}

const YOUR_DATA_LINE = {
  in: "Download it, add a file back, or delete your account",
  out: "Download it, or add a file back",
} as const;
