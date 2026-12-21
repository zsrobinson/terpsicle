// Bundle only the observers we use, under the site's script policy. The
// unbundled SDK entry point also lets us turn off its storage probe below.
import { BrowserAutocapture } from "posthog-js/lib/src/browser-autocapture";
import "posthog-js/lib/src/entrypoints/dead-clicks-autocapture";
import "posthog-js/lib/src/entrypoints/exception-autocapture";
import { init_as_module } from "posthog-js/lib/src/posthog-core";
import "posthog-js/lib/src/entrypoints/web-vitals";
import { DeadClicksAutocapture } from "posthog-js/lib/src/extensions/dead-clicks-autocapture";
import { ExceptionObserver } from "posthog-js/lib/src/extensions/exception-autocapture";
import { HistoryAutocapture } from "posthog-js/lib/src/extensions/history-autocapture";
import { WebVitalsAutocapture } from "posthog-js/lib/src/extensions/web-vitals";
import { PostHogExceptions } from "posthog-js/lib/src/posthog-exceptions";
import { localStore } from "posthog-js/lib/src/storage";
import {
  clearLegacyAnalytics,
  pagePrivateText,
  posthogOptions,
} from "./posthog-options";

export function startPostHog(token: string) {
  clearLegacyAnalytics();
  // Even in memory mode, 1.434.13 probes localStorage by writing
  // __mplssupport__ to check for ph_debug. Disable only the SDK's adapter.
  localStore._is_supported = () => false;
  const posthog = init_as_module();
  posthog.init(token, {
    ...posthogOptions(pagePrivateText),
    __extensionClasses: {
      autocapture: BrowserAutocapture,
      historyAutocapture: HistoryAutocapture,
      deadClicksAutocapture: DeadClicksAutocapture,
      webVitalsAutocapture: WebVitalsAutocapture,
      exceptionObserver: ExceptionObserver,
      exceptions: PostHogExceptions,
    },
  });
  return posthog;
}
