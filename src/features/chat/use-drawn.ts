import { useEffect, useState } from "react";

/** How long a room's messages wait for the rest of it. */
export const REST_WAIT_MS = 2000;

/**
 * Whether the room has what it draws at once (`rest`, beside its loaded
 * messages), or has waited long enough for it. Once drawn, it stays.
 */
export function useDrawn(
  roomId: string,
  loaded: boolean,
  rest: boolean,
): boolean {
  const [drawnFor, setDrawnFor] = useState<string | null>(null);
  const ready = loaded && rest;
  if (ready && drawnFor !== roomId) setDrawnFor(roomId);
  useEffect(() => {
    if (!loaded || ready) return;
    const timer = setTimeout(() => setDrawnFor(roomId), REST_WAIT_MS);
    return () => clearTimeout(timer);
  }, [loaded, ready, roomId]);
  return loaded && (ready || drawnFor === roomId);
}
