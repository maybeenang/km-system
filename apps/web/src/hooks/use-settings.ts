import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsService } from "@/services/settings-service";

export function useSettingsQuery() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: settingsService.getAll,
  });
}

export function useSettingOverridesQuery() {
  return useQuery({
    queryKey: ["settings", "overrides"],
    queryFn: settingsService.getOverrides,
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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}

export function useUpsertSettingValueMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsService.upsertValue,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}

export function useDeleteSettingKeyMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: settingsService.deleteKey,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}

export function useDeleteSettingValueMutation(onSuccess?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: { key: string; branchId: number }) =>
      settingsService.deleteValue(params.key, params.branchId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      onSuccess?.();
    },
  });
}
