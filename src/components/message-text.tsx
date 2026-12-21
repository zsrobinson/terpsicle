import { Fragment } from "react";
import { EasternMark } from "~/components/eastern-mark";
import type { Message } from "~/core/schema";
import {
  formatDays,
  formatDuration,
  formatTime,
  spokenDays,
} from "~/core/time";

/**
 * Core's structured words (`Message`), rendered: course and section codes in
 * Geist Mono; times and durations in the sentence's own font with tabular
 * figures, since mid-sentence mono numbers read as code and space out
 * ("18  min"); days as "MWF", read aloud in full; everything else as text
 * (core/README.md).
 */
export function MessageText({
  message,
  zone = true,
}: {
  message: Message;
  /** False for a part of a message that says "ET" itself. */
  zone?: boolean;
}) {
  // "9:30am–10:45am ET", said after the last of them.
  const last = zone ? lastTime(message) : -1;
  return (
    <>
      {message.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
        <Fragment key={i}>
          {renderPart(part)}
          {i === last ? <EasternMark /> : null}
        </Fragment>
      ))}
    </>
  );
}

/** Where a message's last time is, or -1. */
export function lastTime(message: Message): number {
  return message.findLastIndex((part) => part.kind === "time");
}

/** The same words as plain text (tooltips, aria labels). */
export function messageToText(message: Message): string {
  return message
    .map((part) => {
      switch (part.kind) {
        case "text":
          return part.text;
        case "course":
          return part.courseCode;
        case "section":
          return part.sectionKey.replace("-", " ");
        case "block":
          return part.label;
        case "days":
          return spokenDays(part.days);
        case "time":
          return formatTime(part.minutes);
        case "duration":
          return formatDuration(part.minutes);
      }
      return "";
    })
    .join("");
}

function renderPart(part: Message[number]) {
  switch (part.kind) {
    case "course":
    case "section":
      return <span className="font-mono">{messageToText([part])}</span>;
    case "time":
    case "duration":
      return <span className="tnum">{messageToText([part])}</span>;
    case "days":
      return (
        <>
          <span aria-hidden="true">{formatDays(part.days)}</span>
          <span className="sr-only">{messageToText([part])}</span>
        </>
      );
    default:
      return messageToText([part]);
  }
}
