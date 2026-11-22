import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AllocationReport } from "./allocation-report";

vi.mock("@/hooks/use-allocations", () => ({ useAllocationReport: () => ({ isLoading: false, isError: false, data: {
  status: "closed", configuration: { columns: [{ id: "rutin", name: "Rutin", expression: { type: "fixed", value: 150000 } }, { id: "sisa", name: "Tabungan", expression: { type: "fixed", value: -150000 } }], pockets: [{ id: "a", name: "Kantong A", columnIds: ["rutin"] }] },
  result: { totals: { income: 0, jobs: 0, columns: { rutin: 150000, sisa: -150000 }, pockets: { a: 150000 } }, days: [{ date: "2026-11-01", income: 0, jobs: 0, columns: { rutin: 150000, sisa: -150000 }, pockets: { a: 150000 } }] },
} }) }));
afterEach(cleanup);
describe("allocation report", () => {
  it("shows daily sources, monthly totals, negative values and pockets", () => {
    render(<AllocationReport branchId={1} period="2026-11" />);
    expect(screen.getByText("Pemasukan")).toBeTruthy();
    expect(screen.getByText("Pekerjaan selesai")).toBeTruthy();
    expect(screen.getByText(/1 Nov 2026 · 0 pekerjaan/)).toBeTruthy();
    expect(screen.getAllByText("Rp -150.000")).toHaveLength(3);
    expect(screen.getAllByText("Kantong A")).toHaveLength(2);
  });
});
