import axios, { type InternalAxiosRequestConfig } from "axios";
import { useAuthStore, type AuthUser } from "../stores/auth-store";
import { queryClient } from "./queryClient";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:8787";

export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (
    !navigator.onLine &&
    !["get", "head", "options"].includes((config.method ?? "get").toLowerCase())
  ) {
    return Promise.reject(
      new axios.AxiosError(
        "Tidak ada koneksi. Perubahan belum disimpan.",
        "ERR_NETWORK",
        config,
      ),
    );
  }
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  try {
    const res = await axios.post<{
      accessToken: string;
      user: AuthUser;
    }>(`${baseURL}/api/auth/refresh`, {}, { withCredentials: true });

    useAuthStore.getState().setSession(res.data.accessToken, res.data.user);
    return res.data.accessToken;
  } catch {
    useAuthStore.getState().clearSession();
    queryClient.clear();
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/api/auth/login") &&
      !originalRequest.url?.includes("/api/auth/refresh")
    ) {
      originalRequest._retry = true;

      if (!refreshPromise) {
        refreshPromise = refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
      }

      const newToken = await refreshPromise;
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      }

      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }

    return Promise.reject(error);
  },
);
