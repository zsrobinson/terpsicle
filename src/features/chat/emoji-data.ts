import data from "emojibase-data/en/data.json";
import { type EmojiGroup, emojiGroups } from "~/core/chat";

// The picker's emoji: emojibase's English data set (names and keywords from
// Unicode's CLDR), shaped once. Only the picker's chunk imports it, so its
// 100 KB comes with the first React, never with Chat (scripts/check-bundle.ts).

export const EMOJI_GROUPS: readonly EmojiGroup[] = emojiGroups(data);
