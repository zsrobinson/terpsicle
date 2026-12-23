// The query keys of the notification settings and devices (./settings-queries).
// Apart, so what only marks them stale (connecting ELMS, the ask's Turn on)
// doesn't load their code.

export const settingsKeys = {
  /** Everything here: what signing out forgets. */
  all: ["notification-settings"] as const,
  settings: ["notification-settings", "settings"] as const,
  devices: ["notification-settings", "devices"] as const,
  /** The removals' mutations, pending while Undo's toast shows. */
  remove: ["notification-settings", "devices", "remove"] as const,
};
