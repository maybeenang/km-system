import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const financeDateSchema = z.string().date("Tanggal tidak valid");
export const financeRangeSchema = z
  .object({
    startDate: financeDateSchema.optional(),
    endDate: financeDateSchema.optional(),
  })
  .refine(
    (value) =>
      !value.startDate || !value.endDate || value.startDate <= value.endDate,
    {
      message: "Tanggal awal harus sebelum atau sama dengan tanggal akhir",
      path: ["endDate"],
    },
  );

export const receivablesQuerySchema = financeRangeSchema.and(
  paginationQuerySchema.extend({
    cursor: z
      .string()
      .regex(/^(?:0|[1-9]\d*):[1-9]\d*$/)
      .refine(
        (value) =>
          value.split(":").every((part) => Number.isSafeInteger(Number(part))),
        "Cursor tidak valid",
      )
      .optional(),
    branchId: z.coerce.number().int().positive().optional(),
    paymentStatus: z.enum(["NA", "HUTANG"]).optional(),
    clientId: z.coerce.number().int().positive().optional(),
    q: z.string().trim().max(100).optional(),
  }),
);

export type ReceivableItem = {
  id: number;
  clientId: number | null;
  clientName: string | null;
  showroomName: string | null;
  plateNumber: string | null;
  vehicleInfo: string | null;
  paymentStatus: "NA" | "HUTANG";
  closingId: number | null;
  completedAt: string | null;
  totalAmount: number | null;
};

export type ReceivableGroup = {
  clientId: number | null;
  clientName: string | null;
  showroomName: string | null;
  count: number;
  total: number | null;
  workOrders: ReceivableItem[];
};

export type ReceivablesPage = {
  data: ReceivableGroup[];
  nextCursor: string | null;
  hasMore: boolean;
};

export type FinanceFeedItem = {
  id: number;
  source: "expense" | "receivable";
  branchId: number;
  workOrderId: number | null;
  closingId: number | null;
  type: "INCOME" | "EXPENSE" | "RECEIVABLE";
  paymentStatus: "HUTANG" | "NA" | null;
  title: string;
  amount: number | null;
  notes: string | null;
  category: string | null;
  receiptKey: string | null;
  clientName: string | null;
  showroomName: string | null;
  plateNumber: string | null;
  vehicleInfo: string | null;
  createdAt: string;
  transactionDate: string;
};

export type FinanceFeedPage = {
  data: FinanceFeedItem[];
  nextCursor: string | null;
  hasMore: boolean;
};

export const financeFeedQuerySchema = financeRangeSchema.and(
  z.object({
    branchId: z.coerce.number().int().positive().optional(),
    type: z.enum(["INCOME", "EXPENSE"]).optional(),
    category: z.string().trim().max(100).optional(),
    q: z.string().trim().max(100).optional(),
    limit: paginationQuerySchema.shape.limit,
    cursor: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}~(?:expense|receivable)~[1-9]\d*$/,
      )
      .optional(),
  }),
);

export const expenseInputSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  type: z.enum(["INCOME", "EXPENSE"]).default("EXPENSE"),
  title: z.string().trim().min(1),
  amount: z.coerce.number().int().positive(),
  notes: z.string().optional().nullable(),
  category: z.string().trim().min(1).max(100).optional().nullable(),
  transactionDate: financeDateSchema.optional().nullable(),
});
export type ExpenseInput = z.infer<typeof expenseInputSchema>;

export const expenseUpdateSchema = z
  .object({
    branchId: z.coerce.number().int().positive().optional(),
    title: z.string().trim().min(1, "Judul wajib diisi").optional(),
    amount: z.coerce
      .number()
      .int("Nominal harus bilangan bulat")
      .positive("Nominal harus lebih dari 0")
      .optional(),
    notes: z.string().optional().nullable(),
    category: z.string().trim().min(1).max(100).optional().nullable(),
    transactionDate: financeDateSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Minimal satu kolom harus diubah",
  });
export type ExpenseUpdateInput = z.infer<typeof expenseUpdateSchema>;

export type ExpenseDetail = {
  id: number;
  branchId: number;
  branchName: string | null;
  createdBy: number;
  createdByName: string | null;
  workOrderId: number | null;
  closingId: number | null;
  type: "INCOME" | "EXPENSE";
  title: string;
  amount: number;
  notes: string | null;
  category: string | null;
  transactionDate: string;
  receiptKey: string | null;
  clientName: string | null;
  showroomName: string | null;
  plateNumber: string | null;
  vehicleInfo: string | null;
  createdAt: string;
};

export type ClosingIssue = {
  id: number;
  branchId: number;
  period: string;
  lastError: string | null;
  lastAttemptAt: string | null;
};

export type CurrentCashFlow = {
  startDate: string;
  endDate: string;
  days: { date: string; totalIncome: number; totalExpense: number }[];
};

export type DashboardWorkSummary = {
  startDate: string;
  endDate: string;
  days: { date: string; completed: number }[];
  employees: {
    userId: number | null;
    name: string | null;
    completed: number;
  }[];
  canViewTeam: boolean;
};

export type ClosingDetail = {
  id: number;
  branchId: number;
  branchName: string | null;
  detailSnapshotVersion: number;
  paymentSummary:
    | {
        paymentStatus: "NA" | "HUTANG" | "LUNAS";
        count: number;
        total: number;
      }[]
    | null;
  closingDebts:
    | {
        clientId: number | null;
        clientName: string | null;
        showroomName: string | null;
        count: number;
        total: number;
        settledCount: number;
      }[]
    | null;
  period: string;
  totalJobs: number;
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  closedAt: string;
  expenseCategories: {
    category: string | null;
    count: number;
    total: number;
  }[];
};

export type ClosingTransaction = {
  id: number;
  type: "INCOME" | "EXPENSE";
  title: string;
  amount: number;
  category: string | null;
  notes: string | null;
  transactionDate: string;
  createdAt: string;
  clientName: string | null;
  showroomName: string | null;
  plateNumber: string | null;
  vehicleInfo: string | null;
};

export const closingTransactionsQuerySchema = paginationQuerySchema.extend({
  cursor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}~[1-9]\d*$/)
    .refine(
      (value) => Number.isSafeInteger(Number(value.split("~")[2])),
      "Cursor tidak valid",
    )
    .optional(),
});

export type ClosingTransactionsPage = {
  data: ClosingTransaction[];
  nextCursor: string | null;
  hasMore: boolean;
};

export type CompletedWorkOrdersSummary = { count: number };
