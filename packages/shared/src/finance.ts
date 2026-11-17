import { z } from "zod";

export const financeDateSchema = z.string().date("Tanggal tidak valid");
export const financeRangeSchema = z.object({
  startDate: financeDateSchema.optional(),
  endDate: financeDateSchema.optional(),
}).refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
  message: "Tanggal awal harus sebelum atau sama dengan tanggal akhir",
  path: ["endDate"],
});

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
