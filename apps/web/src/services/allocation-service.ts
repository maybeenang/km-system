import type {
  AllocationConfiguration,
  AllocationResult,
} from "@bengkel/shared";
import { api } from "@/lib/api";

export type AllocationEditor = {
  period: string;
  revision: number | null;
  configuration: AllocationConfiguration | null;
};
export type AllocationReport = {
  status: "open" | "closed" | "unavailable" | "unconfigured";
  configuration: AllocationConfiguration | null;
  result: AllocationResult | null;
};
export const allocationService = {
  editor: (branchId: number) =>
    api
      .get<{ data: AllocationEditor }>("/api/allocations/editor", {
        params: { branchId },
      })
      .then((r) => r.data.data),
  report: (branchId: number, period: string) =>
    api
      .get<{ data: AllocationReport }>("/api/allocations", {
        params: { branchId, period },
      })
      .then((r) => r.data.data),
  simulate: (branchId: number, configuration: AllocationConfiguration) =>
    api
      .post<{ data: AllocationResult }>("/api/allocations/simulate", {
        branchId,
        configuration,
      })
      .then((r) => r.data.data),
  save: (
    branchId: number,
    configuration: AllocationConfiguration,
    expectedRevision: number | null,
  ) =>
    api
      .put<{ data: AllocationEditor }>("/api/allocations", {
        branchId,
        configuration,
        expectedRevision,
      })
      .then((r) => r.data.data),
};
