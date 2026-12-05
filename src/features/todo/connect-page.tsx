import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { feedWords } from "~/core/todo";
import { useAccount } from "~/features/auth/account-store";
import { GoogleButton } from "~/features/auth/sign-in-panel";
import { usePushAskCard } from "~/features/notifications/push-ask";
import { PushAskCard } from "~/features/notifications/push-ask-card";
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

  if (!feed)
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted">{WHAT_COMES_THROUGH}</p>
        <ConnectSteps />
        <ConnectForm onConnected={() => setConnected(true)} />
        <p className="text-muted text-sm">{LINK_IS_SECRET}</p>
      </div>
    );

  const words = feedWords(feed, now);
  return (
    <div className="flex flex-col gap-3">
      {feed.status === "broken" ? (
        <>
          <p className="text-fg">{words.problem}</p>
          <ConnectSteps />
          <ConnectForm submitLabel="Connect the new link" />
        </>
      ) : (
        <>
          <p className="text-fg" role="status">
            {connected ? "Connected. " : "ELMS is connected. "}
            {words.synced
              ? `${words.synced.replace(/^ELMS (\w)/, (_, first: string) => first.toUpperCase())}; we check it about every 20 minutes.`
              : "We haven't read it yet."}
          </p>
          {words.problem ? (
            <p className="text-muted text-sm">{words.problem}</p>
          ) : null}
          <PushAskCard moment="todo-connected" />
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <WithTooltip label="Back to your calendar">
          <Button render={<Link to={TODO_PATH} />}>See your calendar</Button>
        </WithTooltip>
        <WithTooltip label="Stop reading ELMS and delete the link and its deadlines">
          <Button variant="ghost" onClick={onDisconnect}>
            Disconnect
          </Button>
        </WithTooltip>
      </div>
      <p className="text-muted text-sm">{LINK_IS_SECRET}</p>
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
  const { feed } = useElmsSync();
  // Leaving the page ends Undo's window: send the disconnect now.
  useEffect(() => {
    window.addEventListener("pagehide", flushDisconnect);
    return () => window.removeEventListener("pagehide", flushDisconnect);
  }, []);

  return (
    <>
      <PageSection title={feed ? "Your link" : "Paste your link"}>
        {phase === "ready" ? (
          <Connection />
        ) : phase === "failed" ? (
          <InlineError
            message="We couldn't check your ELMS connection. Check your internet and try again."
            onRetry={retry}
          />
        ) : (
          <RowSkeleton
            rows={2}
            inset={false}
            label="Checking your ELMS connection"
          />
        )}
      </PageSection>
      <PageSection title="Add a calendar file">
        <p className="text-muted">
          Have deadlines that aren't in ELMS? Export them as an .ics file and
          add it here. It's read on this device; only the deadlines in it are
          saved. Files don't update. Drop a new one when your deadlines change.
        </p>
        <FileDrop />
      </PageSection>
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
  return (
    <TodoFrame>
      <PageHeader
        title={
          status === "signed-out"
            ? "Connect ELMS"
            : (title ?? <Skeleton className="h-6 w-40" />)
        }
        back={{ label: "Todo", to: TODO_PATH }}
      />
      <div className="flex flex-col gap-6">
        {status === "loading" ? (
          <RowSkeleton rows={3} inset={false} label="Loading" />
        ) : status === "signed-out" ? (
          <div className="flex flex-col gap-3">
            <p className="text-fg">
              Sign in to connect ELMS. It takes a minute: you copy your
              calendar's link from ELMS and paste it here, and your deadlines
              stay with your account.
            </p>
            <p className="text-muted">{WHAT_COMES_THROUGH}</p>
            <GoogleButton
              returnTo={TODO_CONNECT_PATH}
              from="todo"
              className="w-fit"
            />
          </div>
        ) : (
          <SignedIn phase={phase} retry={retry} />
        )}
      </div>
    </TodoFrame>
  );
}
