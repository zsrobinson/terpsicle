import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { sectionForHash } from "./sections";

/**
 * `/settings`' old links: `/settings#watching` (seat-alert emails already sent)
 * goes on to that part's own page, in place of /settings in history.
 *
 * After hydrating, not in the route's `beforeLoad`, and with the list drawn
 * meanwhile: the server never sees a hash, so a first render that went by it
 * is a hydration error.
 */
export function useOldSettingsLink(): void {
  const section = sectionForHash(useLocation({ select: (l) => l.hash }));
  const navigate = useNavigate();
  useEffect(() => {
    if (section) void navigate({ to: section.path, replace: true });
  }, [section, navigate]);
}
