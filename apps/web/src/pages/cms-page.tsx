import { useMemo, useState } from "react";
import { ChevronRight, Lock, Plus, Search } from "lucide-react";
import type { SettingItem } from "@/services/settings-service";
import { useSettingsQuery } from "@/hooks/use-settings";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreateKeySheet } from "@/components/cms/create-key-sheet";
import { EditValueSheet } from "@/components/cms/edit-value-sheet";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function CmsPage() {
  const { params, setFilters } = useUrlFilters();
  const tabParam = params.get("tab");
  const tab: "all" | "single" | "list" =
    tabParam === "single" || tabParam === "list" ? tabParam : "all";

  const handleTabChange = (next: string) => {
    setFilters({ tab: next === "all" ? undefined : next });
  };

  const search = params.get("q") ?? "";
  const debouncedSearch = useDebouncedValue(search);
  const [editingItem, setEditingItem] = useState<SettingItem | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const scope = useBranchScope();
  const { data: settings = [], isLoading, isError } = useSettingsQuery(scope.branchId);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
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
  }, [settings, debouncedSearch, tab]);

  const grouped = useMemo(() => {
    const map = new Map<string, SettingItem[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
              CMS
            </h1>
            <p className="text-sm text-muted-foreground">
              Nilai pengaturan untuk cabang terpilih.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={!scope.branchId}
            onClick={() => setShowCreate(true)}
            className="shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </Button>
        </div>

        {scope.branches.length > 1 && <Tabs value={String(scope.branchId ?? "")} onValueChange={(value) => { setEditingItem(null); scope.setBranchId(Number(value)); }}><TabsList className="max-w-full justify-start overflow-x-auto">{scope.branches.map((branch) => <TabsTrigger key={branch.id} value={String(branch.id)} className="shrink-0 flex-none">{branch.name}</TabsTrigger>)}</TabsList></Tabs>}
        {!scope.branchId && <Alert><AlertDescription>{scope.isLoading ? "Memuat cabang..." : scope.isError ? "Gagal memuat cabang." : "Tidak ada cabang tersedia."}</AlertDescription></Alert>}

        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setFilters({ q: e.target.value })}
            placeholder="Cari data atau kunci"
            className="pl-10"
          />
        </div>

        <Tabs value={tab} onValueChange={handleTabChange}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all">Semua</TabsTrigger>
            <TabsTrigger value="single">Data satuan</TabsTrigger>
            <TabsTrigger value="list">Data list</TabsTrigger>
          </TabsList>
        </Tabs>

        {scope.branchId && isError ? <Alert variant="destructive"><AlertDescription>Gagal memuat pengaturan cabang.</AlertDescription></Alert> : scope.branchId && isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat data CMS...
          </p>
        ) : scope.branchId && grouped.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Belum ada data pengaturan.
          </SurfaceCard>
        ) : scope.branchId ? (
          <div className="space-y-5">
            {grouped.map(([groupName, items]) => (
              <section key={groupName} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold tracking-tight capitalize text-foreground">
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
                      onClick={() => setEditingItem(item)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-sm font-semibold text-foreground">
                          {item.label}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            {item.key}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {item.type === "json"
                              ? "List"
                              : `Satuan, ${item.type}`}
                          </span>
                          {item.isSystem && (
                            <span className="rounded-md bg-foreground px-2 py-0.5 text-[10px] font-bold text-card">
                              Sistem
                            </span>
                          )}
                          {item.isLocked && (
                            <span className="flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
                              <Lock className="h-3 w-3" />
                              Terkunci
                            </span>
                          )}
                          {item.isBranchOverride && (
                            <span className="rounded-md bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-foreground">
                              Khusus cabang
                            </span>
                          )}
                        </div>
                        {item.type !== "json" && item.rawValue && (
                          <p className="truncate font-display text-base font-semibold text-foreground">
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
        ) : null}

        <CreateKeySheet open={showCreate} onOpenChange={setShowCreate} />
        <EditValueSheet
          item={editingItem}
          branchId={scope.branchId}
          branchName={scope.branches.find((branch) => branch.id === scope.branchId)?.name ?? "Cabang"}
          onClose={() => setEditingItem(null)}
        />
      </div>
    </div>
  );
}
