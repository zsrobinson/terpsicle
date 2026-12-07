import {
  CHAT_REPLY_PREVIEW_MAX,
  type ChatMessageId,
  type ReplyPreview,
} from "../schema";
import type { ChatItem, Conversation } from "./conversation";
import { chatPreview } from "./notify";

// Replies, as Discord has them (the owner, 2026-12-07: "threads not
// necessary … just regular replies would be nice. same sort of ui as
// discord."): a reply sits in the room's stream like any message, under a
// quote of the message it answers, and the quote takes you there.

/** What a quote says when there's nothing to show of the original. */
export const REPLY_UNAVAILABLE_WORDS = "Original message was deleted";

/** The quote of an original that isn't there to show. */
export function unavailablePreview(id: ChatMessageId): ReplyPreview {
  return { id, authorName: "", text: "", deleted: true };
}

/**
 * The quote of an original, as the object sends it with each reply:
 * its author's name and one line of its words, or unavailable when it
 * isn't up for everyone (`shown` false: deleted by its author, held,
 * removed, or being checked again), so a quote never shows what
 * moderation hides.
 */
export function replyPreview(original: {
  id: ChatMessageId;
  authorName: string;
  text: string;
  shown: boolean;
}): ReplyPreview {
  const text = chatPreview(original.text, CHAT_REPLY_PREVIEW_MAX);
  const authorName = original.authorName.trim();
  if (!original.shown || !text || !authorName)
    return unavailablePreview(original.id);
  return { id: original.id, authorName, text, deleted: false };
}

/**
 * The quote over a reply as the app shows it now: from the original when
 * it's loaded (so an edit or a deletion shows at once), else what the
 * server sent with the reply. Null for a message that answers none.
 */
export function replyQuote(
  state: Conversation,
  item: ChatItem,
): ReplyPreview | null {
  if (item.replyTo === null) return null;
  const original = state.byId[item.replyTo];
  if (!original || state.hidden.has(original.id))
    return item.replyPreview ?? unavailablePreview(item.replyTo);
  return replyPreview({
    id: original.id,
    authorName: original.author.name,
    text: original.text,
    shown: !original.deleted && original.moderation.state !== "removed",
  });
}

/**
 * The quote's accessible name: "Jump to Noor Haddad's message: see you at
 * 3". An unavailable original has nowhere to jump, so its quote is words.
 */
export function replyQuoteLabel(quote: ReplyPreview): string {
  return `Jump to ${quote.authorName}'s message: ${quote.text}`;
}
