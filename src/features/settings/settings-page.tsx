import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import { SectionHeader } from "~/components/panel";
import { SIGN_IN_PITCH } from "~/core/auth";
import { useAccount } from "~/features/auth/account-store";
import { deletionDay } from "~/features/auth/settings-account";
import { SitePage } from "~/features/site/site-page";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";
import {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  type SettingsSection,
  type SettingsSectionId,
  visibleSections,
} from "./sections";

// Two lines load after the list: Settings' first load carries neither
// Dexie nor the app's stores (scripts/check-bundle.ts).
const SavedTravelSummary = lazy(() =>
  import("~/features/travel/saved-travel").then((m) => ({
    default: m.SavedTravelSummary,
  })),
);
const WatchCountLine = lazy(() =>
  import("~/features/alerts/watch-count").then((m) => ({
    default: m.WatchCountLine,
  })),
);

const TRAVEL_FALLBACK = "Your pace, extra time per trip and routes";
const WATCHING_FALLBACK = "The sections you're watching for a seat";

/**
 * `/settings`: Settings' sections, each its own page (docs/decisions.md,
 * "Settings is a list of sections"), in three groups under the kit's
 * section labels. Each row is the section's icon in a quiet tile, its name,
 * a line on where it stands, and a chevron; the whole row is the link.
 * Two-line rows, so a hairline between them, inset to the words (RULES §8).
 * The sections that need an account show once you're signed in.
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
    <SitePage layout="text">
      <PageHeader size="reading" title="Settings" />
      <nav
        aria-label="Settings"
        aria-busy={status === "loading"}
        className="flex flex-col gap-6"
      >
        {SETTINGS_GROUPS.map((group) => {
          const rows = sections.filter((s) => s.group === group.id);
          if (rows.length === 0) return null;
          return (
            <section
              key={group.id}
              aria-labelledby={`settings-${group.id}`}
              // A group whose rows all wait on the account shows with them.
              className={
                loading && rows.every((r) => r.shows !== "always")
                  ? HELD_ROW["signed-in"]
                  : undefined
              }
            >
              <SectionHeader
                flush
                level={2}
                title={<span id={`settings-${group.id}`}>{group.title}</span>}
              />
              {/* Hover glides from row to row (~/ui/glide). */}
              <div className={cn(GLIDE_GROUP, "-mx-2")}>
                <GlideFill />
                <ul className="flex flex-col">
                  {rows.map((section) => (
                    <li
                      key={section.id}
                      className={cn(
                        // The hairline over every row but the first, from
                        // the words' edge (the tile's 32px and its gap in)
                        // to the row's end, in the middle of the 4px gap.
                        "relative not-first:before:absolute not-first:before:-top-0.5 not-first:before:right-2 not-first:before:left-13 not-first:before:h-px not-first:before:bg-hairline",
                        loading ? HELD_ROW[section.shows] : undefined,
                      )}
                    >
                      <SectionRow section={section} />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          );
        })}
      </nav>
    </SitePage>
  );
}

/** A row's place while the account answers: shown where it was last time. */
const HELD_ROW: Record<SettingsSection["shows"], string | undefined> = {
  always: undefined,
  "signed-in": "hidden [:root[data-boot-account=in]_&]:block",
  "seat-alerts":
    "hidden [:root[data-boot-account=in][data-boot-seat-alerts]_&]:block",
};

function SectionRow({ section }: { section: SettingsSection }) {
  const Icon = section.icon;
  // No tooltip: the name and the line under it say what's there (RULES §7).
  return (
    <Link
      to={section.path}
      data-settings-section={section.id}
      // Rhea's item: the list's gliding fill on hover, inset like the
      // heading's rule on both sides, and the same weak fill where it's the
      // page you're on, its name in medium (RULES §8). No rules between rows.
      className={cn(
        "group block text-fg transition-colors data-[status=active]:bg-hover-weak",
        RADIUS.rowMulti,
      )}
    >
      <ListRow
        className="mx-0 px-2"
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
        secondary={<SectionLine id={section.id} />}
        trail={
          <ChevronRight size={16} aria-hidden="true" className="text-muted" />
        }
      >
        <span data-section-title="" className="font-medium text-sm">
          {section.title}
        </span>
      </ListRow>
    </Link>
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
  if (status === "loading") return "Your name, email and directory ID";
  if (deleteAfter)
    return `Deleting on ${deletionDay(deleteAfter)}. Sign in to keep it.`;
  return signInOn ? SIGN_IN_PITCH : "Signing in isn't available yet.";
}

/** How many sections you're watching. */
function SeatAlertsLine() {
  return (
    <Suspense fallback={WATCHING_FALLBACK}>
      <WatchCountLine fallback={WATCHING_FALLBACK} />
    </Suspense>
  );
}

/** "Typical pace · +2 min a trip · standard routes", as Problems' Walks say it. */
function TravelLine() {
  return (
    <Suspense fallback={TRAVEL_FALLBACK}>
      <SavedTravelSummary fallback={TRAVEL_FALLBACK} />
    </Suspense>
  );
}

function YourDataLine() {
  const signedIn = useAccount((s) => s.status === "signed-in");
  return signedIn
    ? "Download it, add a file back, or delete your account"
    : "Download it, or add a file back";
}
