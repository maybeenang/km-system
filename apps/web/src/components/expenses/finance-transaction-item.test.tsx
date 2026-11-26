import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinanceFeedItem } from "@bengkel/shared";
import { FinanceTransactionItem } from "./finance-transaction-item";

const baseItem: FinanceFeedItem = {
  id: 10,
  source: "expense",
  branchId: 1,
  workOrderId: null,
  closingId: null,
  type: "EXPENSE",
  paymentStatus: null,
  title: "Beli Oli",
  amount: 50000,
  notes: "Nota bengkel",
  category: "Operasional",
  receiptKey: "expenses/10/r.jpg",
  clientName: null,
  showroomName: null,
  plateNumber: null,
  vehicleInfo: null,
  createdAt: "2026-11-25T10:00:00.000Z",
  transactionDate: "2026-11-25",
};

afterEach(() => {
  cleanup();
});

function renderItem(
  item: FinanceFeedItem,
  onSelect = vi.fn(),
  onReceipt = vi.fn(),
) {
  return {
    onSelect,
    onReceipt,
    ...render(
      <MemoryRouter initialEntries={["/expenses"]}>
        <Routes>
          <Route
            path="/expenses"
            element={
              <FinanceTransactionItem
                item={item}
                selectedBranchId={1}
                branchCount={1}
                branchName="Pusat"
                canEditReceipt
                onSelect={onSelect}
                onReceipt={onReceipt}
              />
            }
          />
          <Route
            path="/work-orders/:id"
            element={<div>Detail WO page</div>}
          />
        </Routes>
      </MemoryRouter>,
    ),
  };
}

describe("FinanceTransactionItem", () => {
  it("calls onSelect when clicking a manual expense and keeps Struk button isolated", () => {
    const { onSelect, onReceipt } = renderItem(baseItem);

    fireEvent.click(screen.getByRole("button", { name: "Struk" }));
    expect(onReceipt).toHaveBeenCalledWith(baseItem);
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Beli Oli"));
    expect(onSelect).toHaveBeenCalledWith(baseItem);
  });

  it("calls onSelect when clicking a manual income", () => {
    const manualIncome: FinanceFeedItem = {
      ...baseItem,
      id: 11,
      type: "INCOME",
      title: "Pemasukan manual",
      category: null,
      receiptKey: null,
    };
    const { onSelect } = renderItem(manualIncome);

    fireEvent.click(screen.getByText("Pemasukan manual"));
    expect(onSelect).toHaveBeenCalledWith(manualIncome);
  });

  it("navigates to work order detail when clicking WO pelunasan", () => {
    const woIncome: FinanceFeedItem = {
      ...baseItem,
      id: 12,
      workOrderId: 99,
      type: "INCOME",
      clientName: "Budi",
      plateNumber: "B 1234 AA",
      receiptKey: null,
    };
    const { onSelect } = renderItem(woIncome);

    fireEvent.click(screen.getByText("Pelunasan Budi"));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("Detail WO page")).toBeTruthy();
  });
});
