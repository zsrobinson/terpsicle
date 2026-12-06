import { useEffect, useState } from "react";

/**
 * Whether the viewport is at least `min` rem wide: how much fits at the
 * person's text size, where a media query's rem stays the browser's
 * default (at 200% text a 390px phone is 12rem wide, not 24). True until
 * it's measured, as on a server.
 */
export function useViewportFitsRem(min: number): boolean {
  const [fits, setFits] = useState(true);
  useEffect(() => {
    const measure = () => {
      const rem =
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ) || 16;
      setFits(window.innerWidth / rem >= min);
    };
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, [min]);
  return fits;
}
