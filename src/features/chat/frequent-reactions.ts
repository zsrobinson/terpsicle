import { z } from "zod";
import { FREQUENT_START, rememberReaction } from "~/core/chat";
import { ReactionSchema } from "~/core/schema";
import { CHAT_FREQUENT_KEY } from "~/lib/chat-device-keys";

// "Frequently used" in the reaction picker (PRODUCT-MODEL §6.2): the emoji
// you last reacted with, on this device, newest first. It starts with the
// five from before any emoji, so nothing feels lost.

const FrequentSchema = z.array(ReactionSchema).max(64);

export function readFrequentReactions(): readonly string[] {
  try {
    const raw = localStorage.getItem(CHAT_FREQUENT_KEY);
    if (raw === null) return FREQUENT_START;
    const parsed = FrequentSchema.safeParse(JSON.parse(raw));
    return parsed.success && parsed.data.length > 0
      ? parsed.data
      : FREQUENT_START;
  } catch {
    return FREQUENT_START;
  }
}

/** After a reaction: it moves to the front of "Frequently used". */
export function noteFrequentReaction(emoji: string): void {
  try {
    localStorage.setItem(
      CHAT_FREQUENT_KEY,
      JSON.stringify(rememberReaction(readFrequentReactions(), emoji)),
    );
  } catch {
    // Storage full or blocked: the list stays as it was.
  }
}
