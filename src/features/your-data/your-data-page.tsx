import { useAccount } from "~/features/auth/account-store";
import {
  DeleteAccount,
  PendingDeletion,
} from "~/features/auth/settings-account";
import { SettingsSectionPage } from "~/features/settings/section-page";
import { settingsSection } from "~/features/settings/sections";
import { RowSkeleton } from "~/ui/skeleton";
import { YourDataSection } from "./your-data-section";

/**
 * `/settings/your-data` (docs/DATA.md §5.6), one of Settings' sections:
 * download everything as one file and add a file back, signed in or not,
 * and signed in, delete the account. Right after Delete, the day it goes
 * and signing in to keep it.
 */
export function YourDataPage() {
  const status = useAccount((s) => s.status);
  const todo = useAccount((s) => s.flags.todo);
  const deleteAfter = useAccount((s) => s.deleteAfter);
  return (
    <SettingsSectionPage id="your-data" busy={status === "loading"}>
      {status === "loading" ? (
        <RowSkeleton rows={2} inset={false} label="Loading your data" />
      ) : (
        <>
          {status === "signed-out" && deleteAfter ? (
            <PendingDeletion
              deleteAfter={deleteAfter}
              returnTo={settingsSection("your-data").path}
            />
          ) : null}
          <YourDataSection who={{ signedIn: status === "signed-in", todo }}>
            {status === "signed-in" ? <DeleteAccount /> : null}
          </YourDataSection>
        </>
      )}
    </SettingsSectionPage>
  );
}
