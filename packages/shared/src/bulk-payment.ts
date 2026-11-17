import { z } from "zod";

export const bulkPaymentSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1).max(500)
    .refine((ids) => new Set(ids).size === ids.length, "ID harus unik"),
  paymentStatus: z.enum(["HUTANG", "LUNAS"]),
});
export type BulkPaymentInput = z.infer<typeof bulkPaymentSchema>;

export const bulkSettleSchema = z.object({ ids: bulkPaymentSchema.shape.ids }).strict();
export type BulkSettleInput = z.infer<typeof bulkSettleSchema>;
