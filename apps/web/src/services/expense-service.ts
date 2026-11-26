import type {
  CurrentCashFlow,
  ExpenseDetail,
  ExpenseUpdateInput,
  FinanceFeedPage,
  PaginatedResponse,
} from "@bengkel/shared";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";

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
    category?: string;
    q?: string;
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
    category?: string;
    q?: string;
    cursor?: number;
    limit?: number;
    startDate?: string;
    endDate?: string;
  }) =>
    api
      .get<PaginatedResponse<ExpenseItem>>("/api/expenses", { params })
      .then((r) => r.data),
  create: async (payload: {
    branchId: number;
    type: "INCOME" | "EXPENSE";
    title: string;
    amount: number;
    notes?: string | null;
    category?: string | null;
    transactionDate?: string | null;
  }) => {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(payload)),
    );
    const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const storageKey = `expense-request:${useAuthStore.getState().user?.id}:${fingerprint}`;
    let key: string = crypto.randomUUID();
    try {
      const previous = JSON.parse(
        localStorage.getItem(storageKey) ?? "null",
      ) as { key: string; createdAt: number } | null;
      if (previous && Date.now() - previous.createdAt < 7 * 86400_000)
        key = previous.key;
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          key,
          createdAt: previous?.key === key ? previous.createdAt : Date.now(),
        }),
      );
    } catch {
      /* Retry remains available during the request. */
    }
    const result = await api
      .post<{ data: { id: number } }>("/api/expenses", payload, {
        headers: { "Idempotency-Key": key },
      })
      .then((r) => r.data.data);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* Storage may be unavailable. */
    }
    return result;
  },
  uploadReceipt: (id: number, photo: File) => {
    const form = new FormData();
    form.append("photo", photo);
    return api
      .post<{ data: { receiptKey: string } }>(`/api/expenses/${id}/receipt`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data.data);
  },
  deleteReceipt: (id: number) =>
    api.delete<{ ok: true }>(`/api/expenses/${id}/receipt`).then((r) => r.data),
  detail: (id: number) =>
    api
      .get<{ data: ExpenseDetail }>(`/api/expenses/${id}`)
      .then((r) => r.data.data),
  update: (id: number, payload: ExpenseUpdateInput) =>
    api
      .patch<{ data: ExpenseDetail }>(`/api/expenses/${id}`, payload)
      .then((r) => r.data.data),
  remove: (id: number) =>
    api.delete<{ ok: true }>(`/api/expenses/${id}`).then((r) => r.data),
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
