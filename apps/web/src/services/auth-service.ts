import { api } from "@/lib/api";
import type { AuthUser } from "@/stores/auth-store";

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
  login: (payload: LoginPayload) =>
    api.post<LoginResponse>("/api/auth/login", payload).then((r) => r.data),
  logout: () => api.post("/api/auth/logout").catch(() => {}),
  getMe: () =>
    api.get<{ user: AuthUser }>("/api/auth/me").then((r) => r.data.user),
};
