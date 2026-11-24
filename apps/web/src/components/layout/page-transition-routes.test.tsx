import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageTransitionRoutes } from "./page-transition-routes";
import { clearScrollPositions } from "@/lib/scroll-restoration";

function NavHarness() {
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => navigate("/work-orders")}>
        To Tab
      </button>
      <button type="button" onClick={() => navigate("/work-orders/9")}>
        Push Detail
      </button>
      <button type="button" onClick={() => navigate("/work-orders?q=abc")}>
        Filter Query
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <PageTransitionRoutes>
        <Route path="/" element={<div>Home View</div>} />
        <Route path="/work-orders" element={<div>Orders View</div>} />
        <Route path="/work-orders/:id" element={<div>Detail View</div>} />
      </PageTransitionRoutes>
    </div>
  );
}

beforeEach(() => {
  clearScrollPositions();
  vi.stubGlobal("scrollTo", vi.fn());
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    writable: true,
    value: 0,
  });
  delete document.documentElement.dataset.navTransition;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
  delete document.documentElement.dataset.navTransition;
});

describe("PageTransitionRoutes", () => {
  it("runs document.startViewTransition with directional attributes and skips query changes", async () => {
    const capturedDirections: Array<string | undefined> = [];
    const startViewTransition = vi.fn((cb: () => void | Promise<void>) => {
      capturedDirections.push(document.documentElement.dataset.navTransition);
      const finished = Promise.resolve(cb());
      return {
        ready: Promise.resolve(),
        finished,
        skipTransition: vi.fn(),
      };
    });
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: startViewTransition,
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <NavHarness />
      </MemoryRouter>,
    );

    expect(screen.getByText("Home View")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "To Tab" }));
    await waitFor(() => expect(screen.getByText("Orders View")).toBeTruthy());
    expect(capturedDirections.at(-1)).toBe("tab");

    fireEvent.click(screen.getByRole("button", { name: "Filter Query" }));
    expect(startViewTransition).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Push Detail" }));
    await waitFor(() => expect(screen.getByText("Detail View")).toBeTruthy());
    expect(capturedDirections.at(-1)).toBe("push");

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByText("Orders View")).toBeTruthy());
    expect(capturedDirections.at(-1)).toBe("pop");
  });

  it("applies fallback CSS animation classes when View Transitions API is unavailable", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/work-orders"]}>
        <NavHarness />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Push Detail" }));
    const wrapper = container.querySelector(".page-enter-push");
    expect(wrapper).toBeTruthy();
    expect(screen.getByText("Detail View")).toBeTruthy();
  });

  it("skips view transition when prefers-reduced-motion matches", () => {
    const startViewTransition = vi.fn();
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: startViewTransition,
    });
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({ matches: true }),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <NavHarness />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Push Detail" }));
    expect(screen.getByText("Detail View")).toBeTruthy();
    expect(startViewTransition).not.toHaveBeenCalled();
  });

  it("saves and restores scroll position when navigating to detail and back", () => {
    render(
      <MemoryRouter initialEntries={["/work-orders"]}>
        <NavHarness />
      </MemoryRouter>,
    );

    window.scrollY = 420;
    fireEvent.click(screen.getByRole("button", { name: "Push Detail" }));
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);

    window.scrollY = 0;
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(window.scrollTo).toHaveBeenCalledWith(0, 420);
  });
});
