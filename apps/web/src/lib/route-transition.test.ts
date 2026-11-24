import { describe, expect, it } from "vitest";
import { getRouteDepth, resolveTransitionDirection } from "./route-transition";

describe("route-transition", () => {
  it("computes route depths accurately for hierarchy levels", () => {
    expect(getRouteDepth("/")).toBe(0);
    expect(getRouteDepth("/work-orders")).toBe(0);
    expect(getRouteDepth("/expenses")).toBe(0);
    expect(getRouteDepth("/settings")).toBe(1);
    expect(getRouteDepth("/work-orders/42")).toBe(1);
    expect(getRouteDepth("/closings")).toBe(1);
    expect(getRouteDepth("/closings/7")).toBe(2);
    expect(getRouteDepth("/clients/10")).toBe(2);
    expect(getRouteDepth("/settings/branches")).toBe(2);
    expect(getRouteDepth("/settings/branches/3")).toBe(3);
  });

  it("resolves tab, push, pop, and fade directions", () => {
    expect(resolveTransitionDirection("/", "/work-orders", "PUSH")).toBe("tab");
    expect(resolveTransitionDirection("/expenses", "/profile", "POP")).toBe("tab");

    expect(resolveTransitionDirection("/work-orders", "/work-orders/5", "PUSH")).toBe("push");
    expect(resolveTransitionDirection("/settings", "/settings/branches", "PUSH")).toBe("push");

    expect(resolveTransitionDirection("/work-orders/5", "/work-orders", "PUSH")).toBe("pop");
    expect(resolveTransitionDirection("/settings/branches/3", "/settings/branches", "POP")).toBe("pop");

    expect(resolveTransitionDirection("/login", "/", "REPLACE")).toBe("fade");
    expect(resolveTransitionDirection("/profile", "/login", "PUSH")).toBe("fade");
  });
});
