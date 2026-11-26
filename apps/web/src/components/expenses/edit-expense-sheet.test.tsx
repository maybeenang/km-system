import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExpenseDetail } from "@bengkel/shared";
import { EditExpenseSheet } from "./edit-expense-sheet";

const mocks = vi.hoisted(() => ({
  updateMutateAsync: vi.fn(),
  deleteMutate: vi.fn(),
  uploadReceiptMutateAsync: vi.fn(),
  deleteReceiptMutateAsync: vi.fn(),
  reset: vi.fn(),
  branches: [
    { id: 1, name: "Cabang Pusat", sortOrder: 1, createdAt: "" },
    { id: 2, name: "Cabang Selatan", sortOrder: 2, createdAt: "" },
  ],
  categories: ["BBM & transport", "Operasional"],
}));

vi.mock("@/hooks/use-expenses", () => ({
  useUpdateExpenseMutation: () => ({
    mutateAsync: mocks.updateMutateAsync,
    reset: mocks.reset,
    isPending: false,
    isError: false,
    error: null,
  }),
  useDeleteExpenseMutation: (onSuccess?: () => void) => ({
    mutate: (id: number) => {
      mocks.deleteMutate(id);
      onSuccess?.();
    },
    reset: mocks.reset,
    isPending: false,
    isError: false,
    error: null,
  }),
  useUploadExpenseReceiptMutation: () => ({
    mutateAsync: mocks.uploadReceiptMutateAsync,
    reset: mocks.reset,
    isPending: false,
    isError: false,
    error: null,
  }),
  useDeleteExpenseReceiptMutation: () => ({
    mutateAsync: mocks.deleteReceiptMutateAsync,
    reset: mocks.reset,
    isPending: false,
    isError: false,
    error: null,
  }),
}));

vi.mock("@/hooks/use-branches", () => ({
  useAllBranchesQuery: () => ({ data: mocks.branches }),
}));

vi.mock("@/hooks/use-settings", () => ({
  useSettingByKeyQuery: () => ({ data: { value: mocks.categories } }),
}));

vi.mock("@/components/work-orders/photo-input", () => ({
  PhotoInput: ({ label }: { label: string }) => <div>{label}</div>,
}));

vi.mock("@/components/ui/bottom-sheet", () => ({
  BottomSheet: ({
    open,
    title,
    children,
    footer,
  }: {
    open: boolean;
    title: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
  }) =>
    open ? (
      <div>
        <h2>{title}</h2>
        {children}
        {footer}
      </div>
    ) : null,
  BottomSheetForm: ({ children, ...props }: React.ComponentProps<"form">) => (
    <form {...props}>{children}</form>
  ),
  BottomSheetSubmit: (props: React.ComponentProps<"button">) => (
    <button type="submit" {...props} />
  ),
}));

const sampleExpense: ExpenseDetail = {
  id: 21,
  branchId: 1,
  branchName: "Cabang Pusat",
  createdBy: 1,
  createdByName: "Owner",
  workOrderId: null,
  closingId: null,
  type: "EXPENSE",
  title: "Beli Bensin",
  amount: 50000,
  notes: "Motor operasional",
  category: "Kategori Lama",
  transactionDate: "2026-11-25",
  receiptKey: null,
  clientName: null,
  showroomName: null,
  plateNumber: null,
  vehicleInfo: null,
  createdAt: "2026-11-25T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
  mocks.updateMutateAsync.mockReset();
  mocks.deleteMutate.mockReset();
  mocks.uploadReceiptMutateAsync.mockReset();
  mocks.deleteReceiptMutateAsync.mockReset();
});

describe("EditExpenseSheet", () => {
  it("preserves legacy category option and submits updated manual expense", async () => {
    const onClose = vi.fn();
    mocks.updateMutateAsync.mockResolvedValue({
      ...sampleExpense,
      title: "Beli Bensin Pertamax",
      amount: 75000,
    });

    render(<EditExpenseSheet expense={sampleExpense} onClose={onClose} />);

    const categorySelect = screen.getByLabelText(
      /Kategori/,
    ) as HTMLSelectElement;
    expect(categorySelect.value).toBe("Kategori Lama");

    fireEvent.change(screen.getByRole("textbox", { name: /Judul/ }), {
      target: { value: "Beli Bensin Pertamax" },
    });
    const amountInput = screen.getByRole("textbox", {
      name: /Nominal/,
    }) as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "75000" } });

    fireEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));

    await waitFor(() => expect(mocks.updateMutateAsync).toHaveBeenCalledOnce());
    expect(mocks.updateMutateAsync).toHaveBeenCalledWith({
      id: 21,
      payload: {
        title: "Beli Bensin Pertamax",
        amount: 75000,
      },
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("hides category/receipt for manual income and runs two-step delete confirmation", async () => {
    const onDeleted = vi.fn();
    const manualIncome: ExpenseDetail = {
      ...sampleExpense,
      id: 22,
      type: "INCOME",
      title: "Pemasukan Lain",
      category: null,
    };

    render(
      <EditExpenseSheet
        expense={manualIncome}
        onClose={() => {}}
        onDeleted={onDeleted}
      />,
    );

    expect(screen.queryByLabelText(/Kategori/)).toBeNull();
    expect(screen.queryByText("Foto struk (opsional)")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hapus pemasukan" }));
    expect(mocks.deleteMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ya, hapus" }));
    expect(mocks.deleteMutate).toHaveBeenCalledWith(22);
    expect(onDeleted).toHaveBeenCalledOnce();
  });
});
