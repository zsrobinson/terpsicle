// The fields we use from SDK events. Only the SDK can emit these, so
// track() can't bypass its observers or attach arbitrary exception text.
export interface AnalyticsContext {
  app_version: string;
  viewport: "phone" | "tablet" | "desktop";
  theme: "light" | "dark";
  signed_in: boolean;
  installed: boolean;
}

interface Page {
  $current_url: string;
  $pathname: string;
}
interface PageTiming extends Page {
  $prev_pageview_pathname?: string;
  $prev_pageview_duration?: number;
}

interface Click extends Page {
  $event_type?: string;
  $elements_chain?: string;
  $el_text?: string;
}
export interface AutomaticEvents {
  $pageview: PageTiming;
  $pageleave: PageTiming;
  $web_vitals: Page & {
    $web_vitals_LCP_value?: number;
    $web_vitals_INP_value?: number;
    $web_vitals_CLS_value?: number;
  };
  $autocapture: Click;
  $rageclick: Click;
  $dead_click: Click;
  $exception: Partial<Page> & {
    $exception_list: SafeException[];
    $exception_level: "error";
  };
}

export interface SafeException {
  type: string;
  value?: string;
  stacktrace?: {
    type: "raw";
    frames: {
      platform: "web:javascript";
      filename: string;
      lineno?: number;
      colno?: number;
    }[];
  };
}
