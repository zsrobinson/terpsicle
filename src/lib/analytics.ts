// Anonymous product analytics (PostHog). What we track and why:
// docs/ANALYTICS.md. Add every new event to `AnalyticsEvents` first.

import { createClientOnlyFn } from "@tanstack/react-start";
import type { CalloutId } from "~/core/home/callouts";
import type {
  ConnectionVerdict,
  ExtraMinutes,
  InstallTrigger,
  ModerationKind,
  Pace,
  ProblemFix,
  ProblemKind,
  PushAskMoment,
  RailTab,
  RankBy,
  RankFactor,
  Relaxable,
  ReportReason,
  SignInError,
  TermId,
  TermStatus,
  Theme,
  TodoConnectReason,
  TravelMode,
  Wildcard,
} from "~/core/schema";
import type { FeedbackProduct, FeedbackSendKind } from "~/core/schema/feedback";
import type { FourYearProblemKind } from "~/core/schema/four-year";
import type { InboxType } from "~/core/schema/notifications";
import { type ClientConfig, clientConfig, type DataSource } from "./config";
import type { startPostHog } from "./posthog-client";
import type { ProductId } from "./products";

type NoProperties = Record<string, never>;

/** Every client event and its properties, in one place. Why each exists: docs/ANALYTICS.md. */
export interface AnalyticsEvents {
  app_loaded: { dataSource: DataSource };
  plan_created: { source: "empty" | "copy" | "generate" | "shared" };
  plan_deleted: NoProperties;
  plan_renamed: { via: "menu" | "double-click" };
  plan_made_main: { via: "menu" | "panel" };
  tab_opened: { tab: RailTab; via: "click" | "shortcut" };
  sidebar_collapsed: NoProperties;
  term_switched: { status: TermStatus };
  theme_changed: { preference: Theme };
  undo_used: { via: "shortcut" | "toast" | "menu" | "place" };
  shared_link_opened: { outcome: "ok" | "invalid" | "newer-version" };
  shared_plan_saved: { droppedSections: number };
  section_switched: { via: "ghost" | "list" | "keyboard" };
  block_created: { via: "drag" | "form" };
  course_color_changed: NoProperties;
  course_removed: { via: "menu" | "details" };
  course_saved_for_later: { via: "menu" | "details" };
  problem_opened: { kind: ProblemKind };
  problem_fix_applied: { kind: ProblemFix["kind"]; problem: ProblemKind };
  export_codes_copied: { count: number };
  share_link_copied: { product: "schedule" | "plan" };
  share_link_shared: { product: "schedule" | "plan" };
  /** Schedule's week as a picture: copied, sent from a share sheet, or saved. */
  share_picture_made: { via: "clipboard" | "share-sheet" | "download" };
  four_year_shared_opened: { outcome: "ok" | "invalid" | "newer-version" };
  four_year_shared_saved: NoProperties;
  registration_code_copied: NoProperties;
  ics_downloaded: { events: number };
  registration_item_checked: NoProperties;
  seat_watch_started: { signedInFirst: boolean };
  seat_watch_stopped: NoProperties;
  first_visit_path_chosen: { path: "build" | "generate" };
  deep_link_opened: { outcome: "ok" | "unknown-term" };
  catalog_loaded: {
    termId: TermId;
    fromCache: boolean;
    deptsFetched: number;
    ms: number;
  };
  catalog_load_failed: {
    termId: TermId | null;
    reason: "missing" | "network" | "invalid" | "timeout" | "newer-data";
  };
  generate_run: {
    /** Courses listed by code (a wildcard's matches aren't counted). */
    courses: number;
    /** Each wildcard's kind, one entry per wildcard item. */
    wildcards: Wildcard["kind"][];
    /** The must-haves that narrowed the search, by name. */
    mustHaves: Relaxable[];
    rankBy: RankBy["preset"];
    /** The preference the plans were ranked by (one, since Prefer is one choice). */
    preferences: RankFactor[];
    results: number;
    durationMs: number;
    /** Stopped at the step budget ("Showing the best 200"). */
    truncated: boolean;
    /** Started from a suggested relaxation. */
    relaxed: boolean;
    /** Started by a filter or Prefer changing after an earlier run (live results). */
    live: boolean;
  };
  generate_result_previewed: { rank: number };
  generate_plans_saved: { count: number };
  /** Prefer set to a new factor. */
  generate_preference_changed: { factor: RankFactor };
  /** A filter turned on, off or changed. */
  generate_filter_changed: { filter: Relaxable; on: boolean };
  generate_relaxation_applied: { constraint: Relaxable };
  /** Debounced; the query's length only, never its text. */
  search_performed: { queryLength: number; results: number; filtered: boolean };
  search_filter_changed: {
    filter: "gen-eds" | "credits" | "fits" | "open-seats" | "level";
    /** `typed`: a filter token in the box ("DSNS "), or Backspace taking one off. */
    via: "chip" | "typed";
  };
  search_sorted: { sort: "relevance" | "code" | "rating" | "seats" };
  /** 0-based position in the results. */
  search_result_opened: { position: number };
  course_details_tab: { tab: "instructors" | "grades" | "about" | "sections" };
  course_added: { via: "details" | "ghost" };
  travel_settings_changed:
    | { setting: "pace"; value: Pace }
    | { setting: "accessible"; value: boolean }
    | { setting: "extraMinutes"; value: ExtraMinutes };
  travel_how_opened: NoProperties;
  /**
   * The keys shown: `hold`, ⌘ (Ctrl) held for the key badges; `list`, `?`
   * for every shortcut. Never which keys were pressed after.
   */
  keys_shown: { via: "hold" | "list" };
  connection_opened: { verdict: ConnectionVerdict };
  route_map_shown: { mode: TravelMode; hasGeometry: boolean };
  /** `menu`: the "Install app" item; otherwise the key moment (V2 §3.4). */
  install_prompt_shown: {
    trigger: InstallTrigger | "menu";
    platform: "ios" | "chromium";
  };
  install_prompt_result: {
    trigger: InstallTrigger | "menu";
    platform: "ios" | "chromium";
    outcome: "installed" | "dismissed";
  };
  pwa_installed: NoProperties;
  // Web push on a device (V2.md §11), from /settings/notifications.
  push_enabled: NoProperties;
  push_disabled: NoProperties;
  // The bell (V2.md §6.7): opened, and which kind of row was opened from
  // it. Never the words, the course or who.
  notifications_opened: NoProperties;
  notification_opened: { type: InboxType };
  /** Asking to turn notifications on at a moment (V2 §6.7): which, and how. */
  push_ask_shown: {
    moment: PushAskMoment;
    kind: "card" | "iphone-setup" | "home-screen";
  };
  push_ask_result: {
    moment: PushAskMoment;
    kind: "card" | "iphone-setup" | "home-screen";
    outcome: "on" | "dismissed" | "blocked" | "failed";
  };
  // The calendar feed (V2.md §6.7), from /settings/notifications. Never the
  // link or anything in it.
  calendar_feed_created: NoProperties;
  calendar_feed_reset: NoProperties;
  // Identity (V2.md §11). Never the user, their name, email or directory ID.
  signin_started: {
    from:
      | "topbar"
      | "settings"
      | "signin-page"
      | "undo"
      | "reviews"
      | "chat"
      | "todo"
      | "seat-watch";
  };
  signin_completed: { firstOnDevice: boolean };
  signin_failed: { reason: SignInError };
  signed_out: { removedLocal: boolean };
  account_deletion_requested: NoProperties;
  // Your data (docs/DATA.md §5.6), from Settings: where the file came from,
  // and counts only, never names, courses or grades.
  data_downloaded: { from: "account" | "browser" };
  data_file_added: { plans: number; fourYear: number; tasks: number };
  data_file_undone: NoProperties;
  // Plan sync (V2.md §11): counts only, never plan names or courses.
  sync_first_sign_in: { uploaded: number; renamed: number; copies: number };
  // Reviews (V2.md §11). Never a review, instructor or course on writing events.
  reviews_page_viewed: { page: "home" | "instructor" | "course" };
  review_form_opened: NoProperties;
  review_submitted: { outcome: "published" | "held" | "rejected" };
  report_created: { surface: ModerationKind; reason: ReportReason };
  // Terpsicle Todo (V3.md §6). Never a title, course, date or anything from
  // the feed: outcomes and counts only.
  todo_connect_result:
    | { outcome: "connected" | "invalid-link" }
    | {
        outcome: "unreachable" | "not-a-calendar";
        /** A fixed code (`timeout`, `http-404`, `not-recognized`, …), never the link. */
        reason: TodoConnectReason;
      };
  todo_disconnected: NoProperties;
  todo_item_checked: {
    done: boolean;
    /** `week`: a card on a desktop's week; `list`: a phone's rows. */
    via: "list" | "week" | "home";
  };
  todo_file_imported: { items: number; skipped: number };
  /** `typed`: the composer recognized a date, time or course in the words. */
  todo_task_added: {
    date: boolean;
    time: boolean;
    course: boolean;
    typed: boolean;
  };
  // Terpsicle Plan (V3.md §6). Never a course code, grade, GPA or a
  // course's credits: which ways in and which controls get used.
  four_year_created: { source: "empty" | "template" | "import" | "copy" };
  four_year_course_added: {
    via: "search" | "column" | "wildcard-resolve" | "schedule";
  };
  four_year_course_moved: { via: "drag" | "menu" };
  four_year_wildcard_added: { kind: "pattern" | "gen-ed" };
  four_year_wildcard_resolved: { kind: "pattern" | "gen-ed" };
  four_year_problem_opened: { kind: FourYearProblemKind };
  four_year_problem_fix_applied: { kind: FourYearProblemKind };
  /** One tap for every fix of a kind; `count` is how many blocks it removed. */
  four_year_problems_fixed_together: {
    kind: FourYearProblemKind;
    count: number;
  };
  four_year_details_saved: {
    genEds: number;
    countsAs: boolean;
    of: "course" | "credit";
  };
  four_year_handoff: { outcome: "created-plan" | "opened-plan" | "generated" };
  // Every "View …" link between products (V3.md §6): product ids only,
  // never the course, term or item it leads to.
  cross_link_clicked: { from: ProductId; to: ProductId };
  // Home, the installed app's start page (V3.md §1.5): which product a
  // link led into, never the course, room or item behind it.
  home_link_clicked: { to: ProductId };
  // Its setup callouts: which get followed or closed, never who or what else.
  home_callout_followed: { callout: CalloutId };
  home_callout_dismissed: { callout: CalloutId };
  // The transcript import: counts and a boolean, never what was pasted.
  transcript_parsed: {
    recognized: boolean;
    lines: number;
    choices: number;
    skipped: number;
  };
  transcript_imported: { lines: number };
  // Which sample plan, by its id ("cmsc-2026"), never what's in it.
  template_applied: { template: string };
  // Feedback (docs/FEEDBACK.md): which boxes were on, never the words.
  feedback_opened: { product: FeedbackProduct };
  feedback_sent: {
    kind: FeedbackSendKind;
    product: FeedbackProduct;
    hasScreenshot: boolean;
    withContext: boolean;
    reply: boolean;
  };
  feedback_undone: NoProperties;
  // The coffee button (src/features/coffee): whether anyone opens it, and
  // follows it out. Nothing about who.
  coffee_opened: NoProperties;
  coffee_link_clicked: { via: "popover" | "menu" };
}
export type AnalyticsEvent = keyof AnalyticsEvents;

