import { redirect } from "@tanstack/react-router";
import {
  Bell,
  Database,
  type LucideIcon,
  Plug,
  Route,
  UserRound,
} from "lucide-react";

// Settings is a list of sections, each its own page (docs/decisions.md,
// "Settings is a list of sections"). This is the one list of them: the
// /settings rows, each page's title and the family bar's crumb
// (Settings › Seat alerts) all read it, so a name changes in one place.

export const SETTINGS_PATH = "/settings";

export type SettingsSectionId =
  | "account"
  | "notifications"
  | "seat-alerts"
  | "travel-times"
  | "connected-apps"
  | "your-data";

export type SettingsSection = {
  readonly id: SettingsSectionId;
  /** Its page, under /settings. */
  readonly path: `/settings/${SettingsSectionId}`;
  /** Its row's name, its page's title and the crumb's last step. */
  readonly title: string;
  readonly icon: LucideIcon;
  /** The glossary's "Watching" mark is a filled bell; Notifications' is plain. */
  readonly filled?: boolean;
  /** The row's tooltip: what you'll find there. */
  readonly tooltip: string;
  /**
   * Who sees its row: everyone, the signed-in, or the signed-in with seat
   * alerts on (`flags.seatAlerts`).
   */
  readonly shows: "always" | "signed-in" | "seat-alerts";
};

/** In the list's order. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: "account",
    path: "/settings/account",
    title: "Account",
    icon: UserRound,
    tooltip: "Your name, email and directory ID, and signing out",
    shows: "always",
  },
  {
    id: "notifications",
    path: "/settings/notifications",
    title: "Notifications",
    icon: Bell,
    tooltip:
      "Seat openings, Chat mentions and replies, Todo's Due tomorrow, and your devices",
    shows: "signed-in",
  },
  {
    id: "seat-alerts",
    path: "/settings/seat-alerts",
    title: "Seat alerts",
    icon: Bell,
    filled: true,
    tooltip: "The sections you're watching for a seat, and stopping one",
    shows: "seat-alerts",
  },
  {
    id: "travel-times",
    path: "/settings/travel-times",
    title: "Travel times",
    icon: Route,
    tooltip: "Your walking pace, extra time per trip and Accessible routes",
    shows: "always",
  },
  {
    id: "connected-apps",
    path: "/settings/connected-apps",
    title: "Connected apps",
    icon: Plug,
    tooltip: "The apps that can act for you, and disconnecting one",
    shows: "signed-in",
  },
  {
    id: "your-data",
    path: "/settings/your-data",
    title: "Your data",
    icon: Database,
    tooltip: "Download your data, add a file back, or delete your account",
    shows: "always",
  },
];

export function settingsSection(id: SettingsSectionId): SettingsSection {
  const section = SETTINGS_SECTIONS.find((s) => s.id === id);
  // The list above has every id: the type says so.
  if (!section) throw new Error(`No settings section "${id}"`);
  return section;
}

/** The section whose page is at `pathname`, if any. */
export function settingsSectionAt(pathname: string): SettingsSection | null {
  const path = pathname.replace(/\/+$/, "");
  return SETTINGS_SECTIONS.find((s) => s.path === path) ?? null;
}

/** The sections whose rows show, for who's signed in and what's on. */
export function visibleSections(who: {
  signedIn: boolean;
  seatAlerts: boolean;
}): readonly SettingsSection[] {
  return SETTINGS_SECTIONS.filter((s) =>
    s.shows === "always"
      ? true
      : s.shows === "signed-in"
        ? who.signedIn
        : who.signedIn && who.seatAlerts,
  );
}

/**
 * Where an old link to a part of the one long Settings page goes now:
 * `/settings#watching` (older seat-alert emails, bookmarks) is Seat alerts,
 * and `#connected-apps` Connected apps. `hash` with or without its `#`.
 */
export function sectionForHash(hash: string): SettingsSection | null {
  switch (hash.replace(/^#/, "")) {
    case "watching":
      return settingsSection("seat-alerts");
    case "connected-apps":
      return settingsSection("connected-apps");
    default:
      return null;
  }
}

/**
 * `/settings`' `beforeLoad`: an old link to a part of the long page goes on
 * to that part's own page, in place of /settings in history.
 */
export function redirectOldSettingsLink(hash: string): void {
  const section = sectionForHash(hash);
  if (section) throw redirect({ to: section.path, replace: true });
}
