import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StartPage } from "./start-page";
import { renderInRouter } from "./test-utils";

describe("StartPage", () => {
  const page = (inCanvas: boolean) =>
    renderInRouter(
      <StartPage
        inCanvas={inCanvas}
        mark={<svg data-testid="mark" />}
        title="See what's due"
        line="Your assignments, on the days they're due."
        primary={{ label: "Connect ELMS", to: "/todo/connect" }}
        question={<label htmlFor="since">Since</label>}
        example={<p>Mon</p>}
      >
        <p>Before you start</p>
      </StartPage>,
    );

  it.each([false, true])(
    "reads mark, title, sentence, question, action, words, example, then the footer (in a canvas: %s)",
    async (inCanvas) => {
      page(inCanvas);
      const title = await screen.findByRole("heading", {
        level: 1,
        name: "See what's due",
      });
      const order = [
        screen.getByTestId("mark"),
        title,
        screen.getByText("Your assignments, on the days they're due."),
        screen.getByText("Since"),
        screen.getByRole("link", { name: "Connect ELMS" }),
        screen.getByText("Before you start"),
        screen.getByText("Example"),
        screen.getByRole("contentinfo"),
      ];
      order.slice(1).forEach((el, i) => {
        expect(
          (order[i] as Node).compareDocumentPosition(el) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      });
      expect(
        within(screen.getByRole("contentinfo")).getByRole("link", {
          name: "Privacy",
        }),
      ).toBeVisible();
    },
  );

  it("brings its own main, but not inside a canvas, which is one", async () => {
    page(false);
    expect(await screen.findByRole("main")).toBeVisible();
  });

  it("has no main of its own in a canvas", async () => {
    page(true);
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("main")).toBeNull();
  });
});
