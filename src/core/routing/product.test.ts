import { describe, expect, it } from "vitest";
import { productAt } from "./product";

describe("productAt", () => {
  it("names the product a page belongs to, drill-ins and tools included", () => {
    expect(productAt("/schedule")).toBe("schedule");
    expect(productAt("/schedule/course/CMSC351")).toBe("schedule");
    expect(productAt("/reviews/cmsc351")).toBe("reviews");
    expect(productAt("/chat/CMSC216/everyone")).toBe("chat");
    expect(productAt("/plan/search")).toBe("plan");
    expect(productAt("/plan/shared")).toBe("plan");
    expect(productAt("/todo/connect")).toBe("todo");
  });

  it("leaves Home, Settings and the site's own pages ink", () => {
    for (const path of ["/", "/home", "/settings", "/signin", "/privacy"])
      expect(productAt(path)).toBeNull();
  });

  it("matches whole path segments only", () => {
    expect(productAt("/planner")).toBeNull();
    expect(productAt("/todos")).toBeNull();
  });
});
