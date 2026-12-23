// The fields we use from SDK events. Only the SDK can emit these, so
// track() can't bypass its observers or attach arbitrary exception text.
export interface AnalyticsContext {
  app_version: string;
  viewport: "phone" | "tablet" | "desktop";
  theme: "light" | "dark";
  signed_in: boolean;
  installed: boolean;
}

export interface AnalyticsPrivacy {
  $geoip_disable: true;
}

export const ANALYTICS_PRIVACY: AnalyticsPrivacy = { $geoip_disable: true };

interface Page {
  $current_url: string;
  $pathname: string;
}
interface PageTiming extends Page {
  $prev_pageview_pathname?: string;
  $prev_pageview_duration?: number;
}

interface Click extends Page {
  $prev_pageview_pathname?: string;
  $event_type?: string;
  $elements_chain?: string;
  $elements?: {
    tag_name?: string;
    nth_child?: number;
    nth_of_type?: number;
    classes?: string[];
    attr__href?: string;
    attr__role?: string;
    attr__type?: string;
    "attr__data-slot"?: string;
    "attr__data-variant"?: string;
    "attr__data-testid"?: string;
  }[];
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
