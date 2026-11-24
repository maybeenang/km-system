import { create } from "zustand";
import type { PermissionSlug } from "@bengkel/shared";

export type AuthUser = {
  id: number;
  name: string;
  username: string;
  phone: string | null;
  email: string | null;
  roleId: number;
  roleName: string;
  permissions: string[];
  branchIds: number[];
};

type AuthState = {
  accessToken: string | null;
  user: AuthUser | null;
  isInitialized: boolean;
  setSession: (accessToken: string, user: AuthUser) => void;
  clearSession: () => void;
  setInitialized: (value: boolean) => void;
  hasPermission: (permission: PermissionSlug) => boolean;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  user: null,
  isInitialized: false,
  setSession: (accessToken, user) =>
    set({ accessToken, user, isInitialized: true }),
  clearSession: () =>
    set({ accessToken: null, user: null, isInitialized: true }),
  setInitialized: (value) => set({ isInitialized: value }),
  hasPermission: (permission) => {
    const user = get().user;
    return Boolean(
      user &&
      (user.roleName === "super-admin" ||
        user.permissions.includes(permission)),
    );
  },
}));
