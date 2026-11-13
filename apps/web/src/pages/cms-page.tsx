import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronRight, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { DynamicSettingInput } from "@/components/cms/dynamic-setting-input";

type SettingItem = {
  key: string;
  label: string;
  type: "boolean" | "string" | "number" | "json";
  group: string;
  value: unknown;
  rawValue: string | null;
  isBranchOverride: boolean;
};

const createKeySchema = z.object({
  key: z.string().min(1, "Key wajib diisi"),
  label: z.string().min(1, "Label wajib diisi"),
  type: z.enum(["boolean", "string", "number", "json"]),
  group: z.string().min(1, "Group wajib diisi"),
  defaultValue: z.string().optional(),
});

type CreateKeyForm = z.infer<typeof createKeySchema>;

const editValueSchema = z.object({
  value: z.string().min(1, "Nilai wajib diisi"),
});

type EditValueForm = z.infer<typeof editValueSchema>;

function getErrorMessage(err: unknown, fallback: string): string {
  return (
    (err as { response?: { data?: { error?: string } } })?.response?.data
      ?.error || fallback
  );
}

export function CmsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: "all" | "single" | "list" =
    tabParam === "single" || tabParam === "list" ? tabParam : "all";

  const handleTabChange = (next: string) => {
    setSearchParams((prev) => {
      const updated = new URLSearchParams(prev);
      updated.set("tab", next);
      return updated;
    }, { replace: true });
  };

  const [search, setSearch] = useState("");
  const [editingItem, setEditingItem] = useState<SettingItem | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: () =>
      api.get<{ data: SettingItem[] }>("/api/settings").then((r) => r.data.data),
  });

  const createForm = useForm<CreateKeyForm>({
    resolver: zodResolver(createKeySchema),
    defaultValues: { key: "", label: "", type: "string", group: "general", defaultValue: "" },
  });
  const selectedCreateType = createForm.watch("type");

  const editForm = useForm<EditValueForm>({
    resolver: zodResolver(editValueSchema),
    defaultValues: { value: "" },
  });

  const createMutation = useMutation({
    mutationFn: (body: CreateKeyForm) => api.post("/api/settings/keys", body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      createForm.reset();
      setShowCreate(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (body: { key: string; value: string }) =>
      api.put("/api/settings/values", body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      setEditingItem(null);
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return settings.filter((item) => {
      if (tab === "single" && item.type === "json") return false;
      if (tab === "list" && item.type !== "json") return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      );
    });
  }, [settings, search, tab]);

  const grouped = useMemo(() => {
    const map = new Map<string, SettingItem[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const openEdit = (item: SettingItem) => {
    editForm.reset({ value: item.rawValue ?? "" });
    setEditingItem(item);
  };

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              CMS
            </h1>
            <p className="text-sm text-muted-foreground">
              Data yang dipakai aplikasi di semua cabang.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setShowCreate(true)}
            className="shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </Button>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari data atau kunci"
            className="pl-10"
          />
        </div>

        {/* Filter Tabs */}
        <Tabs value={tab} onValueChange={handleTabChange}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all">Semua</TabsTrigger>
            <TabsTrigger value="single">Data satuan</TabsTrigger>
            <TabsTrigger value="list">Data list</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* List */}
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat data CMS...
          </p>
        ) : grouped.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Belum ada data pengaturan.
          </SurfaceCard>
        ) : (
          <div className="space-y-5">
            {grouped.map(([groupName, items]) => (
              <section key={groupName} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold capitalize text-foreground">
                    {groupName.replace(/_/g, " ")}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {items.length} data
                  </span>
                </div>
                <SurfaceCard className="divide-y divide-border/60">
                  {items.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => openEdit(item)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-sm font-semibold text-foreground">
                          {item.label}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                            {item.key}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {item.type === "json" ? "List" : `Satuan, ${item.type}`}
                          </span>
                        </div>
                        {item.type !== "json" && item.rawValue && (
                          <p className="truncate text-xs font-semibold text-foreground">
                            {item.rawValue}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </SurfaceCard>
              </section>
            ))}
          </div>
        )}

        {/* BottomSheet Create Key */}
        <BottomSheet
          open={showCreate}
          onOpenChange={setShowCreate}
          title="Tambah Key CMS"
        >
          <form
            onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))}
            className="space-y-4 pt-2"
          >
            {createMutation.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {getErrorMessage(createMutation.error, "Gagal menambah key CMS.")}
                </AlertDescription>
              </Alert>
            )}
            <FieldGroup className="gap-4">
              <FormField
                control={createForm.control}
                name="key"
                label="Key"
                placeholder="wo.service_categories"
              />
              <FormField
                control={createForm.control}
                name="label"
                label="Label"
                placeholder="Kategori Servis"
              />
              <FormField
                control={createForm.control}
                name="group"
                label="Group"
                placeholder="work_order"
              />
              <FormField
                control={createForm.control}
                name="type"
                label="Tipe"
                renderInput={({ field, isInvalid, id }) => (
                  <NativeSelect
                    id={id}
                    value={field.value}
                    aria-invalid={isInvalid}
                    onChange={(e) => {
                      const nextType = e.target.value as CreateKeyForm["type"];
                      field.onChange(nextType);
                      createForm.setValue(
                        "defaultValue",
                        nextType === "boolean" ? "false" : nextType === "json" ? "[]" : ""
                      );
                    }}
                  >
                    <NativeSelectOption value="string">string (Teks)</NativeSelectOption>
                    <NativeSelectOption value="number">number (Angka)</NativeSelectOption>
                    <NativeSelectOption value="boolean">boolean (Ya / Tidak)</NativeSelectOption>
                    <NativeSelectOption value="json">json (List Dinamis)</NativeSelectOption>
                  </NativeSelect>
                )}
              />
              <FormField
                control={createForm.control}
                name="defaultValue"
                label="Nilai Bawaan"
                renderInput={({ field, isInvalid, id }) => (
                  <DynamicSettingInput
                    id={id}
                    type={selectedCreateType}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    isInvalid={isInvalid}
                    placeholder="Opsional"
                  />
                )}
              />
            </FieldGroup>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? "Menyimpan..." : "Simpan Key"}
            </Button>
          </form>
        </BottomSheet>

        {/* BottomSheet Edit Value */}
        <BottomSheet
          open={Boolean(editingItem)}
          onOpenChange={(open) => {
            if (!open) setEditingItem(null);
          }}
          title={editingItem?.label ?? ""}
          description={editingItem?.key}
        >
          {editingItem && (
            <form
              onSubmit={editForm.handleSubmit((v) =>
                updateMutation.mutate({
                  key: editingItem.key,
                  value: v.value,
                })
              )}
              className="space-y-4 pt-2"
            >
              {updateMutation.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {getErrorMessage(updateMutation.error, "Gagal menyimpan perubahan.")}
                  </AlertDescription>
                </Alert>
              )}
              <FormField
                control={editForm.control}
                name="value"
                label="Nilai"
                renderInput={({ field, isInvalid, id }) => (
                  <DynamicSettingInput
                    id={id}
                    type={editingItem.type}
                    value={field.value}
                    onChange={field.onChange}
                    isInvalid={isInvalid}
                  />
                )}
              />
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? "Menyimpan..." : "Simpan Perubahan"}
              </Button>
            </form>
          )}
        </BottomSheet>
      </div>
    </div>
  );
}
