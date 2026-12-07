// Connected apps' routes (docs/MCP.md, "Signed-in server"), signed in only.
// Apart from ~/server/fns/api so only /settings and /oauth/consent carry them.
import {
  AgentDisconnectInputSchema,
  AgentDisconnectResultSchema,
  AgentGrantsInputSchema,
  AgentGrantsResultSchema,
  ConsentViewInputSchema,
  ConsentViewResultSchema,
} from "~/core/schema/agents";
import { type ApiOptions, call } from "./api";

export const agentsApi = {
  /** What the consent page shows for its handle. */
  consent: (handle: string, options?: ApiOptions) =>
    call(
      "agents/consent",
      ConsentViewInputSchema,
      ConsentViewResultSchema,
      { handle },
      options,
    ),
  /** The person's connected apps. */
  list: (options?: ApiOptions) =>
    call(
      "agents/list",
      AgentGrantsInputSchema,
      AgentGrantsResultSchema,
      {},
      options,
    ),
  /** Ends one connection now. */
  disconnect: (id: string, options?: ApiOptions) =>
    call(
      "agents/disconnect",
      AgentDisconnectInputSchema,
      AgentDisconnectResultSchema,
      { id },
      options,
    ),
};
