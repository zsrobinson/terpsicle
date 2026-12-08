import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Collapse } from "./collapse";
import { Digits } from "./digits";
import { DrawnCheck } from "./drawn-check";
import { SwapIcon, SwapText } from "./swap";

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

describe("Digits", () => {
  it("reads as the whole number and rolls only the digits that changed", () => {
    const { rerender, container } = render(<Digits value={12} />);
    expect(
      screen.getByText("12", { selector: ".sr-only" }),
    ).toBeInTheDocument();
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

  it("formats with the caller's format", () => {
    render(<Digits value={3.5} format={(n) => n.toFixed(2)} />);
    expect(
      screen.getByText("3.50", { selector: ".sr-only" }),
    ).toBeInTheDocument();
  });
});

describe("DrawnCheck", () => {
  it("draws on the spring when on and is gone at once when off", () => {
    const { rerender, container } = render(<DrawnCheck checked={false} />);
    const path = () => container.querySelector("path") as SVGPathElement;
    expect(path()).toHaveClass("[stroke-dashoffset:1]");
    expect(path().getAttribute("class")).not.toContain("transition");
    rerender(<DrawnCheck checked />);
    expect(path()).toHaveClass("ease-spring", "[stroke-dashoffset:0]");
  });
});
