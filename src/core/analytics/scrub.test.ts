import { describe, expect, it } from "vitest";
import { aSharePayload } from "~/fixtures";
import { SHARE_PARAM, shareUrl } from "../share";
import {
  MAX_PROPERTY_LENGTH,
  RECORDING_EVENT,
  type ScrubbableEvent,
  SHARE_LINK_PARAM,
  scrubEvent,
  scrubPath,
  scrubSearch,
  scrubUrl,
} from "./scrub";

const ORIGIN = "https://terpsicle.com";
const sharedLink = shareUrl(
  ORIGIN,
  aSharePayload({
    name: "Jane's spring",
    blocks: [{ label: "Therapy", days: ["Tu"], start: 900, end: 960 }],
  }),
);

function anEvent(
  properties: Record<string, unknown>,
  event = "$pageview",
): ScrubbableEvent {
  return { event, properties };
}

describe("scrubPath", () => {
  it("keeps the scheduler's drill-ins as their route pattern", () => {
    expect(scrubPath("/plan/course/CMSC351")).toBe("/plan/course/:code");
    expect(scrubPath("/schedule/course/CMSC351")).toBe(
      "/schedule/course/:code",
    );
    expect(
      scrubPath("/schedule/connection/M%3ASTAT400-0101%230%3ECMSC351-0301%230"),
    ).toBe("/schedule/connection/:connectionId");
    expect(scrubPath("/schedule/block/block-work")).toBe(
      "/schedule/block/:blockId",
    );
    expect(scrubPath("/schedule/result/r3")).toBe("/schedule/result/:resultId");
    // Tabs name nothing of the person's.
    expect(scrubPath("/schedule/search")).toBe("/schedule/search");
    expect(
      scrubUrl(
        "https://terpsicle.com/schedule/course/CMSC351?tab=search&term=202701",
      ),
    ).toBe(
      "https://terpsicle.com/schedule/course/:code?tab=search&term=202701",
    );
  });

  it("keeps chat paths as their route pattern", () => {
    expect(scrubPath("/chat")).toBe("/chat");
    expect(scrubPath("/chat/CMSC131")).toBe("/chat/:course");
    expect(scrubPath("/chat/CMSC131/0101")).toBe("/chat/:course/:room");
    // A professor's room names them.
    expect(scrubPath("/chat/CMSC131/pedram-sadeghian")).toBe(
      "/chat/:course/:room",
    );
    expect(scrubPath("/chat/CMSC131/0101/extra")).toBe(
      "/chat/:course/:room/:param",
    );
  });

  it("leaves other paths alone", () => {
    expect(scrubPath("/schedule")).toBe("/schedule");
    expect(scrubPath("/reviews/instructors/abc")).toBe(
      "/reviews/instructors/abc",
    );
    expect(scrubPath("/chatter/x")).toBe("/chatter/x");
  });
});

describe("scrubSearch", () => {
  it("knows the share link's param", () => {
    expect(SHARE_LINK_PARAM).toBe(SHARE_PARAM);
  });

  it("keeps allowlisted params with short, plain values", () => {
    expect(scrubSearch("?tab=generate&term=202608&view=course")).toBe(
      "?tab=generate&term=202608&view=course",
    );
    expect(scrubSearch("?error=wrong-domain&return=%2Fchat")).toBe(
      "?error=wrong-domain",
    );
  });

  it("marks a share link without its plan", () => {
    expect(
      scrubSearch(
        "?plan=eJyrVkrNS0ktUrJSMjQwMFDSUcpMUbIyMjEyMKgFAF7xBaA&tab=search",
      ),
    ).toBe("?plan=shared&tab=search");
  });

  it("drops unknown params and free text in allowed ones", () => {
    expect(scrubSearch("?q=jane&m=abc123&course=CMSC131")).toBe("");
    expect(scrubSearch("?tab=my%20therapy%20notes")).toBe("");
    expect(scrubSearch(`?tab=${"a".repeat(33)}`)).toBe("");
    expect(scrubSearch("")).toBe("");
  });
});

