import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { scopeList } from "~/core/agents/scopes";
import type { AgentGrant } from "~/core/schema/agents";
import { agentsApi } from "~/server/fns/agents";
import { retryApi } from "~/server/fns/api";
import { usePressTwice } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { ListRow } from "~/ui/list-row";
import { RowSkeleton } from "~/ui/skeleton";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";

// Settings › Connected apps: every app the person let act for them through the
// MCP server's account tools (docs/MCP.md, "Signing in"), with what it may do
// and when it was last used. Disconnect ends it at once. It has no undo, unlike
// the rest of the app: the app's tokens are gone, so only the app can ask
// again. So it takes two presses on the same spot, as big deletes do.

const agentsKey = ["agents", "list"] as const;

const DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/** "Last used Dec 7" or "Connected Dec 5". */
function when(grant: AgentGrant): string {
  return grant.lastUsedAt
    ? `Last used ${DAY.format(new Date(grant.lastUsedAt))}`
    : `Connected ${DAY.format(new Date(grant.createdAt))}`;
}

export function ConnectedAppsSection() {
  const list = useQuery({
    queryKey: agentsKey,
    queryFn: () => agentsApi.list(),
    retry: retryApi,
  });
  return (
    <div className="flex flex-col gap-2">
      {list.data ? (
        list.data.grants.length === 0 ? (
          <p className="text-muted text-xs">
            No apps can act for you. An AI app like Claude or ChatGPT can
            connect to your Terpsicle at{" "}
            <span className="ident text-fg">terpsicle.com/mcp</span>, after you
            sign in and say what it may do. <AgentsLink />
          </p>
        ) : (
          <>
            <ul className="flex flex-col">
              {list.data.grants.map((g) => (
                <AppRow key={g.id} grant={g} />
              ))}
            </ul>
            <p className="text-muted text-xs">
              <AgentsLink />
            </p>
          </>
        )
      ) : list.isError ? (
        <InlineError
          message="We couldn't load your connected apps. Check your connection and try again."
          onRetry={() => void list.refetch()}
        />
      ) : (
        <RowSkeleton
          rows={1}
          inset={false}
          label="Loading your connected apps"
        />
      )}
    </div>
  );
}

/** Each app's steps, on /agents. */
function AgentsLink() {
  return (
    <WithTooltip label="How to add Terpsicle to Claude, ChatGPT or Gemini">
      <Link
        to="/agents"
        className="text-fg underline decoration-hairline-strong underline-offset-2 hover:decoration-fg"
      >
        How to connect an app
      </Link>
    </WithTooltip>
  );
}

function AppRow({ grant }: { grant: AgentGrant }) {
  const client = useQueryClient();
  const { armed, press } = usePressTwice("Disconnect?");
  const disconnect = useMutation({
    mutationFn: () => agentsApi.disconnect(grant.id),
    onSuccess: () => {
      client.setQueryData(
        agentsKey,
        (old: { grants: AgentGrant[] } | undefined) =>
          old ? { grants: old.grants.filter((g) => g.id !== grant.id) } : old,
      );
      noteToast(`Disconnected ${grant.clientName}`, {
        description: "To use it again, connect it from the app.",
      });
    },
    onError: () =>
      noteToast(`Couldn't disconnect ${grant.clientName}`, {
        description: "Check your connection and try again.",
      }),
  });
  const from = grant.clientDomain ?? grant.redirectHost;
  return (
    <ListRow
      as="li"
      className="mx-0 px-0"
      data-testid={`connected-app-${grant.id}`}
      secondary={`${from} · ${scopeList(grant.scopes)} · ${when(grant)}`}
      trail={
        <WithTooltip
          label={
            armed
              ? "Press again to disconnect"
              : `Stop ${grant.clientName} acting for you, now`
          }
        >
          <Button
            // Not red: that's for deleting (docs/RULES.md §7).
            variant={armed ? "outline" : "ghost"}
            size="row"
            disabled={disconnect.isPending}
            data-armed={armed || undefined}
            onClick={() => {
              if (press()) disconnect.mutate();
            }}
          >
            {armed ? (
              // Said aloud as it changes, like a press-twice menu item.
              <span aria-live="assertive">Disconnect?</span>
            ) : (
              "Disconnect"
            )}
          </Button>
        </WithTooltip>
      }
    >
      <span className="font-medium text-fg">{grant.clientName}</span>
    </ListRow>
  );
}
