import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useMemo } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { termLabel } from "~/core/catalog/terms";
import {
  calloutThisVisit,
  homeStatusLine,
  homeTitle,
  isHomeEmpty,
  registeringTerm,
  type SetupCalloutId,
  setupCallouts,
  showsSignIn,
} from "~/core/home";
import { mainPlanFor } from "~/core/plans/main-plan";
import type { CourseCode } from "~/core/schema";
import { DEFAULT_WEEK_START } from "~/core/todo/weeks";
import { useAccount } from "~/features/auth/account-store";
import { chatUnreadQuery } from "~/features/chat/unread-query";
import { SitePage } from "~/features/site/site-page";
import { EmptyState } from "~/ui/empty-state";
import { PageHeader } from "~/ui/page-header";
import { SplitLayout } from "~/ui/split-layout";
import { HomeCallout, useDismissedCallouts } from "./callouts";
import { ChatSection } from "./chat-section";
import { PlanSection } from "./plan-section";
import { ReviewsSection } from "./reviews-section";
import { NextPlanSection } from "./schedule-section";
import { rememberHome, useHoldBelow, useHomeSnapshot } from "./snapshot";
import { TodaySection } from "./today-section";
import {
  useHomeAccount,
  useHomeCampus,
  useHomeClock,
  useHomeColors,
  useHomeLocal,
  useHomeTerms,
  useHomeTodo,
} from "./use-home";
import { WeekSection } from "./week-section";

// Home (docs/PRODUCT-MODEL.md §3, "/home"): Terpsicle's first place, where
// the installed app opens and the bar's wordmark goes. An index, not a
// dashboard: today, then one line from each farther distance. The date is
// the title. Two columns, the owner's "2/3 to current stuff and 1/3 to
// future stuff": Now (today's classes, this week's deadlines class by
// class, unread chat), then Next and beyond, near to far (the next term's
// plan, the four-year plan, instructors to review). A phone stacks them in
// that order.
//
// Its shape is settled before the first paint, from this device: the
// plans, the account's last answer, and Home's snapshot of the last visit
// (./snapshot), so whatever loads after fills rows already held for it and
// pushes nothing. At most one callout: signed out, the one for signing in,
// in place of the account's parts; signed in, one setup callout, the one
// the last visit chose, at the end. One that only now applies waits for
// the next visit.

