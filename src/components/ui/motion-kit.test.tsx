import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Collapse } from "./collapse";
import { Digits } from "./digits";
import { CopiedIcon, SwapIcon, SwapText } from "./swap";

describe("Collapse", () => {
  it("opens by its rows and is inert while shut", () => {
    const { rerender, container } = render(
      <Collapse open={false}>
        <button type="button">Inside</button>
      </Collapse>,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer).toHaveClass("grid-rows-[0fr]", "duration-(--dur-base)");
    expect(outer).toHaveAttribute("inert");
    rerender(
      <Collapse open speed="slow">
        <button type="button">Inside</button>
      </Collapse>,
    );
    expect(outer).toHaveClass("grid-rows-[1fr]", "duration-(--dur-slow)");
    expect(outer).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Inside" })).toBeVisible();
  });

  it("keeps its content while it shuts, then lets it go", async () => {
    const { rerender } = render(
      <Collapse open>
        <p>Body</p>
      </Collapse>,
    );
    rerender(
      <Collapse open={false}>
        <p>Body</p>
      </Collapse>,
    );
    expect(screen.getByText("Body")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Body")).toBeNull());
  });

  it("holds nothing while it starts shut", () => {
    render(
      <Collapse open={false}>
        <p>Body</p>
      </Collapse>,
    );
    expect(screen.queryByText("Body")).toBeNull();
  });

  it("opens from shut on arrival only when asked", () => {
    const { container } = render(
      <Collapse open appear>
        <p>New row</p>
      </Collapse>,
    );
    expect(container.firstElementChild).toHaveClass("starting:grid-rows-[0fr]");
  });
});

describe("SwapText and SwapIcon", () => {
  it("draw the first state still and play each change, back again too", () => {
    const { rerender, container } = render(<SwapText>Watch</SwapText>);
    const swap = () => container.querySelector("[data-swap], span") as Element;
    expect(container.querySelector("[data-swap]")).toBeNull();
    rerender(<SwapText>Watching</SwapText>);
    expect(swap()).toHaveTextContent("Watching");
    expect(swap()).toHaveClass("animate-swap-in");
    rerender(<SwapText>Watch</SwapText>);
    expect(swap()).toHaveTextContent("Watch");
    expect(swap()).toHaveClass("animate-swap-in");
  });

  it("swap an icon by the state it names", () => {
    const { rerender, container } = render(
      <SwapIcon state="copy">
        <svg />
      </SwapIcon>,
    );
    expect(container.querySelector("[data-swap]")).toBeNull();
    rerender(
      <SwapIcon state="copied">
        <svg />
      </SwapIcon>,
    );
    expect(container.querySelector("[data-swap]")).toHaveClass(
      "animate-swap-in",
    );
  });
});

describe("CopiedIcon", () => {
  it("draws a check once something's copied, then its own icon again", () => {
    const icon = (copied: boolean) => (
      <CopiedIcon copied={copied}>
        <svg data-testid="own" />
      </CopiedIcon>
    );
    const { container, rerender } = render(icon(false));
    expect(container.querySelector(".animate-draw-in")).toBeNull();
    rerender(icon(true));
    expect(container.querySelector(".animate-draw-in")).not.toBeNull();
    rerender(icon(false));
    expect(container.querySelector(".animate-draw-in")).toBeNull();
    expect(container.querySelector("[data-testid=own]")).not.toBeNull();
  });
});

describe("Digits", () => {
  it("is plain text, and rolls only the digits that changed", () => {
    const { rerender, container } = render(<Digits value={12} />);
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(container.querySelectorAll("[data-rolled]")).toHaveLength(0);
    rerender(<Digits value={15} />);
    const rolled = container.querySelectorAll("[data-rolled]");
    expect([...rolled].map((d) => d.textContent)).toEqual(["5"]);
    expect(rolled[0]).toHaveAttribute("data-rolled", "up");
    expect(rolled[0]).toHaveClass("animate-digit-up");
    rerender(<Digits value={9} />);
    expect(
      [...container.querySelectorAll("[data-rolled]")].map((d) => [
        d.textContent,
        d.getAttribute("data-rolled"),
      ]),
    ).toEqual([["9", "down"]]);
  });

  it("is plain text again once the roll is over", async () => {
    const { rerender, container } = render(<Digits value={3} />);
    rerender(<Digits value={4} />);
    expect(container.querySelectorAll("[data-rolled]")).toHaveLength(1);
    await waitFor(() =>
      expect(container.querySelectorAll("[data-rolled]")).toHaveLength(0),
    );
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("rolls the digits inside words, by the way the last number went", () => {
    const { rerender, container } = render(<Digits text="13 credits" />);
    rerender(<Digits text="13–16 credits" />);
    const rolled = [...container.querySelectorAll("[data-rolled]")];
    expect(rolled.length).toBeGreaterThan(0);
    expect(rolled.every((d) => /\d/.test(d.textContent ?? ""))).toBe(true);
    expect(rolled[0]).toHaveAttribute("data-rolled", "up");
    expect(container).toHaveTextContent("13–16 credits");
  });

  it("formats with the caller's format", () => {
    render(<Digits value={3.5} format={(n) => n.toFixed(2)} />);
    expect(screen.getByText("3.50")).toBeInTheDocument();
  });
});
