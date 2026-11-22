import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AllocationConfiguration } from "@bengkel/shared";
import { allocationService } from "@/services/allocation-service";

export function useAllocationReport(
  branchId: number | undefined,
  period: string,
) {
  return useQuery({
    queryKey: ["allocation", "report", branchId, period],
    enabled: !!branchId && !!period,
    queryFn: () => allocationService.report(branchId!, period),
  });
}
export function useAllocationEditor(branchId: number) {
  return useQuery({
    queryKey: ["allocation", "editor", branchId],
    enabled: branchId > 0,
    queryFn: () => allocationService.editor(branchId),
  });
}
export function useAllocationSave(branchId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      configuration,
      revision,
    }: {
      configuration: AllocationConfiguration;
      revision: number | null;
    }) => allocationService.save(branchId, configuration, revision),
    onSuccess: () => client.invalidateQueries({ queryKey: ["allocation"] }),
  });
}
export function useAllocationSimulation(branchId: number) {
  return useMutation({
    mutationFn: (configuration: AllocationConfiguration) =>
      allocationService.simulate(branchId, configuration),
  });
}
