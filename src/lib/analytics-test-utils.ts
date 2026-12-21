import { autocapturePropertiesForElement } from "posthog-js/lib/src/autocapture";
import { expect, vi } from "vitest";
import { posthogOptions } from "./posthog-options";

// Exercise the last line of defense with both SDK formats, even if the
// selector exclusions, text masking and private text lookup all failed.
export function expectPrivateClicks(button: HTMLElement, secret: string) {
  expect(button).toHaveAttribute("data-private");
  const before = posthogOptions(() => []).before_send;
  if (typeof before !== "function") throw new Error("no before_send");
  // happy-dom enumerates a second, undefined ":name" key per attribute.
  // Give the SDK the same indexed attributes a browser enumerates.
  const get = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "attributes",
  )?.get;
  if (!get) throw new Error("no attributes getter");
  const attributes = vi
    .spyOn(Element.prototype, "attributes", "get")
    .mockImplementation(function (this: Element) {
      return new Proxy(get.call(this), {
        ownKeys: (map) => Object.keys(map).filter((key) => /^\d+$/.test(key)),
      });
    });
  try {
    for (const elementsChainAsString of [true, false]) {
      const { props } = autocapturePropertiesForElement(button, {
        e: new MouseEvent("click"),
        maskAllElementAttributes: false,
        maskAllText: false,
        elementsChainAsString,
        disableCaptureUrlHashes: false,
      });
      expect(JSON.stringify(props)).toContain(secret);
      for (const event of ["$autocapture", "$rageclick", "$dead_click"]) {
        const result = before({ event, properties: props, uuid: "u" });
        expect(result?.properties.$elements_chain).toMatch(/^button[.:]/);
        expect(JSON.stringify(result)).not.toMatch(/Jane|Doe|Therapy|Gym/);
      }
    }
  } finally {
    attributes.mockRestore();
  }
}
