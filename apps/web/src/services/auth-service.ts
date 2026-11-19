import { api } from "@/lib/api";
import type { AuthUser } from "@/stores/auth-store";
import type {
  PasswordChangeConfirm,
  PasswordRecoveryRequest,
  PasswordRecoveryConfirm,
} from "@bengkel/shared";

export type LoginPayload = {
  username: string;
  password: string;
  rememberMe?: boolean;
};

export type LoginResponse = {
  accessToken: string;
  user: AuthUser;
};

export const authService = {
  requestPasswordRecovery: (payload: PasswordRecoveryRequest) =>
    api
      .post("/api/auth/password-recovery/request", payload)
      .then((r) => r.data),
  confirmPasswordRecovery: (payload: PasswordRecoveryConfirm) =>
    api
      .post("/api/auth/password-recovery/confirm", payload)
      .then((r) => r.data),
  requestPasswordChange: () =>
    api
      .post<{ data: { destination: string } }>(
        "/api/auth/password-change/request",
      )
      .then((r) => r.data.data),
  confirmPasswordChange: (payload: PasswordChangeConfirm) =>
    api.post("/api/auth/password-change/confirm", payload).then((r) => r.data),
  login: (payload: LoginPayload) =>
    api.post<LoginResponse>("/api/auth/login", payload).then((r) => r.data),
  logout: () => api.post("/api/auth/logout").catch(() => {}),
  getMe: () =>
    api.get<{ user: AuthUser }>("/api/auth/me").then((r) => r.data.user),
};
