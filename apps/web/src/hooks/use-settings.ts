import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsService } from "@/services/settings-service";

export function useSettingsQuery(branchId?: number) {
  return useQuery({
    queryKey: ["settings", "list", branchId],
    enabled: branchId !== undefined,
    queryFn: () => settingsService.getAll(branchId!),
  });
}

export function useSettingByKeyQuery(
  key: string,
  branchId?: number,
  enabled = true,
) {
  return useQuery({
    queryKey: ["settings", key, branchId],
    queryFn: () => settingsService.getByKey(key, branchId),
    enabled,
  });
}

export function useCreateSettingKeyMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsService.createKey,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}

export function useUpsertSettingValueMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsService.upsertValue,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}

export function useDeleteSettingKeyMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsService.deleteKey,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}

export function useDeleteSettingValueMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { key: string; branchId: number }) =>
      settingsService.deleteValue(params.key, params.branchId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}
