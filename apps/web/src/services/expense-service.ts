import type { PaginatedResponse } from "@bengkel/shared";
import { api } from "@/lib/api";

export type ExpenseItem = {
  id: number;
  branchId: number;
  createdBy: number;
  workOrderId: number | null;
  closingId: number | null;
  type: "INCOME" | "EXPENSE";
  title: string;
  amount: number;
  notes: string | null;
  createdAt: string;
};

export type ProfitSummary = {
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
};

export const expenseService = {
  list: (params: {
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    cursor?: number;
    limit?: number;
  }) =>
    api
      .get<PaginatedResponse<ExpenseItem>>("/api/expenses", { params })
      .then((r) => r.data),
  create: (payload: {
    branchId: number;
    type: "INCOME" | "EXPENSE";
    title: string;
    amount: number;
    notes?: string | null;
  }) =>
    api
      .post<{ data: ExpenseItem }>("/api/expenses", payload)
      .then((r) => r.data.data),
  getProfit: (branchId?: number) =>
    api
      .get<{ data: ProfitSummary }>("/api/expenses/profit", {
        params: branchId ? { branchId } : undefined,
      })
      .then((r) => r.data.data),
};
