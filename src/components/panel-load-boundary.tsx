import { Component, type ReactNode } from "react";
import { isChunkLoadError } from "~/lib/chunk-load-error";
import { InlineError } from "~/ui/inline-error";
import { PanelHeader } from "./panel";

// A view that loads on first use (a route's chunk, the phone drawer) can
// fail to arrive: offline, or a deploy removed the old chunk. Say so in the
// panel, not the whole page. A failed lazy component stays failed, so the
// way out is a reload; plans and the view are saved, so nothing's lost.

export { ChunkLoadError, isChunkLoadError } from "~/lib/chunk-load-error";

export class PanelLoadBoundary extends Component<
  { title: string; tool?: boolean; children: ReactNode },
  { error: unknown }
> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error };
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;
    // Only a chunk that didn't arrive is this boundary's; a bug goes on up.
    if (!isChunkLoadError(error)) throw error;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <PanelHeader title={this.props.title} tool={this.props.tool} />
        <InlineError
          className="px-4"
          message={`Couldn't load ${this.props.title}. Check your connection, then reload. Your schedules and plans are saved.`}
          reload
          retryTooltip={`Reload Terpsicle to load ${this.props.title}`}
        />
      </div>
    );
  }
}
