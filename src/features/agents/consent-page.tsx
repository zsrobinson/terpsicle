import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  type AgentScope,
  OFFERED_SCOPES,
  SCOPE_WORDS,
} from "~/core/agents/scopes";
import {
  ConsentDecidedSchema,
  type ConsentError,
  type ConsentView,
} from "~/core/schema/agents";
import { useAccount } from "~/features/auth/account-store";
import { Avatar } from "~/features/auth/avatar";
import { agentsApi } from "~/server/fns/agents";
import { retryApi } from "~/server/fns/api";
import { Button } from "~/ui/button";
import { Checkbox } from "~/ui/checkbox";
import { InlineError } from "~/ui/inline-error";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";
import { RowSkeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// `/oauth/consent`: where an app connecting to the MCP server's account tools
// asks to act for someone (docs/MCP.md, "Signing in"). The Worker
// checked the app's request and signed them in (src/server/auth/oauth.ts);
// this page says who's asking, where access goes, what it may do and for
// which account, and posts Allow or Don't allow back to /oauth/authorize.
// Everything the app said about itself is shown as plain text.

/** Leaving for the app (or the error); tests stand in for it. */
export const leave = {
  to: (location: string) => window.location.assign(location),
};

const ERROR_WORDS: Record<ConsentError, string> = {
  invalid:
    "That app's request didn't check out, so there's nothing to allow. Start connecting again from the app.",
  unverified:
    "Terpsicle couldn't read that app's details from its website, so it can't say who's asking. Try again in a minute, from the app.",
  expired:
    "That request went stale (they last ten minutes and work once). Start connecting again from the app.",
};

export function ConsentPage({
  handle,
  error,
}: {
  handle: string | undefined;
  error: ConsentError | undefined;
}) {
  const status = useAccount((s) => s.status);
  return (
    <ProductPage width="note">
      <PageHeader title="Connect an app" />
      {error || !handle ? (
        <p className="text-fg">{ERROR_WORDS[error ?? "expired"]}</p>
      ) : status === "loading" ? (
        <RowSkeleton rows={3} inset={false} label="Loading the request" />
      ) : status !== "signed-in" ? (
        <p className="text-fg">{ERROR_WORDS.expired}</p>
      ) : (
        <ConsentRequest handle={handle} />
      )}
    </ProductPage>
  );
}

function ConsentRequest({ handle }: { handle: string }) {
  const request = useQuery({
    queryKey: ["agents", "consent", handle],
    queryFn: () => agentsApi.consent(handle),
    retry: retryApi,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
  if (request.isPending)
    return <RowSkeleton rows={3} inset={false} label="Loading the request" />;
  if (request.isError)
    return (
      <InlineError
        message="We couldn't load this request. Check your connection and try again."
        onRetry={() => void request.refetch()}
      />
    );
  if (request.data.status === "expired")
    return <p className="text-fg">{ERROR_WORDS.expired}</p>;
  return <ConsentForm handle={handle} consent={request.data.consent} />;
}

function ConsentForm({
  handle,
  consent,
}: {
  handle: string;
  consent: ConsentView;
}) {
  const user = useAccount((s) => s.user);
  const [scopes, setScopes] = useState<ReadonlySet<AgentScope>>(
    () => new Set<AgentScope>(["read", ...consent.requested]),
  );
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  // Back from the app can show this page as it was left, mid-send. Pressing
  // again then says the request was used (the server's answer).
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setSending(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  // Posted with fetch: the app's CSP (`form-action 'self'`) would stop a
  // plain form's redirect back to the app (src/server/auth/oauth.ts).
  const lastSent = useRef<URLSearchParams | null>(null);
  const send = async (body: URLSearchParams) => {
    lastSent.current = body;
    setSending(true);
    setFailed(false);
    try {
      const response = await fetch("/oauth/authorize", {
        method: "POST",
        headers: { Accept: "application/json" },
        body,
      });
      const answer = ConsentDecidedSchema.safeParse(
        await response.json().catch(() => null),
      );
      if (!response.ok || !answer.success) throw new Error("not decided");
      leave.to(answer.data.location);
    } catch {
      setSending(false);
      setFailed(true);
    }
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const body = new URLSearchParams();
    for (const [k, v] of new FormData(event.currentTarget))
      if (typeof v === "string") body.append(k, v);
    body.set(
      "decision",
      submitter instanceof HTMLButtonElement ? submitter.value : "deny",
    );
    void send(body);
  };
  const toggle = (scope: AgentScope, on: boolean) =>
    setScopes((now) => {
      const next = new Set(now);
      if (on) next.add(scope);
      else next.delete(scope);
      return next;
    });

  return (
    <form
      method="post"
      action="/oauth/authorize"
      onSubmit={submit}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="handle" value={handle} />
      <PageSection title="Who's asking">
        <div className="flex flex-col gap-1 text-fg">
          <p className="font-medium text-sm" data-testid="consent-client">
            {consent.clientName}
          </p>
          <p className="text-muted text-xs">
            {consent.clientDomain ? (
              <>
                From <span className="text-fg">{consent.clientDomain}</span>,
                which Terpsicle checked.
              </>
            ) : (
              "This app named itself; Terpsicle can't confirm who made it."
            )}{" "}
            Access goes to{" "}
            <span className="ident text-fg">{consent.redirectHost}</span>.
          </p>
          {consent.redirectIsLoopback ? (
            <p className="text-muted text-xs">
              That's an app on this computer. Allow it only if you just started
              connecting from it.
            </p>
          ) : null}
        </div>
      </PageSection>

      <PageSection title="What it can do">
        <ul className="flex flex-col gap-3">
          {OFFERED_SCOPES.map((scope) => (
            <li key={scope} className="flex items-start gap-3">
              <Checkbox
                name="scope"
                value={scope}
                checked={scopes.has(scope)}
                // Reading is what every connection is for.
                disabled={scope === "read"}
                onChange={(e) => toggle(scope, e.currentTarget.checked)}
                tooltip={
                  scope === "read"
                    ? "Every connected app can read"
                    : scopes.has(scope)
                      ? "Don't allow this"
                      : "Allow this too"
                }
                className="mt-1"
                aria-label={SCOPE_WORDS[scope]}
              />
              <span className="text-fg">{SCOPE_WORDS[scope]}</span>
            </li>
          ))}
        </ul>
        {/* A disabled box isn't sent with the form. */}
        <input type="hidden" name="scope" value="read" />
        {/* Some apps (Gemini's custom apps) ask for nothing and can't ask
            for more later, so the person chooses here, from read alone. */}
        <p className="mt-3 text-muted text-xs">
          Tick what else you want it to do now. Some apps can't ask again later;
          to change this, connect the app again.
        </p>
        <p className="mt-3 text-muted text-xs">
          It never sees your grades, Chat or reviews, your ELMS link or your
          devices, and it can't delete your account. You can disconnect it any
          time in{" "}
          <WithTooltip label="The apps that can act for you, in Settings">
            <Link
              to="/settings/connected-apps"
              className="text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
            >
              Settings
            </Link>
          </WithTooltip>
          .
        </p>
      </PageSection>

      {user ? (
        <PageSection title="For your account">
          <div className="flex items-center gap-3">
            <Avatar name={user.name} size="lg" />
            <div className="min-w-0">
              <p data-private="" className="truncate font-medium text-fg">
                {user.name}
              </p>
              <p data-private="" className="truncate text-muted text-xs">
                {user.email}
              </p>
            </div>
          </div>
        </PageSection>
      ) : null}

      {failed ? (
        <InlineError
          message="That didn't go through. Check your connection and try again."
          onRetry={() => {
            if (lastSent.current) void send(lastSent.current);
          }}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <WithTooltip label={`Let ${consent.clientName} act for you`}>
          <Button
            type="submit"
            name="decision"
            value="allow"
            disabled={sending}
          >
            Allow
          </Button>
        </WithTooltip>
        <WithTooltip label="Send the app back with nothing">
          <Button
            type="submit"
            name="decision"
            value="deny"
            variant="outline"
            disabled={sending}
          >
            Don't allow
          </Button>
        </WithTooltip>
      </div>
    </form>
  );
}
