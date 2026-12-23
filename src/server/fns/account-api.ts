// The account: who's signed in, signing in and out, and deleting it
// (docs/AUTH.md).
import type { z } from "zod";
import {
  AccountDeleteInputSchema,
  AccountDeleteResultSchema,
  MeInputSchema,
  MeResultSchema,
  SignOutInputSchema,
  SignOutResultSchema,
  TestSignInInputSchema,
  TestSignInResultSchema,
} from "~/core/schema";
import { type ApiOptions, call } from "./call";

/** Who's signed in, and what's on (docs/AUTH.md). Called on every app load. */
export const me = (options?: ApiOptions) =>
  call("me", MeInputSchema, MeResultSchema, {}, options);

export const auth = {
  /** Ends this device's session; plans stay on the device. */
  signOut: (input: z.input<typeof SignOutInputSchema>, options?: ApiOptions) =>
    call(
      "auth/sign-out",
      SignOutInputSchema,
      SignOutResultSchema,
      input,
      options,
    ),
  /** Test mode only: sign in as one of TEST_USERS. */
  testSignIn: (
    input: z.input<typeof TestSignInInputSchema>,
    options?: ApiOptions,
  ) =>
    call(
      "auth/test-sign-in",
      TestSignInInputSchema,
      TestSignInResultSchema,
      input,
      options,
    ),
} as const;

export const account = {
  /** Signs out everywhere; the account goes after a week unless they sign in. */
  delete: (options?: ApiOptions) =>
    call(
      "account/delete",
      AccountDeleteInputSchema,
      AccountDeleteResultSchema,
      {},
      options,
    ),
} as const;
