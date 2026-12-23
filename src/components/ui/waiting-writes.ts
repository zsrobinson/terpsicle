// Writes that wait out an Undo (deleting a review, disconnecting ELMS): the
// page already shows them done, and the server hears once the toast goes.
// Ending the session sooner would have them refused, with nobody left to
// tell, so signing out sends them first. Apart from the toast (./toast),
// which no page's first load carries.

/** Sends one waiting write, ending its Undo; resolves once it's answered. */
type SendWaiting = () => unknown;

const waiting = new Set<SendWaiting>();

/** How long signing out waits for them: offline, they'd never answer. */
export const WAITING_WRITES_MS = 5_000;

/** Holds a write for `sendWaitingWrites`; returns what lets it go. */
export function holdWaitingWrite(send: SendWaiting): () => void {
  waiting.add(send);
  return () => waiting.delete(send);
}

/** The sending under way: a second press waits for it too. */
let sending: Promise<void> | null = null;

/** Sends every write still waiting on an Undo, while there's a session to send it with. */
export function sendWaitingWrites(): Promise<void> {
  sending ??= sendAll().finally(() => {
    sending = null;
  });
  return sending;
}

async function sendAll(): Promise<void> {
  if (waiting.size === 0) return;
  const sends = [...waiting];
  waiting.clear();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.allSettled(sends.map(async (send) => send())),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, WAITING_WRITES_MS);
    }),
  ]);
  clearTimeout(timer);
}
