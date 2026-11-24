import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateIncomeSheet } from "./create-income-sheet";

const fixture = vi.hoisted(() => ({
  mutate: vi.fn(),
  reset: vi.fn(),
  branches: [{ id: 7, name: "Pusat" }],
}));
vi.mock("@/hooks/use-expenses", () => ({
  useCreateExpenseMutation: () => ({ mutate: fixture.mutate, reset: fixture.reset, isPending: false, isError: false }),
}));
vi.mock("@/hooks/use-branches", () => ({
  useAllBranchesQuery: () => ({ data: fixture.branches }),
}));
vi.mock("@/components/ui/bottom-sheet", () => ({
  BottomSheet: ({ open, children, footer }: { open: boolean; children: React.ReactNode; footer: React.ReactNode }) => open ? <div>{children}{footer}</div> : null,
  BottomSheetForm: ({ children, ...props }: React.ComponentProps<"form">) => <form {...props}>{children}</form>,
  BottomSheetSubmit: (props: React.ComponentProps<"button">) => <button type="submit" {...props} />,
}));
afterEach(() => { cleanup(); fixture.mutate.mockReset(); });

describe("create income sheet", () => {
  it("submits a manual income against the active branch", async () => {
    render(<CreateIncomeSheet open onOpenChange={() => {}} defaultBranchId={7} />);
    fireEvent.change(screen.getByRole("textbox", { name: /Judul/ }), { target: { value: "Penjualan" } });
    const amountInput = screen.getByRole("textbox", {
      name: /Nominal/,
    }) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "50000" } });
    expect(amountInput.value).toBe("Rp 50.000");
    fireEvent.click(screen.getByRole("button", { name: "Simpan pemasukan" }));
    await waitFor(() => expect(fixture.mutate).toHaveBeenCalledOnce());
    expect(fixture.mutate.mock.calls[0][0]).toMatchObject({ branchId: 7, type: "INCOME", amount: 50000, title: "Penjualan" });
  });
});
