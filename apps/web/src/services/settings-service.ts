import { api } from "@/lib/api";

export type SettingItem = {
  key: string;
  label: string;
  type: "boolean" | "string" | "number" | "json";
  group: string;
  value: unknown;
  rawValue: string | null;
  isBranchOverride: boolean;
  isSystem: boolean;
  isLocked: boolean;
};

export type SettingOverride = {
  key: string;
  branchId: number;
  value: string;
  updatedAt: string | null;
};

export type CreateSettingKeyPayload = {
  key: string;
  label: string;
  type: "boolean" | "string" | "number" | "json";
  group: string;
  defaultValue?: string;
};

export const settingsService = {
  getAll: () =>
    api.get<{ data: SettingItem[] }>("/api/settings").then((r) => r.data.data),
  getOverrides: () =>
    api
      .get<{ data: SettingOverride[] }>("/api/settings/overrides")
      .then((r) => r.data.data),
  getByKey: (key: string, branchId?: number) =>
    api
      .get<{ data: SettingItem | null }>(`/api/settings/${key}`, {
        params: branchId !== undefined ? { branchId } : undefined,
      })
      .then((r) => r.data.data),
  createKey: (payload: CreateSettingKeyPayload) =>
    api.post("/api/settings/keys", payload).then((r) => r.data),
  upsertValue: (payload: { key: string; value: string; branchId?: number | null }) =>
    api.put("/api/settings/values", payload).then((r) => r.data),
  deleteKey: (key: string) =>
    api.delete(`/api/settings/keys/${key}`).then((r) => r.data),
  deleteValue: (key: string, branchId: number) =>
    api.delete(`/api/settings/values/${key}/${branchId}`).then((r) => r.data),
};