describe("scrubUrl", () => {
  it("turns a real share link into plan=shared", () => {
    expect(sharedLink).toContain("?plan=");
    expect(scrubUrl(sharedLink)).toBe(`${ORIGIN}/schedule?plan=shared`);
  });

  it("scrubs chat rooms, drops hashes and credentials", () => {
    expect(
      scrubUrl(`${ORIGIN}/chat/CMSC131/0101?message=msg-0000001#end`),
    ).toBe(`${ORIGIN}/chat/:course/:room`);
    expect(scrubUrl("https://user:pw@example.com/a?b=c#d")).toBe(
      "https://example.com/a",
    );
  });

  it("never keeps a calendar feed's token, over https or webcal", () => {
    const token = "c".repeat(64);
    expect(scrubUrl(`${ORIGIN}/cal/${token}.ics`)).toBe(`${ORIGIN}/cal/:token`);
    expect(scrubUrl(`webcal://terpsicle.com/cal/${token}.ics`)).not.toContain(
      token,
    );
    expect(
      scrubUrl(
        `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(`webcal://terpsicle.com/cal/${token}.ics`)}`,
      ),
    ).toBe("https://calendar.google.com/calendar/r");
  });

  it("keeps relative URLs relative and leaves non-URLs alone", () => {
    expect(scrubUrl("/schedule?plan=abc&tab=courses")).toBe(
      "/schedule?plan=shared&tab=courses",
    );
    expect(scrubUrl("$direct")).toBe("$direct");
    expect(scrubUrl("")).toBe("");
  });
});

