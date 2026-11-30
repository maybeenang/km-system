import { z } from "zod";

export const bulkPaymentSchema = z.object({
  branchId: z.number().int().positive().optional(),
  ids: z.array(z.number().int().positive()).min(1).max(500)
    .refine((ids) => new Set(ids).size === ids.length, "ID harus unik"),
  paymentStatus: z.enum(["HUTANG", "LUNAS"]),
});
export type BulkPaymentInput = z.infer<typeof bulkPaymentSchema>;

export const bulkSettleSchema = z.object({ ids: bulkPaymentSchema.shape.ids, branchId: bulkPaymentSchema.shape.branchId }).strict();
export type BulkSettleInput = z.infer<typeof bulkSettleSchema>;

export const bulkMarkHutangSchema = z.object({ ids: bulkPaymentSchema.shape.ids, branchId: bulkPaymentSchema.shape.branchId }).strict();
export type BulkMarkHutangInput = z.infer<typeof bulkMarkHutangSchema>;

export const bulkDeleteReceivablesSchema = z.object({ ids: bulkPaymentSchema.shape.ids, branchId: bulkPaymentSchema.shape.branchId }).strict();
export type BulkDeleteReceivablesInput = z.infer<typeof bulkDeleteReceivablesSchema>;
