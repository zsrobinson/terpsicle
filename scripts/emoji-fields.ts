import type { Plugin } from "vite";
import type { RawEmoji } from "../src/core/chat/emoji-catalog";

// emojibase's data file has far more on each emoji than the reaction picker
// reads: every skin tone as an emoji of its own, code points, text forms.
// This keeps the fields of `RawEmoji`, about half the download.

const FIELDS = {
  emoji: true,
  label: true,
  tags: true,
  group: true,
  order: true,
  version: true,
} satisfies Record<keyof RawEmoji, true>;

/** The data file's JSON with only FIELDS on each emoji. */
export function onlyFieldsRead(json: string): string {
  return JSON.stringify(JSON.parse(json), (key, value: unknown) =>
    // Array indexes and the array itself pass; so do the fields we read.
    key === "" || /^\d+$/.test(key) || key in FIELDS ? value : undefined,
  );
}

export function emojiFields(): Plugin {
  return {
    name: "terpsicle:emoji-fields",
    // Before Vite turns the JSON into a module.
    enforce: "pre",
    transform: {
      filter: { id: /\/emojibase-data\/en\/data\.json$/ },
      handler: (json) => ({ code: onlyFieldsRead(json), map: null }),
    },
  };
}
