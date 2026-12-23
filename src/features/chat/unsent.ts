import { useCallback } from "react";
import { create } from "zustand";
import type { ChatMessageId, IsoDateTime } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";

// What you've typed in a room and not sent, with the message it answers:
// there when you come back to the room, until it's sent or cleared. In this
// tab's memory only. It's your own writing, so it's never put in storage or
// sent anywhere, and signing out (or in as someone else) drops it.

export interface ReplyTarget {
  id: ChatMessageId;
  createdAt: IsoDateTime;
  /** Its author, for "Replying to". */
  name: string;
}

interface Unsent {
  text: string;
  /** The message the next send answers, or null. */
  replyingTo: ReplyTarget | null;
}

const NOTHING: Unsent = { text: "", replyingTo: null };

/** By account and room (`keyOf`); a room with nothing unsent has no entry. */
const useUnsentStore = create<Record<string, Unsent>>()(() => ({}));

const keyOf = (account: string | null, room: string) =>
  `${account ?? ""}\n${room}`;

function change(key: string, next: Partial<Unsent>): void {
  const { [key]: held = NOTHING, ...others } = useUnsentStore.getState();
  const unsent = { ...held, ...next };
  const empty = unsent.text === "" && unsent.replyingTo === null;
  useUnsentStore.setState(empty ? others : { ...others, [key]: unsent }, true);
}

/**
 * Puts words that never left back in their room's field, over anything typed
 * since, with the message they answered. Not after signing out: that drops
 * what's unsent.
 */
export function putBack(
  account: string | null,
  room: string,
  text: string,
  replyingTo: ReplyTarget | null,
): void {
  if ((useAccount.getState().user?.id ?? null) !== account) return;
  const key = keyOf(account, room);
  const held = useUnsentStore.getState()[key] ?? NOTHING;
  change(key, {
    text: held.text ? `${text}\n${held.text}` : text,
    replyingTo: held.replyingTo ?? replyingTo,
  });
}

/** Forgets every room's. */
export function forgetUnsent(): void {
  useUnsentStore.setState({}, true);
}

// Here rather than in Chat: you can sign out from any page.
useAccount.subscribe((next, prev) => {
  if (next.status === "loading") return;
  if (next.user?.id !== prev.user?.id) forgetUnsent();
});

/** A room's unsent message, and the ways it changes. */
export function useUnsent(room: string) {
  const key = keyOf(
    useAccount((s) => s.user?.id ?? null),
    room,
  );
  const { text, replyingTo } = useUnsentStore((s) => s[key] ?? NOTHING);
  return {
    text,
    replyingTo,
    write: (words: string) => change(key, { text: words }),
    cancelReply: () => change(key, { replyingTo: null }),
    clear: () => change(key, NOTHING),
  };
}

/**
 * "Replying to" for a room, and what sets it (or null, which drops it),
 * without reading what's typed in it.
 */
export function useReplyIn(
  room: string,
): [ReplyTarget | null, (to: ReplyTarget | null) => void] {
  const account = useAccount((s) => s.user?.id ?? null);
  const key = keyOf(account, room);
  return [
    useUnsentStore((s) => (s[key] ?? NOTHING).replyingTo),
    useCallback((replyingTo) => change(key, { replyingTo }), [key]),
  ];
}

/**
 * A room's unsent words, for its row in the list, on one line; "" with none.
 * `open`: you're in the room, where the field has them, so its row neither
 * shows them nor is drawn again with every key.
 */
export function useDraftOf(room: string, open: boolean): string {
  const key = keyOf(
    useAccount((s) => s.user?.id ?? null),
    room,
  );
  return useUnsentStore((s) =>
    open ? "" : (s[key]?.text ?? "").trim().replace(/\s+/g, " "),
  );
}