export function HomePage() {
  const clock = useHomeClock();
  const local = useHomeLocal();
  const { tags, calendars, settled } = useHomeTerms(clock.today);
  const snapshot = useHomeSnapshot();
  const { signedIn, known, flags } = useHomeAccount();
  // Laid out from the last answer; asked for once /api/me says so.
  const live = useAccount((s) => s.status === "signed-in");
  // Walking times are worth the routes file only with a plan for this term
  // (today's walks) or the next (its problems: a tight connection is one,
  // so Next counted without them said 14 where the bar said 18; review
  // round 12).
  const campus = useHomeCampus(
    local?.plans.some((p) => p.termId === tags.now || p.termId === tags.next) ??
      false,
  );
  // Todo's weeks, Monday to Sunday (docs/decisions.md, "Todo is one week").
  const weekStart = DEFAULT_WEEK_START;

  const todoShown = signedIn && flags.todo;
  const todo = useHomeTodo(clock.today, live && flags.todo);
  const chatTerm = tags.now ?? tags.next;
  const chatShown = signedIn && flags.chat !== "off" && chatTerm !== null;
  // Chat's own copy of the counts, asked for every minute while Home is on
  // screen; a Chat page earlier in this visit already has it.
  const rooms = useQuery({
    ...chatUnreadQuery(chatTerm),
    enabled: live && chatShown,
  });
  const dismissed = useDismissedCallouts();

  const nowPlan =
    local && tags.now
      ? mainPlanFor(tags.now, local.plans, local.mainPlans)
      : null;
  const nextPlan =
    local && tags.next
      ? mainPlanFor(tags.next, local.plans, local.mainPlans)
      : null;
  const empty = local !== null && isHomeEmpty(local);
  const todoReady = todo.phase === "ready";

  // One color per course across the page: Today's classes, the week's and chat's.
  const codes: CourseCode[] = [
    ...(nowPlan?.courses.map((c) => c.courseCode) ?? []),
    ...(todoReady
      ? todo.items.flatMap((i) => {
          const code = todo.course(i).code;
          return code ? [code] : [];
        })
      : []),
    ...(rooms.data?.map((r) => r.courseCode) ?? []),
  ];
  const colors = useHomeColors(codes, todo.scheduler);

  // Signed out: one callout for what signing in adds. Until the closed
  // callouts are read, the last visit's word: it showed, unless that visit
  // settled on none.
  const signIn =
    !signedIn &&
    flags.signIn &&
    (dismissed
      ? showsSignIn({ signedIn, signInOn: flags.signIn }, dismissed)
      : snapshot.callout !== null);

  // The setup callouts that apply, once everything they hang on is known;
  // null until then.
  const candidates = useMemo((): readonly SetupCalloutId[] | null => {
    if (local === null || !settled || dismissed === null || !known) return null;
    if (!live) return [];
    if (flags.todo && todo.phase !== "ready" && todo.phase !== "failed")
      return null;
    if (chatShown && rooms.isPending) return null;
    return setupCallouts(
      {
        todo: flags.todo
          ? { connected: todoReady ? todo.connected : null }
          : null,
        chat: chatShown
          ? { active: rooms.isSuccess ? rooms.data.length > 0 : null }
          : null,
        plan: flags.plan ? { hasPlan: local.fourYear !== null } : null,
        nextTerm: tags.next
          ? {
              termId: tags.next,
              planned: (nextPlan?.courses.length ?? 0) > 0,
            }
          : null,
        now: tags.now,
      },
      dismissed,
      clock.today,
    );
  }, [
    local,
    settled,
    dismissed,
    known,
    live,
    flags,
    todo.phase,
    todoReady,
    todo.connected,
    chatShown,
    rooms.isPending,
    rooms.isSuccess,
    rooms.data,
    tags,
    nextPlan,
    clock.today,
  ]);
  const setup =
    signedIn && !empty ? calloutThisVisit(snapshot.callout, candidates) : null;

  // What the next visit starts with, once this one knows.
  const nextVisit =
    local === null || !known
      ? undefined
      : !signedIn
        ? dismissed === null
          ? undefined
          : signIn
            ? "sign-in"
            : null
        : empty
          ? null
          : candidates === null
            ? undefined
            : (candidates[0] ?? null);
  useEffect(() => {
    if (nextVisit === undefined) return;
    rememberHome((s) => ({ ...s, callout: nextVisit }));
  }, [nextVisit]);

  const registering = registeringTerm(tags);

  // A first visit on this device knows no row count for the week or chat,
  // so until the one still loading settles, what's under it waits.
  const weekUnknown =
    todoShown &&
    snapshot.rows?.week === undefined &&
    todo.phase !== "ready" &&
    todo.phase !== "failed";
  const chatUnknown =
    chatShown &&
    snapshot.rows?.chat === undefined &&
    rooms.data === undefined &&
    !rooms.isError;
  const holdChat = useHoldBelow(weekUnknown);
  const holdBelowNow = useHoldBelow(weekUnknown || chatUnknown);

  return (
    <SitePage layout="app">
      <PageHeader
        title={homeTitle(clock.today)}
        status={homeStatusLine(clock.today, tags, calendars)}
      />
      {/* The device's plans come first: until they're read, nothing is
          drawn below the date, so nothing moves when they arrive. */}
      {local === null ? null : (
        <SplitLayout
          mainProps={{ "data-home-column": "now" } as ComponentProps<"div">}
          sideProps={
            {
              "data-home-column": "next",
              // For tests: the callout the next visit shows ("none"), once
              // this one has decided.
              "data-home-callout-next":
                nextVisit === undefined ? "" : (nextVisit ?? "none"),
            } as ComponentProps<"div">
          }
          main={
            <>
              {empty && registering ? (
                <EmptyState
                  mark={<Mark id="schedule" size={40} />}
                  title={`Build your ${termLabel(registering)} schedule`}
                  line="Add your classes in Schedule, and Home shows your day and what's coming up."
                  primary={{
                    label: <IntegrationLabel product="schedule" />,
                    hint: `Open Schedule for ${termLabel(registering)}`,
                    to: "/schedule",
                    search: { term: registering },
                  }}
                />
              ) : (
                <TodaySection
                  clock={clock}
                  plan={nowPlan}
                  now={tags.now}
                  calendars={calendars}
                  campus={campus ?? null}
                  travel={local.travel}
                  signedIn={signedIn}
                  colors={colors}
                />
              )}
              {todoShown ? (
                <WeekSection
                  clock={clock}
                  todo={todo}
                  weekStart={weekStart}
                  colors={colors}
                  termId={tags.now}
                  snapshot={snapshot}
                />
              ) : null}
              {chatShown && chatTerm && !holdChat ? (
                <ChatSection
                  termId={chatTerm}
                  rooms={rooms}
                  colors={colors}
                  now={clock.now}
                  snapshot={snapshot}
                />
              ) : null}
              {signIn && !holdBelowNow ? (
                <HomeCallout
                  id="sign-in"
                  today={clock.today}
                  next={tags.next}
                  now={tags.now}
                />
              ) : null}
            </>
          }
          side={
            // On a phone Next and beyond is under Now, so it waits with it.
            holdBelowNow ? null : (
              <>
                {empty ? null : (
                  <NextPlanSection
                    local={local}
                    next={tags.next}
                    campus={campus}
                    now={clock.now}
                    snapshot={snapshot}
                  />
                )}
                {flags.plan ? (
                  <PlanSection
                    doc={local.fourYear}
                    today={clock.today}
                    calendars={calendars}
                  />
                ) : null}
                {/* Always there: a phone's tab bar has no Reviews tab, so
                  this is its way in. */}
                <ReviewsSection
                  local={local}
                  today={clock.today}
                  outside={!flags.reviewsPages}
                  signedIn={live}
                  snapshot={snapshot}
                />
                {setup ? (
                  <HomeCallout
                    id={setup}
                    today={clock.today}
                    next={tags.next}
                    now={tags.now}
                  />
                ) : null}
              </>
            )
          }
        />
      )}
    </SitePage>
  );
}
