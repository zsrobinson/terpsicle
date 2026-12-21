// PostHog's settings, loaded with posthog-js (initAnalytics in ./analytics),
// so none of this is in any page's eager bundle.

import type { PostHogConfig } from "posthog-js/lib/src/types";
import {
  ANALYTICS_PRIVACY,
  type AnalyticsContext,
  noAutocaptureUrlPatterns,
  scrubEvent,
} from "~/core/analytics";
import { POSTHOG_ORIGIN } from "~/core/analytics/origin";
import { isStandalone } from "~/features/pwa/install-state";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { bootSignedIn } from "./boot-hints";
import { COMPACT_SIDEBAR_QUERY } from "./sidebar-width";

/** Marks what's private to the person: names, emails, block labels. */
export const PRIVATE_SELECTOR = "[data-private]";

export function analyticsContext(): AnalyticsContext {
  return {
    app_version: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev",
    viewport: window.matchMedia(MOBILE_QUERY).matches
      ? "phone"
      : window.matchMedia(COMPACT_SIDEBAR_QUERY).matches
        ? "tablet"
        : "desktop",
    theme: document.documentElement.classList.contains("dark")
      ? "dark"
      : "light",
    signed_in: bootSignedIn(),
    installed: isStandalone(),
  };
}

// Older builds kept PostHog state across visits. No migration marker needed.
export function clearLegacyAnalytics(): void {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const store = window[name];
      for (let i = store.length - 1; i >= 0; --i) {
        const key = store.key(i);
        if (key?.startsWith("ph_")) store.removeItem(key);
      }
    } catch {
      // Either store can be blocked.
    }
  }
}

// mask_all_element_attributes would also remove classes, links and
// control markers. The allow-list in scrubEvent covers both SDK formats.
const ignoredAttributes = [
  "aria-label",
  "title",
  "placeholder",
  "value",
  "data-words",
  "data-holds",
];

const ignored = [
  PRIVATE_SELECTOR,
  "[data-feedback-ui]",
  ".ph-no-autocapture",
  "[data-ph-no-autocapture]",
  ".ph-no-capture",
];

export function posthogOptions(
  privateText: () => readonly string[],
): Partial<PostHogConfig> {
  return {
    api_host: POSTHOG_ORIGIN,
    ui_host: "https://us.posthog.com",
    // We never call identify(), so every visitor stays anonymous.
    person_profiles: "identified_only",
    cookieless_mode: "always",
    persistence: "memory",
    disable_persistence: true,
    disableDeviceModel: true,
    // Campaign codes and search terms bypass URL scrubbing as separate fields.
    save_campaign_params: false,
    save_referrer: false,
    property_denylist: [
      "ph_keyword",
      "$screen_height",
      "$screen_width",
      "$viewport_height",
      "$viewport_width",
    ],
    mask_all_text: true,
    advanced_disable_flags: true,
    disable_external_dependency_loading: true,
    loaded: (client) => {
      client.register(analyticsContext());
    },
    capture_pageview: "history_change",
    capture_pageleave: true,
    capture_performance: {
      web_vitals: true,
      web_vitals_allowed_metrics: ["LCP", "INP", "CLS"],
      web_vitals_attribution: false,
    },
    capture_exceptions: true,
    rageclick: { css_selector_ignorelist: [...ignored, ".ph-no-rageclick"] },
    capture_dead_clicks: {
      css_selector_ignorelist: [...ignored, ".ph-no-deadclick"],
      capture_dead_swipes: false,
      element_attribute_ignorelist: ignoredAttributes,
    },
    autocapture: {
      url_ignorelist: noAutocaptureUrlPatterns(),
      css_selector_ignorelist: ignored,
      capture_copied_text: false,
      element_attribute_ignorelist: ignoredAttributes,
    },
    // We don't run surveys; don't download their code.
    disable_surveys: true,
    // No session recordings, whatever the PostHog project says (the owner's
    // call; `scrubEvent` drops any recording data too). Nothing may call
    // startSessionRecording().
    disable_session_recording: true,
    before_send: (event) => {
      const safe = event && scrubEvent(event, { privateText });
      if (safe) Object.assign(safe.properties, ANALYTICS_PRIVACY);
      return safe;
    },
  };
}

/** Every piece of text in the page's private elements, for `scrubEvent`. */
export function pagePrivateText(root: ParentNode = document): string[] {
  const texts: string[] = [];
  for (const element of root.querySelectorAll(PRIVATE_SELECTOR)) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      texts.push(node.textContent ?? "");
    for (const name of ["alt", "title", "aria-label"]) {
      const value = element.getAttribute(name);
      if (value) texts.push(value);
    }
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    )
      texts.push(element.value);
  }
  return texts;
}