describe("scrubEvent", () => {
  it("scrubs every URL and path PostHog sends with a pageview", () => {
    const out = scrubEvent(
      anEvent({
        $current_url: sharedLink,
        $pathname: "/schedule",
        $referrer: `${ORIGIN}/chat/CMSC131/0101`,
        $referring_domain: "terpsicle.com",
        $session_entry_url: sharedLink,
        $session_entry_referrer: "$direct",
        $prev_pageview_pathname: "/chat/CMSC131/everyone",
        $web_vitals_LCP_event: { $current_url: sharedLink, value: 1200 },
        title: "Shared schedule · Spring 2027 · Terpsicle",
      }),
    );
    expect(out?.properties).toEqual({
      $current_url: `${ORIGIN}/schedule?plan=shared`,
      $pathname: "/schedule",
      $referrer: `${ORIGIN}/chat/:course/:room`,
      $referring_domain: "terpsicle.com",
      $session_entry_url: `${ORIGIN}/schedule?plan=shared`,
      $session_entry_referrer: "$direct",
      $prev_pageview_pathname: "/chat/:course/:room",
      $web_vitals_LCP_event: {
        $current_url: `${ORIGIN}/schedule?plan=shared`,
        value: 1200,
      },
    });
    expect(JSON.stringify(out)).not.toContain("Therapy");
  });

  it("scrubs $set and $set_once too", () => {
    const out = scrubEvent({
      ...anEvent({}),
      $set: { $current_url: sharedLink },
      $set_once: {
        $initial_current_url: sharedLink,
        $initial_pathname: "/chat/1/2",
      },
    });
    expect(out?.$set).toEqual({
      $current_url: `${ORIGIN}/schedule?plan=shared`,
    });
    expect(out?.$set_once).toEqual({
      $initial_current_url: `${ORIGIN}/schedule?plan=shared`,
      $initial_pathname: "/chat/:course/:room",
    });
  });

  it("drops the page's title from every event, whatever page it says it's on", () => {
    // PostHog reads document.title at pushState, before the next page has
    // written its own: this is a Reviews page view as it's really sent.
    const title = "Backup for Sam · Spring 2027 · Terpsicle";
    for (const event of ["$pageview", "$pageleave", "$autocapture", "app_open"])
      expect(
        scrubEvent(
          anEvent(
            {
              $current_url: `${ORIGIN}/reviews`,
              $pathname: "/reviews",
              $prev_pageview_pathname: "/schedule/courses",
              title,
            },
            event,
          ),
        )?.properties,
      ).toEqual({
        $current_url: `${ORIGIN}/reviews`,
        $pathname: "/reviews",
        $prev_pageview_pathname: "/schedule/courses",
      });
  });

  it("drops every other property that would carry a title", () => {
    const title = "Two majors · Plan · Terpsicle";
    const titles = {
      title,
      $title: title,
      $prev_pageview_title: title,
      $initial_title: title,
      $session_entry_title: title,
    };
    const out = scrubEvent({
      ...anEvent({ ...titles, $web_vitals_LCP_event: { ...titles, value: 1 } }),
      $set: titles,
      $set_once: titles,
    });
    expect(out).toEqual({
      event: "$pageview",
      properties: { $web_vitals_LCP_event: { value: 1 } },
      $set: {},
      $set_once: {},
    });
  });

  it("never lets session recording data out, from any page", () => {
    for (const path of ["/schedule", "/", "/reviews", "/settings", "/chat/1/2"])
      expect(
        scrubEvent(
          anEvent(
            { $current_url: `${ORIGIN}${path}`, $snapshot_data: [{ type: 4 }] },
            RECORDING_EVENT,
          ),
        ),
      ).toBeNull();
  });

  it("scrubs link hrefs in the clicked element's chain", () => {
    const out = scrubEvent(
      anEvent(
        {
          $elements_chain: `a.link:href="/schedule?plan=abc"attr__href="/chat/CMSC131/0101"nth-child="1"text="Open"`,
        },
        "$autocapture",
      ),
    );
    expect(out?.properties.$elements_chain).toBe(
      `a.link:href="/schedule?plan=shared"attr__href="/chat/:course/:room"nth-child="1"`,
    );
  });

  describe("click events and data-private text", () => {
    const click = (properties: Record<string, unknown>) =>
      scrubEvent(anEvent(properties, "$autocapture"), {
        privateText: () => ["  Therapy ", "Jane  Doe", "x"],
      });

    it("removes text and attributes holding private text", () => {
      const out = click({
        $el_text: "Therapy Tu 3pm",
        $elements_chain: `button:attr__aria-label="Edit Therapy"nth-child="2"text="Therapy Tu 3pm";li.row:nth-child="1"`,
        $elements: [
          {
            tag_name: "button",
            $el_text: "Therapy",
            "attr__aria-label": "Edit therapy",
          },
        ],
      });
      expect(out?.properties).toEqual({
        $elements_chain: `button:nth-child="2";li.row:nth-child="1"`,
        $elements: [{ tag_name: "button" }],
      });
    });

    it("drops all element text even without a private match", () => {
      expect(click({ $el_text: "Signed in as jane doe" })?.properties).toEqual(
        {},
      );
      expect(
        click({ $el_text: "Therapy-adjacent" })?.properties.$el_text,
      ).toBeUndefined();
      expect(
        click({ $el_text: "Therapyish" })?.properties.$el_text,
      ).toBeUndefined();
      expect(
        click({ $el_text: "x marks" })?.properties.$el_text,
      ).toBeUndefined();
    });

    it("keeps only public control markers, even with no private text on screen", () => {
      const out = click({
        $external_click_url: "mailto:jd@umd.edu",
        $elements_chain:
          'button.group/button.secret:attr__data-slot="button"attr__data-testid="course-row-CMSC351"attr__aria-label="Jane; Doe"attr__type="button"nth-of-type="3";a:href="mailto:jd@umd.edu"',
        $elements: [
          {
            tag_name: "button",
            classes: ["group/button", "secret"],
            nth_of_type: 3,
            nth_child: 4,
            "attr__data-slot": "button",
            "attr__data-testid": "feedback-button",
            "attr__data-variant": "ghost",
            attr__role: "menuitem",
            attr__type: "button",
            attr__placeholder: "name",
            attr__value: "unknown",
            attr__title: "unknown",
            attr__href: "mailto:jd@umd.edu",
            "attr__data-ph-capture-attribute-note": "unknown",
            attr__id: "private",
          },
        ],
        note: "unknown",
      });
      expect(out?.properties).toEqual({
        $elements_chain:
          'button.group/button:attr__data-slot="button"attr__type="button"nth-of-type="3";a:',
        $elements: [
          {
            tag_name: "button",
            classes: ["group/button"],
            nth_of_type: 3,
            nth_child: 4,
            "attr__data-slot": "button",
            "attr__data-testid": "feedback-button",
            "attr__data-variant": "ghost",
            attr__role: "menuitem",
            attr__type: "button",
          },
        ],
      });
    });

    it("drops malformed chains instead of passing through stray text", () => {
      expect(
        click({ $elements_chain: 'button:text="Jane Doe' })?.properties,
      ).toEqual({});
    });

    it("handles escaped quotes inside discarded text", () => {
      const out = scrubEvent(
        anEvent(
          { $elements_chain: `button:text="Edit \\"Gym\\""` },
          "$autocapture",
        ),
        { privateText: () => [`"Gym"`] },
      );
      expect(out?.properties.$elements_chain).toBe("button:");
    });

    it("never sends copied text", () => {
      const out = scrubEvent(
        anEvent({ $selected_content: "anything" }, "$copy_autocapture"),
      );
      expect(out?.properties).toEqual({});
    });

    it("leaves our own events' properties alone", () => {
      const out = scrubEvent(anEvent({ via: "Therapy" }, "block_created"), {
        privateText: () => ["Therapy"],
      });
      expect(out?.properties).toEqual({ via: "Therapy" });
    });
  });

  it("drops our own events that carry long text", () => {
    const long = "a".repeat(MAX_PROPERTY_LENGTH + 1);
    expect(scrubEvent(anEvent({ via: long }, "block_created"))).toBeNull();
    expect(scrubEvent(anEvent({ list: [long] }, "block_created"))).toBeNull();
    expect(
      scrubEvent(anEvent({ via: "a".repeat(MAX_PROPERTY_LENGTH) }, "x")),
    ).not.toBeNull();
    // PostHog's own properties are its business.
    expect(
      scrubEvent(anEvent({ $raw_user_agent: long, title: long }, "x")),
    ).not.toBeNull();
    expect(
      scrubEvent(anEvent({ $elements_chain: long }, "$autocapture")),
    ).not.toBeNull();
  });

  it("doesn't change the event it was given", () => {
    const event = anEvent({ $current_url: sharedLink });
    scrubEvent(event);
    expect(event.properties.$current_url).toBe(sharedLink);
  });
});

