import type { CourseCode, CourseColor } from "~/core/schema";
import { sharePayloadFromPlan, shareUrl } from "~/core/share";
import { track } from "~/lib/analytics";
import type { CurrentPlan } from "~/state/hooks";
import { noteToast } from "~/ui/toast";
import { copyText } from "./clipboard";

/** The schedule on screen as a share link, with its blocks and colors (DATA.md §8). */
export function scheduleLink({
  plan,
  blocks,
  colors,
}: Pick<CurrentPlan, "plan" | "blocks" | "colors">): string {
  const planColors: Record<CourseCode, CourseColor> = {};
  for (const [code, color] of Object.entries(colors))
    if (color) planColors[code] = color;
  return shareUrl(
    window.location.origin,
    sharePayloadFromPlan(plan, blocks, planColors),
  );
}

/** Copies the link, for a menu: Share's popover shows it first. */
export async function copyScheduleLink(
  current: Pick<CurrentPlan, "plan" | "blocks" | "colors">,
): Promise<void> {
  if (!(await copyText(scheduleLink(current)))) return;
  noteToast("Copied link", { id: "share" });
  track("share_link_copied", { product: "schedule" });
}
