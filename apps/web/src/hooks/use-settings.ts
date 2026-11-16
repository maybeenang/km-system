import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsService } from "@/services/settings-service";

export function useSettingsQuery() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: settingsService.getAll,
  });
}

export function useSettingByKeyQuery(key: string) {
  return useQuery({
    queryKey: ["settings", key],
    queryFn: () => settingsService.getByKey(key),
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
