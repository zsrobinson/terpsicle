import { SunMoon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { type Theme, ThemeSchema } from "~/core/schema";
import { track } from "~/lib/analytics";
import {
  readThemePreference,
  setThemePreference,
  subscribeThemePreference,
} from "~/lib/theme";
import { ActionMenuSegments } from "~/ui/action-menu";

const OPTIONS: readonly { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * The theme, as one row of the account menu or its signed-out More menu
 * (docs/PRODUCT-MODEL.md §2.5): System, Light and Dark in a segmented
 * control, not a submenu. The menu stays open, so the change shows under it.
 */
export function ThemeMenuItems() {
  const theme = useThemePreference();
  return (
    <ActionMenuSegments
      label="Theme"
      icon={<SunMoon aria-hidden="true" className="text-muted" />}
      value={theme}
      options={OPTIONS}
      onValueChange={(value) => {
        const parsed = ThemeSchema.safeParse(value);
        if (!parsed.success || parsed.data === theme) return;
        setThemePreference(parsed.data);
        track("theme_changed", { preference: parsed.data });
      }}
    />
  );
}

/** The theme picked on any page (its saved copy is the truth, theme.ts). */
function useThemePreference() {
  return useSyncExternalStore(
    subscribeThemePreference,
    readThemePreference,
    () => "system" as const,
  );
}
