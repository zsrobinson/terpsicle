import type { ReactNode } from "react";
import { useAccount } from "~/features/auth/account-store";
import { SignInPanel } from "~/features/auth/sign-in-panel";
import { SitePage } from "~/features/site/site-page";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import {
  SETTINGS_PATH,
  type SettingsSectionId,
  settingsSection,
} from "./sections";

/**
 * One section of Settings as its own page (`/settings/account`, …): a
 * reading page in the site's frame, its title from the sections' list, and
 * Back to Settings over it. Its parts are the kit's `PageSection`s at the
 * reading size; a form lays each setting out as `SettingRow`s.
 */
export function SettingsSectionPage({
  id,
  status,
  busy = false,
  children,
}: {
  id: SettingsSectionId;
  /** The header's one status line. */
  status?: ReactNode;
  /** While what it shows is still loading. */
  busy?: boolean;
  children: ReactNode;
}) {
  const section = settingsSection(id);
  return (
    <SitePage layout="text">
      <PageHeader
        size="reading"
        title={section.title}
        back={{ label: "Settings", to: SETTINGS_PATH }}
        status={status}
      />
      <div aria-live="polite" aria-busy={busy} className="flex flex-col gap-8">
        {children}
      </div>
    </SitePage>
  );
}

/**
 * A signed-in section's page, signed out: why it needs an account, and the
 * way in, back to this page. Where signing in is off, it says so.
 */
export function SignInFirst({
  id,
  why,
}: {
  id: SettingsSectionId;
  why: string;
}) {
  const signInOn = useAccount((s) => s.flags.signIn);
  if (!signInOn)
    return <p className="text-muted">Signing in isn't available yet.</p>;
  return (
    <PageSection size="reading" title="Sign in first">
      <div className="flex flex-col gap-3">
        <p className="emph-secondary text-sm">{why}</p>
        <SignInPanel returnTo={settingsSection(id).path} from="settings" />
      </div>
    </PageSection>
  );
}
