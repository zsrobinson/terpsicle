import { useQueryClient } from "@tanstack/react-query";
import { useBootstrap } from "~/features/schedule/boot";
import { SettingsSectionPage } from "~/features/settings/section-page";
import { clientConfig } from "~/lib/config";
import { useTravel } from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { RowSkeleton } from "~/ui/skeleton";
import { TravelSettingsForm } from "./travel-settings";

/**
 * `/settings/travel-times` (SPEC §3.7), one of Settings' sections: your
 * pace, Accessible routes and extra time per trip, the same form as
 * Schedule's Walk settings. They're this browser's (and, signed in, your
 * account's) workspace settings, so the page loads the plans and prefs as
 * a course's page does, and saves each change the same way.
 */
export function TravelTimesPage() {
  useBootstrap(clientConfig, useQueryClient());
  const restored = useUi((s) => s.restored);
  const { travel } = useTravel();
  return (
    <SettingsSectionPage
      id="travel-times"
      busy={!restored}
      status="Schedule uses these for the time between your classes."
    >
      {restored ? (
        <TravelSettingsForm travel={travel} className="px-0 pt-0" />
      ) : (
        <RowSkeleton
          rows={3}
          inset={false}
          label="Loading your travel settings"
        />
      )}
    </SettingsSectionPage>
  );
}
