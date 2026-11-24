import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS, type AllocationConfiguration } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { AllocationEditor } from "./allocation-editor";

const fixture = vi.hoisted(() => ({ data: null as unknown, save: vi.fn(), simulate: vi.fn(), reset: vi.fn() }));
vi.mock("@/hooks/use-allocations", () => ({
  useAllocationEditor: () => ({ data: fixture.data, isLoading: false, isError: false }),
  useAllocationSave: () => ({ mutate: fixture.save, isPending: false, isError: false, isSuccess: false }),
  useAllocationSimulation: () => ({ mutate: fixture.simulate, reset: fixture.reset, isPending: false, isError: false }),
}));
beforeEach(() => {
  fixture.data = { period: "2026-11", revision: null, configuration: null };
  fixture.save.mockReset(); fixture.simulate.mockReset(); fixture.reset.mockReset();
  useAuthStore.setState({ user: { id: 1, name: "Test", username: "test", phone: null, email: null, roleId: 1, roleName: "owner", permissions: [PERMISSIONS.REPORT_VIEW_PROFIT], branchIds: [1] }, isInitialized: true });
});
afterEach(cleanup);

describe("allocation editor", () => {
  it("offers saved columns directly as references in a new formula", async () => {
    fixture.data = { period: "2026-11", revision: 2, configuration: { columns: [
      { id: "zakat", name: "zakat", expression: { type: "fixed", value: 10 } },
    ], pockets: [] } };
    render(<AllocationEditor branchId={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Tambah kolom" }));
    fireEvent.change(screen.getAllByLabelText("Nama kolom")[1], { target: { value: "Investasi" } });
    const selects = screen.getAllByLabelText("Jenis rumus");
    expect(within(selects[1]).getByRole("option", { name: "zakat" })).toBeTruthy();
    fireEvent.change(selects[1], { target: { value: "column:zakat" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(fixture.save).toHaveBeenCalledOnce());
    expect((fixture.save.mock.calls[0][0].configuration as AllocationConfiguration).columns[1].expression).toEqual({ type: "column", id: "zakat" });
  });
  it("builds, simulates and saves a fixed daily column for one branch", async () => {
    render(<AllocationEditor branchId={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Tambah kolom" }));
    fireEvent.change(screen.getByLabelText("Nama kolom"), { target: { value: "Rutin" } });
    fireEvent.change(screen.getByLabelText("Nominal tetap"), { target: { value: "150000" } });
    fireEvent.click(screen.getByRole("button", { name: "Simulasikan" }));
    expect(fixture.simulate).toHaveBeenCalledOnce();
    const definition = fixture.simulate.mock.calls[0][0] as AllocationConfiguration;
    expect(definition.columns).toHaveLength(1);
    expect(definition.columns[0]).toMatchObject({ name: "Rutin", expression: { type: "fixed", value: 150000 } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(fixture.save).toHaveBeenCalledWith({ configuration: definition, revision: null }));
  });
  it("blocks deleting a column still referenced by another column and pocket", () => {
    fixture.data = { period: "2026-11", revision: 3, configuration: { columns: [
      { id: "zakat", name: "Zakat", expression: { type: "fixed", value: 10 } },
      { id: "sisa", name: "Sisa", expression: { type: "column", id: "zakat" } },
    ], pockets: [{ id: "a", name: "Kantong A", columnIds: ["zakat"] }] } };
    render(<AllocationEditor branchId={1} />);
    const name = screen.getAllByLabelText("Nama kolom")[0];
    const card = name.closest("[data-slot='card']") ?? name.closest(".space-y-3");
    expect(card).not.toBeNull();
    fireEvent.click(within(card as HTMLElement).getByRole("button", { name: "Hapus" }));
    expect(screen.getByText(/masih digunakan oleh: Sisa, Kantong A/)).toBeTruthy();
    expect((screen.getAllByLabelText("Nama kolom")[0] as HTMLInputElement).value).toBe("Zakat");
  });
  it("builds a percentage of income and includes the result in a pocket", () => {
    render(<AllocationEditor branchId={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Tambah kolom" }));
    fireEvent.change(screen.getByLabelText("Nama kolom"), { target: { value: "Zakat" } });
    fireEvent.change(screen.getByLabelText("Jenis rumus"), { target: { value: "multiply" } });
    fireEvent.change(screen.getByLabelText("Pembilang"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Penyebut"), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: "Tambah kantong" }));
    fireEvent.change(screen.getByLabelText("Nama kantong"), { target: { value: "Kantong A" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Zakat" }));
    fireEvent.click(screen.getByRole("button", { name: "Simulasikan" }));
    const definition = fixture.simulate.mock.calls[0][0] as AllocationConfiguration;
    expect(definition.columns[0].expression).toEqual({ type: "multiply", expression: { type: "income" }, numerator: 25, denominator: 1000 });
    expect(definition.pockets[0]).toMatchObject({ name: "Kantong A", columnIds: [definition.columns[0].id] });
  });
});
