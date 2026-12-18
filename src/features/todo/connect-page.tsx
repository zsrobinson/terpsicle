import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { feedWords } from "~/core/todo";
import { useAccount } from "~/features/auth/account-store";
import { SignedOutPage } from "~/features/auth/signed-out-page";
import { usePushAskCard } from "~/features/notifications/push-ask";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import { SiteHeader } from "~/features/site/site-page";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { RowSkeleton, Skeleton } from "~/ui/skeleton";
import { dismissToast, undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import {
  ConnectForm,
  ConnectSteps,
  LINK_IS_SECRET,
  WHAT_COMES_THROUGH,
} from "./connect-form";
import { FileDrop } from "./file-drop";
import {
  confirmDisconnect,
  disconnectElms,
  flushDisconnect,
  undoDisconnect,
} from "./todo-mutations";
import {
  TODO_CONNECT_PATH,
  TODO_PATH,
  TodoFrame,
  TodoOff,
  useNow,
} from "./todo-page";
import { type TodoPhase, todoWeekQuery } from "./todo-queries";
import {
  useAskElms,
  useDisconnecting,
  useElmsSync,
  useForgetTodoOnSignOut,
  weekPhase,
} from "./use-todo";

// `/todo/connect` (docs/V3.md §3.2, §3.7): connect ELMS, see how the
// connection is doing, disconnect (Undo, no dialog), and add a calendar file.
// A note page, with Back to the list.

const DISCONNECT_TOAST = "todo-disconnect";

function Connection() {
  const { now } = useNow();
  const client = useQueryClient();
  const { feed } = useElmsSync();
  const disconnecting = useDisconnecting();
  const [connected, setConnected] = useState(false);
  // Its card, once connecting asks (V2 §6.7).
  usePushAskCard("todo-connected");

  // Undo's window is over: the toast goes with it.
  useEffect(() => {
    if (!disconnecting) dismissToast(DISCONNECT_TOAST);
  }, [disconnecting]);

  const onDisconnect = () => {
    setConnected(false);
    disconnectElms(client);
    undoToast({
      id: DISCONNECT_TOAST,
      message: "ELMS disconnected",
      description: "We'll delete the link and its deadlines in a few seconds.",
      tooltip: "Keep ELMS connected",
      onUndo: undoDisconnect,
      onDone: confirmDisconnect,
    });
  };

  // One live region in both branches, in the same place, so it's on the
  // page before connecting and a screen reader hears it say so (the form,
  // and its own region, go as the link connects).
  const spoken = (
    <p role="status" className="sr-only">
      {connected ? "ELMS is connected." : ""}
    </p>
  );
  if (!feed)
    return (
      <div className="flex flex-col gap-6">
        {spoken}
        <ConnectSteps>
          <ConnectForm
            label="Paste the ELMS calendar link here"
            submitLabel="Connect"
            onConnected={() => setConnected(true)}
          />
        </ConnectSteps>
        <p className="text-pretty text-muted">
          {WHAT_COMES_THROUGH} {LINK_IS_SECRET}
        </p>
      </div>
    );

  const words = feedWords(feed, now);
  return (
    <div className="flex flex-col gap-4">
      {spoken}
      {feed.status === "broken" ? (
        <>
          <p>{words.problem}</p>
          <ConnectSteps>
            <ConnectForm
              label="Paste the new ELMS calendar link here"
              submitLabel="Connect the new link"
            />
          </ConnectSteps>
        </>
      ) : (
        <>
          <p className="text-fg">
            {connected ? "Connected. " : "ELMS is connected. "}
            {words.synced
              ? `${words.synced.replace(/^ELMS (\w)/, (_, first: string) => first.toUpperCase())}; we check it about every 20 minutes.`
              : "We haven't read it yet."}
          </p>
          {words.problem ? <p className="text-muted">{words.problem}</p> : null}
          <PushAskCard moment="todo-connected" />
        </>
      )}
      <p className="text-pretty text-muted">{LINK_IS_SECRET}</p>
      {/* "‹ Todo" goes back; the way back is the next step only just
          after connecting here, and the new link's form is the step
          when ELMS stopped sharing. */}
      <div className="flex flex-wrap items-center gap-2">
        {connected ? (
          <WithTooltip label="Back to this week in Todo">
            <Button render={<Link to={TODO_PATH} />}>Back to your week</Button>
          </WithTooltip>
        ) : null}
        <WithTooltip label="Stop reading ELMS and delete the link and its deadlines">
          <Button variant="outline" onClick={onDisconnect}>
            Disconnect
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}

/**
 * This week's list, which says how ELMS is, asked for when `on`; ELMS is
 * asked again as the page opens if its last read is old.
 */
function useConnection(on: boolean) {
  const { today } = useNow();
  const week = useQuery({ ...todoWeekQuery(today), enabled: on });
  useAskElms(on);
  useForgetTodoOnSignOut();
  return { phase: weekPhase(on, week), retry: () => void week.refetch() };
}

function SignedIn({ phase, retry }: { phase: TodoPhase; retry: () => void }) {
  // Leaving the page ends Undo's window: send the disconnect now.
  useEffect(() => {
    window.addEventListener("pagehide", flushDisconnect);
    return () => window.removeEventListener("pagehide", flushDisconnect);
  }, []);

  return (
    <>
      {phase === "ready" ? (
        <Connection />
      ) : phase === "failed" ? (
        <InlineError
          message="We couldn't check your ELMS connection. Check your internet and try again."
          onRetry={retry}
        />
      ) : (
        <RowSkeleton
          rows={3}
          inset={false}
          label="Checking your ELMS connection"
        />
      )}
      {/* With the connection, not before it: the steps above are taller
          than their placeholder, so this would move down as they came. */}
      {phase === "loading" ? null : (
        <PageSection title="Add a calendar file">
          <p className="text-muted">
            For deadlines that aren't in ELMS: an .ics file you exported. It's
            read on this device and only its deadlines are saved. Add it again
            when they change.
          </p>
          <FileDrop />
        </PageSection>
      )}
    </>
  );
}

export function ConnectPage() {
  const status = useAccount((s) => s.status);
  const on = useAccount((s) => s.flags.todo);
  const { phase, retry } = useConnection(status === "signed-in" && on);
  const { feed } = useElmsSync();
  // Named like the list's "ELMS link" once there's one to look after;
  // until the connection's known, a placeholder rather than a wrong name.
  const title =
    phase === "failed"
      ? "ELMS link"
      : phase !== "ready"
        ? null
        : feed
          ? "ELMS link"
          : "Connect ELMS";
  if (status !== "loading" && !on) return <TodoOff />;
  // Signed out, it's the shared signed-out page (docs/PRODUCT-MODEL.md §4.4
  // rule 12), and sign-in comes back here.
  if (status === "signed-out")
    return (
      <div className="flex min-h-dvh flex-col bg-bg text-fg md:bg-chrome">
        <SiteHeader />
        <SignedOutPage
          product="todo"
          title="Connect ELMS"
          line="Sign in, then copy your ELMS calendar's link and paste it here, and your deadlines stay with your account."
          returnTo={TODO_CONNECT_PATH}
          from="todo"
          before={[WHAT_COMES_THROUGH]}
        />
      </div>
    );
  return (
    <TodoFrame>
      <div className="mx-auto flex w-full max-w-120 flex-col gap-4">
        <PageHeader
          title={title ?? <Skeleton className="h-6 w-40" />}
          back={{ label: "Todo", to: TODO_PATH }}
        />
        <div className="flex flex-col gap-10 text-sm">
          {status === "loading" ? (
            <RowSkeleton rows={3} inset={false} label="Loading" />
          ) : (
            <SignedIn phase={phase} retry={retry} />
          )}
        </div>
      </div>
    </TodoFrame>
  );
}
