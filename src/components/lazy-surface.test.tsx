import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Toaster } from "~/ui/sonner";
import { lazySurface } from "./lazy-surface";

// A press's surface, its note and its next press: ~/features/share/share-missing.test.tsx.

it("closes without a note when it opened by itself", async () => {
  const load = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  });
  const Ask = lazySurface(load, "This");
  const onOpenChange = vi.fn();
  render(
    <>
      <Ask open onOpenChange={onOpenChange} quiet />
      <Toaster />
    </>,
  );
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  // It asked once more before giving up.
  expect(load).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/didn't load/)).toBeNull();
});
