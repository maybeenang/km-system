export type BranchMember = {
  id: number;
  name: string;
  username: string;
  isCheckedIn: boolean;
};
import { z } from "zod";

export const branchUpdateSchema = z.object({
  name: z.string().trim().min(1),
  sortOrder: z.number().int().min(0).max(1000000).optional(),
});
