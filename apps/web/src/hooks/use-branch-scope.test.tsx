import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchStore } from "@/stores/branch-store";
import { useBranchScope } from "@/hooks/use-branch-scope";

const fixtures = vi.hoisted(() => ({ branches: [{ id: 1, name: "Pusat" }, { id: 2, name: "Selatan" }] }));
vi.mock("@/hooks/use-branches", () => ({ useAllBranchesQuery: () => ({ data: fixtures.branches, isLoading: false, isError: false }) }));

function ScopeView() {
  const scope = useBranchScope();
  const location = useLocation();
  return (
    <div>
      <span data-testid="active">{scope.branchId ?? (scope.isAllSelected ? "all" : "none")}</span>
      <span data-testid="url">{location.search}</span>
      {scope.showAllOption && (
        <button onClick={() => scope.setBranchId(undefined)}>Semua cabang</button>
      )}
      {scope.branches.map((branch) => (
        <button key={branch.id} onClick={() => scope.setBranchId(branch.id)}>
          {branch.name}
        </button>
      ))}
    </div>
  );
}

beforeEach(() => {
  fixtures.branches = [{ id: 1, name: "Pusat" }, { id: 2, name: "Selatan" }];
  useAuthStore.setState({ user: { id: 1, name: "Tester", username: "test", phone: null, email: null, roleId: 1, roleName: "owner", permissions: [], branchIds: [1, 2] }, isInitialized: true });
  useBranchStore.setState({ selections: {} });
});
afterEach(cleanup);

describe("active branch selection", () => {
  it("defaults to all branches when multi-branch and restores/preserves filters across switches", async () => {
    render(<MemoryRouter initialEntries={["/work-orders?branchId=2&q=oli&pages=4&assignedTo=9"]}><ScopeView /></MemoryRouter>);
    expect(screen.getByTestId("active").textContent).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Semua cabang" }));
    await waitFor(() => expect(screen.getByTestId("active").textContent).toBe("all"));
    expect(screen.getByTestId("url").textContent).toBe("?branchId=all&q=oli");
    expect(useBranchStore.getState().selections[1]).toBe("all");
    fireEvent.click(screen.getByRole("button", { name: "Pusat" }));
    await waitFor(() => expect(screen.getByTestId("active").textContent).toBe("1"));
    expect(screen.getByTestId("url").textContent).toBe("?branchId=1&q=oli");
  });

  it("ignores revoked selections, defaults new multi-branch sessions to all, and handles empty branches", async () => {
    useBranchStore.setState({ selections: {} });
    const multi = render(<MemoryRouter initialEntries={["/"]}><ScopeView /></MemoryRouter>);
    expect(screen.getByTestId("active").textContent).toBe("all");
    await waitFor(() => expect(useBranchStore.getState().selections[1]).toBe("all"));
    multi.unmount();

    useBranchStore.setState({ selections: { 1: 2 } });
    fixtures.branches = [{ id: 1, name: "Pusat" }];
    const single = render(<MemoryRouter initialEntries={["/?branchId=99"]}><ScopeView /></MemoryRouter>);
    expect(screen.getByTestId("active").textContent).toBe("1");
    expect(screen.queryByRole("button", { name: "Semua cabang" })).toBeNull();
    await waitFor(() => expect(useBranchStore.getState().selections[1]).toBe(1));
    single.unmount();

    fixtures.branches = [];
    render(<MemoryRouter><ScopeView /></MemoryRouter>);
    expect(screen.getByTestId("active").textContent).toBe("none");
  });
});