/**
 * The only host that reports. Localhost, PR previews (*.workers.dev) and
 * anything else stay out of the numbers.
 */
export const ANALYTICS_HOST = "terpsicle.com";

/** Only real visits to terpsicle.com, never fixtures, tests or other hosts. */
export function analyticsEnabled(
  config: Pick<ClientConfig, "mode" | "dataSource" | "posthogToken">,
  hostname: string,
): boolean {
  return (
    config.posthogToken !== undefined &&
    config.dataSource !== "mock" &&
    config.mode === "production" &&
    hostname === ANALYTICS_HOST
  );
}

type Pending = { event: AnalyticsEvent; properties: object };

/** Browser only, so the Worker's build leaves PostHog's browser SDK out. */
const loadPostHog = createClientOnlyFn(() => import("./posthog-client"));

let client: ReturnType<typeof startPostHog> | undefined;
let loading = false;
// The account boot and sign-in error effects can run before the route's
// effect or the first idle callback.
const pending: Pending[] = [];

/**
 * Loads PostHog (its own chunk, so disabled environments never download it)
 * and flushes events tracked while it loaded. Safe to call more than once.
 */
export async function initAnalytics(): Promise<void> {
  if (client || loading || typeof window === "undefined") return;
  if (!analyticsEnabled(clientConfig, window.location.hostname)) return;
  const token = clientConfig.posthogToken;
  if (!token) return;

  loading = true;
  try {
    const { startPostHog } = await loadPostHog();
    client = startPostHog(token);
    for (const { event, properties } of pending)
      client.capture(event, properties);
  } catch {
    // A blocked or offline analytics chunk must never break the app.
  } finally {
    pending.length = 0;
    loading = false;
  }
}

let trackListener: ((event: string, properties: object) => void) | undefined;

/**
 * Hears every `track()`, PostHog or not: the feedback activity log
 * (./activity-log-boot.tsx). A hook rather than an import, so this module stays
 * small on every page.
 */
export function onTrack(
  listener: ((event: string, properties: object) => void) | null,
): void {
  trackListener = listener ?? undefined;
}

export function track<E extends AnalyticsEvent>(
  event: E,
  properties: AnalyticsEvents[E],
): void {
  // Into the page's own activity log too, for feedback (PostHog or not).
  trackListener?.(event, properties);
  if (client) client.capture(event, properties);
  else if (
    typeof window !== "undefined" &&
    pending.length < 100 &&
    analyticsEnabled(clientConfig, window.location.hostname)
  )
    pending.push({ event, properties });
}
