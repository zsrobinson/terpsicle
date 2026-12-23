import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { type SettingsSection, sectionForHash } from "./sections";

/**
 * `/settings`' old links: `/settings#watching` (seat-alert emails already sent)
 * goes on to that part's own page, in place of /settings in history. Returns
 * the section it's going to, so the list draws nothing meanwhile.
 *
 * After hydrating, not in the route's `beforeLoad`: the server never sees a
 * hash, so a redirect during the first render is a hydration error.
 */
export function useOldSettingsLink(): SettingsSection | null {
  const section = sectionForHash(useLocation({ select: (l) => l.hash }));
  const navigate = useNavigate();
  useEffect(() => {
    if (section) void navigate({ to: section.path, replace: true });
  }, [section, navigate]);
  return section;
}
