import { z } from "zod";

export const reassignWorkOrderSchema = z.object({
  assignedTo: z.number().int().positive("Pilih karyawan"),
}).strict();

export type ReassignWorkOrderInput = z.infer<typeof reassignWorkOrderSchema>;
