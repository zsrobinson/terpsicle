// Which push subscription this browser last saved to an account. Its own
// module because signing out reads it, on pages that load nothing of push.

/**
 * localStorage: the endpoint last saved from this browser (DATA.md §5.3).
 * Never whose it is: the server says whether it's this account's.
 */
export const PUSH_ENDPOINT_KEY = "terpsicle:push-endpoint";

export function savedEndpoint(): string | null {
  try {
    return localStorage.getItem(PUSH_ENDPOINT_KEY);
  } catch {
    return null;
  }
}

export function saveEndpoint(endpoint: string | null): void {
  try {
    if (endpoint === null) localStorage.removeItem(PUSH_ENDPOINT_KEY);
    else localStorage.setItem(PUSH_ENDPOINT_KEY, endpoint);
  } catch {
    // Storage blocked: a subscription the browser replaces is asked about again.
  }
}

/**
 * What the account may know this browser by: its subscription now, and the
 * one last saved, where the browser has since replaced or dropped that.
 */
export function endpointsHere(subscription: PushSubscription | null): string[] {
  const here = [subscription?.endpoint, savedEndpoint()];
  return [...new Set(here.filter((e) => typeof e === "string"))];
}
