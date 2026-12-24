import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { googleCalendarUrl, webcalUrl } from "~/core/ics/feed";
import { track } from "~/lib/analytics";
import { calendarFeedApi } from "~/server/fns/calendar-feed";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { ListRow } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";

// The calendar feed's row on /settings/notifications (V2.md §6.7): a private
// link Apple, Google or Outlook Calendar subscribes to, holding your classes
// and Todo deadlines. The link is a secret: it lives only in this component's
// state, is asked for when you press Subscribe, and never goes to analytics.

type FeedState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; url: string }
  | { kind: "failed" };

const LOAD_FAILED =
  "Couldn't get your calendar link. Check your connection and try again.";
const RESET_FAILED =
  "Couldn't make a new link. Your old one still works. Check your connection and try again.";

export function CalendarFeedSection() {
  const [feed, setFeed] = useState<FeedState>({ kind: "idle" });
  const [resetting, setResetting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // The links take Subscribe's place: a keyboard on it goes to the first.
  const rows = useRef<HTMLUListElement>(null);
  const ready = feed.kind === "ready";
  useLayoutEffect(() => {
    if (ready && document.activeElement === document.body)
      rows.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [ready]);

  const load = async () => {
    setFeed({ kind: "loading" });
    setMessage(null);
    try {
      const result = await calendarFeedApi.link();
      if (result.created) track("calendar_feed_created", {});
      setFeed({ kind: "ready", url: result.url });
    } catch {
      setFeed({ kind: "failed" });
    }
  };

  const reset = async () => {
    setResetting(true);
    setMessage(null);
    try {
      const result = await calendarFeedApi.reset();
      track("calendar_feed_reset", {});
      setFeed({ kind: "ready", url: result.url });
      setMessage(
        "Made a new link. The old one stopped working, so add this one to your calendars again.",
      );
    } catch {
      setMessage(RESET_FAILED);
    }
    setResetting(false);
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      noteToast("Copied your calendar link", {
        id: "calendar-feed",
        description: "Paste it where your calendar app subscribes by URL.",
      });
    } catch {
      noteToast(
        "Couldn't copy: this browser blocked the clipboard. Allow it for this site and try again.",
        { id: "calendar-feed" },
      );
    }
  };

  return (
    <PageSection size="reading" title="Calendar feed">
      {/* Rows, as the rest of Settings: what it is on the left, its one
          control on the right. Autocapture never sees these links' hrefs
          (scrubUrl drops the token too, as a backstop). */}
      <ul ref={rows} data-ph-no-autocapture="">
        {feed.kind === "ready" ? (
          <>
            <FeedRow
              title="Apple Calendar"
              detail="Subscribe on this device, in Calendar."
              action={
                <WithTooltip label="Opens Calendar on this device to subscribe">
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Add to Apple Calendar"
                    render={<a href={webcalUrl(feed.url)} />}
                  >
                    Add
                  </Button>
                </WithTooltip>
              }
            />
            <FeedRow
              title="Google Calendar"
              detail="Opens Google Calendar to subscribe."
              action={
                <WithTooltip label="Opens Google Calendar in a new tab to subscribe">
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Add to Google Calendar"
                    render={
                      <a
                        href={googleCalendarUrl(feed.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    }
                  >
                    Add
                  </Button>
                </WithTooltip>
              }
            />
            <FeedRow
              title="Outlook or another app"
              detail="Paste the link where your app subscribes by URL."
              action={
                <WithTooltip label="For Outlook or any app that subscribes by URL">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copy(feed.url)}
                  >
                    Copy the link
                  </Button>
                </WithTooltip>
              }
            />
            <FeedRow
              title="A new link"
              detail="The link is private: anyone with it can see these dates. A new one stops the old one working."
              action={
                <WithTooltip label="The old link stops working, and calendars using it stop updating">
                  <Button
                    variant="outline"
                    size="sm"
                    busy={resetting}
                    onClick={() => void reset()}
                  >
                    {resetting ? "Making a new link…" : "Make a new link"}
                  </Button>
                </WithTooltip>
              }
            />
          </>
        ) : (
          <FeedRow
            title="Add to your calendar"
            detail="Your classes and Todo deadlines in Apple, Google or Outlook Calendar, kept up to date, with the alerts you already use."
            action={
              <WithTooltip label="Makes your private link to add to a calendar">
                <Button
                  variant="outline"
                  size="sm"
                  busy={feed.kind === "loading"}
                  onClick={() => void load()}
                >
                  {feed.kind === "loading" ? "Getting your link…" : "Subscribe"}
                </Button>
              </WithTooltip>
            }
          />
        )}
        <FeedRow
          title="What's in it"
          detail="Class meetings for last term, this one and next, from each term's main schedule in Schedule, with room and building; and Todo deadlines you haven't checked off, from ELMS, files and your own tasks, each with an alert a day before."
        />
      </ul>
      {feed.kind === "failed" ? (
        <InlineError
          message={LOAD_FAILED}
          onRetry={() => void load()}
          className="py-0"
        />
      ) : null}
      {message ? (
        <p role="status" className="text-fg text-xs">
          {message}
        </p>
      ) : null}
    </PageSection>
  );
}

/** One of the section's rows: what it is, a muted line, and its control. */
function FeedRow({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <ListRow
      as="li"
      className="mx-0 px-0"
      secondary={detail}
      trail={action}
      align="start"
    >
      <div className="font-medium">{title}</div>
    </ListRow>
  );
}
