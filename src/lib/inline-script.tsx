import { INLINE_SCRIPTS } from "virtual:terpsicle/inline-scripts";
import type { InlineScriptName } from "./inline-scripts";

/**
 * One of the document's inline scripts (inline-scripts.ts), as the build
 * made it, so its text matches the hash in the Worker's CSP.
 *
 * Only the Worker renders the text. In the browser the HTML's scripts have run
 * and hydration keeps them as they are, so the app's code doesn't carry them.
 */
export function InlineScript({ name }: { name: InlineScriptName }) {
  return (
    <script
      suppressHydrationWarning
      // biome-ignore lint/security/noDangerouslySetInnerHtml: build-time constant text from inline-scripts.ts, allowed by hash in the CSP
      dangerouslySetInnerHTML={{
        __html: import.meta.env.SSR ? INLINE_SCRIPTS[name] : "",
      }}
    />
  );
}
