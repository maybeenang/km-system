import type {
  CurrentCashFlow,
  FinanceFeedPage,
  PaginatedResponse,
} from "@bengkel/shared";
import { api } from "@/lib/api";

export type ExpenseItem = {
  id: number;
  branchId: number;
  createdBy: number;
  workOrderId: number | null;
  clientName: string | null;
  showroomName: string | null;
  plateNumber: string | null;
  vehicleInfo: string | null;
  closingId: number | null;
  type: "INCOME" | "EXPENSE";
  title: string;
  amount: number;
  notes: string | null;
  category: string | null;
  transactionDate: string | null;
  receiptKey: string | null;
  createdAt: string;
};

export type ProfitSummary = {
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
};

export const expenseService = {
  currentCashFlow: (branchId?: number) =>
    api
      .get<{ data: CurrentCashFlow }>("/api/expenses/cash-flow/current", {
        params: { branchId },
      })
      .then((r) => r.data.data),
  feed: (params: {
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    cursor?: string;
    limit?: number;
    startDate?: string;
    endDate?: string;
  }) =>
    api
      .get<FinanceFeedPage>("/api/expenses/feed", { params })
      .then((r) => r.data),
  list: (params: {
    branchId?: number;
    type?: "INCOME" | "EXPENSE";
    cursor?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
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
    category?: string | null;
    transactionDate?: string | null;
  }) =>
    api
      .post<{ data: { id: number } }>("/api/expenses", payload)
      .then((r) => r.data.data),
  uploadReceipt: (id: number, photo: File) => {
    const form = new FormData();
    form.append("photo", photo);
    return api.post(`/api/expenses/${id}/receipt`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  getProfit: (
    branchId?: number,
    range: { startDate?: string; endDate?: string } = {},
  ) =>
    api
      .get<{ data: ProfitSummary }>("/api/expenses/profit", {
        params: { branchId, ...range },
      })
      .then((r) => r.data.data),
};
