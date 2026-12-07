// One path for every seat-alert email: one email through the Email Service
// binding, and what came of it. The outbox (./store.ts, 0030) decides what
// to send and records the outcome; this only sends and sorts a failure into
// one worth trying again and one that would fail the same way again.
import { ALERTS_FROM, type RenderedEmail } from "./email";

export type SendOutcome =
  | { ok: true; providerId: string }
  /** `code` is Email Service's error code, never its message or the address. */
  | { ok: false; code: string; permanent: boolean };

/**
 * Codes that fail the same way every time: a recipient that can't take
 * mail (a bad or suppressed address), or a message the service refuses as
 * built. Everything else (rate limits, the service having a bad minute, a
 * code we've never seen) is worth another try, and the outbox's backoff
 * bounds how often.
 * https://developers.cloudflare.com/email-service/api/send-emails/workers-api/#error-codes
 */
const PERMANENT =
  /RECIPIENT|SUPPRESS|INVALID|TOO_LARGE|TOO_MANY|TOO_LONG|FIELD_MISSING/;

export function classifySendError(error: unknown): {
  code: string;
  permanent: boolean;
} {
  const raw = (error as { code?: unknown } | null)?.code;
  if (typeof raw === "string" && raw !== "")
    return { code: raw, permanent: PERMANENT.test(raw) };
  // A malformed send() argument is a TypeError without a code: the same
  // message would fail the same way.
  if (error instanceof TypeError) return { code: "TypeError", permanent: true };
  return { code: "unknown", permanent: false };
}

export async function sendAlertEmail(
  env: { EMAIL: SendEmail; EMAIL_SUBJECT_PREFIX?: string },
  args: { to: string; email: RenderedEmail },
): Promise<SendOutcome> {
  try {
    const result = await env.EMAIL.send({
      to: args.to,
      from: ALERTS_FROM,
      subject: `${env.EMAIL_SUBJECT_PREFIX ?? ""}${args.email.subject}`,
      text: args.email.text,
      html: args.email.html,
      headers: args.email.headers,
    });
    return { ok: true, providerId: result.messageId };
  } catch (error) {
    const { code, permanent } = classifySendError(error);
    // Never the address, the section or the error's message (it can echo
    // the address back).
    console.warn({ email: "send failed", kind: "seat-open", code, permanent });
    return { ok: false, code, permanent };
  }
}
