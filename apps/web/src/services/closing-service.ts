import type {
  ClosingDetail,
  ClosingTransactionsPage,
  PaginatedResponse,
} from "@bengkel/shared";
import { api } from "@/lib/api";

export type Closing = {
  id: number;
  branchId: number;
  period: string;
  totalJobs: number;
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  closedAt: string;
};
export type ClosingPreview = {
  totalJobs: number;
  missingCompletionDate: number;
  isClosed: number;
  totalIncome: number;
  totalExpense: number;
};
export const closingService = {
  transactions: (id: number, cursor?: string) =>
    api
      .get<ClosingTransactionsPage>(`/api/closings/${id}/transactions`, {
        params: { cursor },
      })
      .then((r) => r.data),
  detail: (id: number) =>
    api
      .get<{ data: ClosingDetail }>(`/api/closings/${id}`)
      .then((r) => r.data.data),
  list: (params: { branchId?: number; cursor?: number }) =>
    api
      .get<PaginatedResponse<Closing>>("/api/closings", { params })
      .then((r) => r.data),
  preview: (branchId: number, period: string) =>
    api
      .get<{ data: ClosingPreview }>("/api/closings/preview", {
        params: { branchId, period },
      })
      .then((r) => r.data.data),
  close: (
    branchId: number,
    period: string,
    expected: Pick<
      ClosingPreview,
      "totalJobs" | "totalIncome" | "totalExpense"
    >,
  ) =>
    api
      .post("/api/closings", { branchId, period, expected })
      .then((r) => r.data),
};
