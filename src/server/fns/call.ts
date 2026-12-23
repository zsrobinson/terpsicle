// How the browser calls /api/*: inputs are checked before sending and answers
// are validated with the same schemas the Worker uses, so a mismatch fails
// loudly here instead of rendering something half-right. Every area's client
// is built on `call`.
import type { z } from "zod";
import { type ApiError, ApiErrorSchema } from "~/core/schema";

/** Why a call failed: an API error, no network, or an answer we don't understand. */
export class ApiCallError extends Error {
  constructor(
    readonly reason: ApiError["error"] | "network" | "bad-response",
    readonly retryAfterSeconds?: number,
  ) {
    super(`API call failed: ${reason}`);
    this.name = "ApiCallError";
  }
}

/**
 * The retry rule for `/api` queries (TanStack Query's `retry`): a network
 * failure is tried twice more; an answer the server gave (signed out, too
 * many, bad input), or an error we don't know, won't change by asking
 * again. Published files have their own (`retryPublished`,
 * ~/state/query/published).
 */
export function retryApi(failures: number, error: unknown): boolean {
  return (
    error instanceof ApiCallError && error.reason === "network" && failures < 2
  );
}

/** A call that failed: its route and status (0 without a network), never a body. */
export interface ApiFailure {
  route: string;
  status: number;
}

let failureListener: ((failure: ApiFailure) => void) | undefined;

/**
 * Hears every failed call, for the feedback activity log
 * (src/lib/activity-log.ts). One listener; null removes it.
 */
export function onApiFailure(
  listener: ((failure: ApiFailure) => void) | null,
): void {
  failureListener = listener ?? undefined;
}

export interface ApiOptions {
  /** Defaults to the page's origin. */
  baseUrl?: string;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}

/** One typed POST to /api/<path>. */
export async function call<I extends z.ZodType, O extends z.ZodType>(
  path: string,
  inputSchema: I,
  outputSchema: O,
  input: z.input<I>,
  options: ApiOptions = {},
): Promise<z.infer<O>> {
  const body = inputSchema.safeParse(input);
  if (!body.success) throw new ApiCallError("invalid-input");
  const fetcher = options.fetcher ?? fetch;
  let response: Response;
  try {
    response = await fetcher(`${options.baseUrl ?? ""}/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body.data),
      signal: options.signal,
    });
  } catch {
    if (!options.signal?.aborted)
      failureListener?.({ route: `/api/${path}`, status: 0 });
    throw new ApiCallError("network");
  }
  if (!response.ok)
    failureListener?.({ route: `/api/${path}`, status: response.status });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiCallError("bad-response");
  }
  if (!response.ok) {
    const error = ApiErrorSchema.safeParse(payload);
    throw error.success
      ? new ApiCallError(error.data.error, error.data.retryAfterSeconds)
      : new ApiCallError("bad-response");
  }
  const result = outputSchema.safeParse(payload);
  if (!result.success) throw new ApiCallError("bad-response");
  return result.data;
}
