import { api } from "@/lib/api";

export type SettingItem = {
  key: string;
  label: string;
  type: "boolean" | "string" | "number" | "json";
  group: string;
  value: unknown;
  rawValue: string | null;
  isBranchOverride: boolean;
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
  getByKey: (key: string) =>
    api
      .get<{ data: SettingItem | null }>(`/api/settings/${key}`)
      .then((r) => r.data.data),
  createKey: (payload: CreateSettingKeyPayload) =>
    api.post("/api/settings/keys", payload).then((r) => r.data),
  upsertValue: (payload: { key: string; value: string; branchId?: number | null }) =>
    api.put("/api/settings/values", payload).then((r) => r.data),
};
