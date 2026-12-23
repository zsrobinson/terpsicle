import { z } from "zod";
import { TermIdSchema } from "./primitives";

// What a chat link holds, apart from ./chat and ./chat-api so the route tree,
// which every page loads, doesn't bring their schemas along.

/** Minted by the `CourseChat` object; unique within it. */
export const ChatMessageIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/, "Expected a message id");
export type ChatMessageId = z.infer<typeof ChatMessageIdSchema>;

/**
 * `/chat/<COURSE>/<room>`'s search params (~/core/chat/room-paths): a
 * message to show in the room; `join=1` from the scheduler's "Join CMSC351
 * chat", which joins the course once you're signed in; and `term` from an
 * older link, where a term that isn't Chat's opens the list instead.
 */
export const ChatRoomSearchSchema = z.object({
  message: ChatMessageIdSchema.optional().catch(undefined),
  /** An older link's thread: its first message, shown in the room. */
  thread: ChatMessageIdSchema.optional().catch(undefined),
  // The router may parse "1" as a number.
  join: z
    .union([z.literal(1), z.literal("1")])
    .transform(() => 1 as const)
    .optional()
    .catch(undefined),
  // The router reads a numeric `?term=` as a number: taken back as text.
  term: z
    .union([z.string(), z.number()])
    .transform(String)
    .pipe(TermIdSchema)
    .optional()
    .catch(undefined),
});
export type ChatRoomSearch = z.infer<typeof ChatRoomSearchSchema>;
