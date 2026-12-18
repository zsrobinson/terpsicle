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
  /**
   * Who sees its row: everyone, the signed-in, or the signed-in with seat
   * alerts on (`flags.seatAlerts`).
   */
  readonly shows: "always" | "signed-in" | "seat-alerts";
  /** The group its row is listed under on /settings. */
  readonly group: SettingsGroupId;
};

export type SettingsGroupId = "account" | "notifications" | "schedule";

/** /settings' groups, in the list's order, and the label over each. */
export const SETTINGS_GROUPS: readonly {
  id: SettingsGroupId;
  title: string;
}[] = [
  { id: "account", title: "Account and data" },
  { id: "notifications", title: "Reminders and alerts" },
  { id: "schedule", title: "Schedule" },
];

/** In the list's order. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: "account",
    path: "/settings/account",
    title: "Account",
    icon: UserRound,
    shows: "always",
    group: "account",
  },
  {
    id: "notifications",
    path: "/settings/notifications",
    title: "Notifications",
    icon: Bell,
    shows: "signed-in",
    group: "notifications",
  },
  {
    id: "seat-alerts",
    path: "/settings/seat-alerts",
    title: "Seat alerts",
    icon: Bell,
    filled: true,
    shows: "seat-alerts",
    group: "notifications",
  },
  {
    id: "travel-times",
    path: "/settings/travel-times",
    title: "Travel times",
    icon: Route,
    shows: "always",
    group: "schedule",
  },
  {
    id: "connected-apps",
    path: "/settings/connected-apps",
    title: "Connected apps",
    icon: Plug,
    shows: "signed-in",
    group: "account",
  },
  {
    id: "your-data",
    path: "/settings/your-data",
    title: "Your data",
    icon: Database,
    shows: "always",
    group: "account",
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
