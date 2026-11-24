import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateProfile } from "@bengkel/shared";
import { authService } from "@/services/auth-service";
import { useAuthStore } from "@/stores/auth-store";

export function useUpdateProfile(onSuccess: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfile) => authService.updateProfile(input),
    onSuccess: (user) => {
      const current = useAuthStore.getState();
      if (current.accessToken && current.user?.id === user.id) {
        current.setSession(current.accessToken, user);
        void queryClient.invalidateQueries();
        onSuccess();
      }
    },
  });
}
