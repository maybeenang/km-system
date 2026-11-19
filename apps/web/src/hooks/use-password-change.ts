import { useMutation } from "@tanstack/react-query";
import { authService } from "@/services/auth-service";

export function useRequestPasswordChange() {
  return useMutation({ mutationFn: authService.requestPasswordChange });
}

export function useRequestPasswordRecovery() {
  return useMutation({ mutationFn: authService.requestPasswordRecovery });
}

export function useConfirmPasswordRecovery(onSuccess: () => void) {
  return useMutation({
    mutationFn: authService.confirmPasswordRecovery,
    onSuccess,
  });
}

export function useConfirmPasswordChange(onSuccess: () => void) {
  return useMutation({
    mutationFn: authService.confirmPasswordChange,
    onSuccess,
  });
}
