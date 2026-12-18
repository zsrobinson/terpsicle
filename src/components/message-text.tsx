import { Fragment } from "react";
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
export function MessageText({ message }: { message: Message }) {
  return (
    <>
      {message.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
        <Fragment key={i}>{renderPart(part)}</Fragment>
      ))}
    </>
  );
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
