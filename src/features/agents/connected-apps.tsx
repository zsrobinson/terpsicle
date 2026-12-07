import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { scopeList } from "~/core/agents/scopes";
import type { AgentGrant } from "~/core/schema/agents";
import { agentsApi } from "~/server/fns/agents";
import { retryApi } from "~/server/fns/api";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { ListRow } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { RowSkeleton } from "~/ui/skeleton";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";

// Settings → "Connected apps" (`/settings#connected-apps`): every app the
// person let act for them through the signed-in MCP server (docs/MCP.md,
// "Signed-in server"), with what it may do and when it was last used.
// Disconnect ends it at once. It has no undo, unlike the rest of the app
// (DESIGN §5): the app's tokens are gone, so only the app can ask again.

const CONNECTED_APPS_ID = "connected-apps";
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
    <PageSection
      id={CONNECTED_APPS_ID}
      title="Connected apps"
      className="scroll-mt-4"
    >
      {list.data ? (
        list.data.grants.length === 0 ? (
          <p className="text-muted text-xs">
            No apps can act for you. An AI app like Claude or ChatGPT can
            connect to your Terpsicle at{" "}
            <span className="ident text-fg">terpsicle.com/mcp/account</span>,
            after you say what it may do. <AgentsLink />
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
    </PageSection>
  );
}

/** Each app's steps, on /agents. */
function AgentsLink() {
  return (
    <WithTooltip label="Steps for Claude, ChatGPT, Codex and more">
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
        <WithTooltip label={`Stop ${grant.clientName} acting for you, now`}>
          <Button
            variant="ghost"
            size="row"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate()}
          >
            Disconnect
          </Button>
        </WithTooltip>
      }
    >
      <span className="font-medium text-fg">{grant.clientName}</span>
    </ListRow>
  );
}