describe("exception privacy", () => {
  const capture = (
    value: string,
    url = sharedLink,
    privateText: string[] = [],
  ) =>
    scrubEvent(
      {
        ...anEvent(
          {
            $cookieless_mode: true,
            $host: "terpsicle.com",
            app_version: "abc1234",
            $current_url: url,
            $exception_message: value,
            $exception_steps: [{ message: value }],
            $exception_stack_trace_raw: value,
            $exception_list: [
              {
                type: "TypeError",
                value,
                stacktrace: {
                  type: "raw",
                  frames: [
                    { filename: url, function: value },
                    {
                      filename: `${ORIGIN}/assets/app-a1b2c3d4.js?plan=secret`,
                      function: value,
                      lineno: 12,
                      colno: 34,
                      context_line: value,
                      vars: { name: value },
                    },
                  ],
                },
              },
              {
                type: value,
                value: "Somebody's notes",
                mechanism: { source: value },
              },
            ],
          },
          "$exception",
        ),
        $set: { message: value },
        $set_once: { stack: value },
      },
      { privateText: () => privateText },
    );

  it.each([
    [sharedLink, "/schedule?plan=shared"],
    [`${ORIGIN}/cal/private-feed.ics`, "/cal/:token"],
    [`${ORIGIN}/chat/CMSC131/0101`, "/chat/:course/:room"],
  ])(
    "keeps only the scrubbed route, error class and build coordinates for %s",
    (url, path) => {
      expect(capture(`Jane Doe <jane@umd.edu> ${url}`, url)).toEqual({
        event: "$exception",
        properties: {
          $cookieless_mode: true,
          $host: "terpsicle.com",
          app_version: "abc1234",
          $current_url: ORIGIN + path,
          $exception_level: "error",
          $exception_list: [
            {
              type: "TypeError",
              stacktrace: {
                type: "raw",
                frames: [
                  {
                    platform: "web:javascript",
                    filename: `${ORIGIN}/assets/app-a1b2c3d4.js`,
                    lineno: 12,
                    colno: 34,
                  },
                ],
              },
            },
            { type: "Error" },
          ],
        },
      });
    },
  );

  it("drops a known diagnostic too if it quotes private text", () => {
    const diagnostic = "Failed to fetch";
    expect(JSON.stringify(capture(diagnostic))).toContain(diagnostic);
    expect(
      JSON.stringify(capture(diagnostic, sharedLink, ["FETCH"])),
    ).not.toContain(diagnostic);
  });

  it("drops encoded private text and external feed URLs from exception context", () => {
    for (const url of [
      `${ORIGIN}/Jane%20Doe`,
      "https://calendar.example/private.ics",
    ])
      expect(
        capture("Load failed", url, ["Jane Doe"])?.properties,
      ).not.toHaveProperty("$current_url");
  });

  it("rejects long messages and arbitrary short text, even off the page", () => {
    for (const text of ["x".repeat(MAX_PROPERTY_LENGTH + 1), "Gym", "jd12345"])
      expect(JSON.stringify(capture(text))).not.toContain(text);
  });
});
