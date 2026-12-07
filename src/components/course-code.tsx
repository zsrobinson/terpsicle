import { Link, useLocation } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { courseLocation } from "~/core/routing/course-link";
import type { CourseCode as Code, TermId } from "~/core/schema/primitives";

/**
 * A link that opens a course (docs/PRODUCT-MODEL.md §2.6, rule 2): in Plan
 * or Schedule, that product's course drill-in over the view on screen;
 * anywhere else, Schedule's, in `termId` when the page knows the course's
 * term (Chat's room does), since Schedule is the product that can act on
 * it. Takes whatever an anchor takes, so a menu item can render it
 * (`render={<CourseCode …/>}`).
 */
export function CourseCode({
  code,
  termId = null,
  ...props
}: Omit<ComponentProps<"a">, "href"> & {
  code: Code;
  termId?: TermId | null;
}) {
  const pathname = useLocation({ select: (l) => l.pathname });
  return (
    <Link
      {...props}
      // Plan's or Schedule's route, which the page decides: one of two
      // typed locations, which Link's generics can't take as a union.
      {...(courseLocation(code, pathname, termId) as unknown as ComponentProps<
        typeof Link
      >)}
    />
  );
}
