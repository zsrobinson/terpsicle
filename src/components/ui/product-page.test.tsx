import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductPage } from "./product-page";
import { renderInRouter } from "./test-utils";

// A page picks a width and never invents one; only pages you read get the
// footer, and the frame, not the page, draws the bar.

describe("ProductPage", () => {
  it.each([["note", "max-w-[560px]"]] as const)(
    "a %s page is one column with the footer",
    async (width, cls) => {
      renderInRouter(
        <ProductPage width={width}>
          <p>Body</p>
        </ProductPage>,
      );
      const main = await screen.findByRole("main");
      expect(main).toHaveClass(cls, "mx-auto", "px-4", "pt-4");
      expect(main).toHaveTextContent("Body");
      const footer = screen.getByRole("contentinfo");
      // A 40px line of links, which wraps rather than run past the page.
      expect(footer).toHaveClass(cls, "flex-wrap", "*:min-h-10");
      expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
        "href",
        "/privacy",
      );
      expect(
        screen.getByRole("link", { name: "Terms of use" }),
      ).toHaveAttribute("href", "/terms");
      expect(screen.getByRole("link", { name: "AI agents" })).toHaveAttribute(
        "href",
        "/agents",
      );
      expect(
        screen.getByRole("link", { name: "About Terpsicle" }),
      ).toHaveAttribute("href", "/?stay");
      expect(screen.queryByRole("banner")).toBeNull();
    },
  );

  // A page of words is one column centred on the sheet, at the kit's
  // widths (docs/RULES.md §2), with its gutter outside it.
  it.each([
    ["text", "max-w-[720px]", true],
    ["wide", "max-w-[1120px]", false],
  ] as const)(
    "a %s page is one centred column of its width",
    async (width, cls, footer) => {
      renderInRouter(
        <ProductPage width={width}>
          <p>Body</p>
        </ProductPage>,
      );
      const main = await screen.findByRole("main");
      expect(main).toHaveClass(cls, "mx-auto", "pt-4", "md:pt-8");
      expect(main).not.toHaveClass("px-4");
      expect(main).toHaveAttribute("data-reading-column", width);
      expect(main.parentElement).toHaveClass("px-4", "md:px-6");
      expect(screen.queryByRole("contentinfo") !== null).toBe(footer);
      if (footer)
        expect(screen.getByRole("contentinfo")).toHaveClass(cls, "mx-auto");
    },
  );

  it("drops the footer on a reading page that asks", async () => {
    renderInRouter(
      <ProductPage width="text" footer={false}>
        Body
      </ProductPage>,
    );
    await screen.findByRole("main");
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });

  it("gives an app page 1120px and no footer", async () => {
    renderInRouter(<ProductPage width="app">Body</ProductPage>);
    expect(await screen.findByRole("main")).toHaveClass("max-w-[1120px]");
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });

  it("runs a full page edge to edge, with no column and no footer", async () => {
    renderInRouter(<ProductPage width="full">Panes</ProductPage>);
    const main = await screen.findByRole("main");
    expect(main.className).not.toMatch(/max-w-|px-4/);
    expect(main).toHaveClass("flex-1");
    expect(screen.queryByRole("contentinfo")).toBeNull();
  });
});
