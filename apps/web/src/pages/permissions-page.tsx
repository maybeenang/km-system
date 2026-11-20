import { useMemo, useState } from "react";
import { Lock, Plus, Search } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import type { PermissionItem } from "@/services/user-service";
import { usePermissionsQuery } from "@/hooks/use-users";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Button } from "@/components/ui/button";
import { PermissionSheet } from "@/components/permissions/permission-sheet";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUrlFilters } from "@/hooks/use-url-filters";

const GROUP_LABELS: Record<string, string> = {
  wo: "Pekerjaan (Work Order)",
  exp: "Pengeluaran & Kas",
  report: "Laporan",
  branch: "Cabang",
  cms: "CMS & Akses",
};

export function PermissionsPage() {
  const [showSheet, setShowSheet] = useState(false);
  const [editing, setEditing] = useState<PermissionItem | null>(null);
  const { params, setFilters } = useUrlFilters();
  const search = params.get("q") ?? "";
  const debouncedSearch = useDebouncedValue(search);
  const { data: permissions = [], isLoading } = usePermissionsQuery();

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return permissions;
    return permissions.filter(
      (p) =>
        p.slug.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q),
    );
  }, [permissions, debouncedSearch]);

  const grouped = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const p of filtered) {
      const prefix = p.slug.split("-")[0] || "lainnya";
      const list = map.get(prefix) ?? [];
      list.push(p);
      map.set(prefix, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="space-y-1">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Permission
          </h1>
          <p className="text-sm text-muted-foreground">
            {permissions.length} permission terdaftar
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setFilters({ q: e.target.value })}
            placeholder="Cari nama atau kode"
            className="pl-10"
          />
        </div>

        <SurfaceCard className="p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Lock className="h-3.5 w-3.5" />
            <span>Permission sistem</span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Kode permission sistem tidak dapat diubah atau dihapus. Permission
            tambahan baru berpengaruh setelah digunakan oleh fitur aplikasi.
          </p>
        </SurfaceCard>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat permission...
          </p>
        ) : grouped.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Tidak ada permission yang cocok.
          </SurfaceCard>
        ) : (
          <div className="space-y-5">
            {grouped.map(([prefix, items]) => (
              <section key={prefix} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold tracking-tight text-foreground">
                    {GROUP_LABELS[prefix] ?? prefix}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {items.length} permission
                  </span>
                </div>
                <SurfaceCard className="divide-y divide-border/60">
                  {items.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setEditing(p);
                        setShowSheet(true);
                      }}
                      className="w-full cursor-pointer p-4 space-y-1.5 text-left hover:bg-muted/30"
                    >
                      <p className="text-sm font-semibold text-foreground">
                        {p.description || p.slug}
                      </p>
                      <span className="inline-block rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                        {p.slug}
                      </span>
                      {Object.values(PERMISSIONS).some(
                        (slug) => slug === p.slug,
                      ) && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          Sistem
                        </span>
                      )}
                    </button>
                  ))}
                </SurfaceCard>
              </section>
            ))}
          </div>
        )}
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() => {
            setEditing(null);
            setShowSheet(true);
          }}
        >
          <Plus data-icon="inline-start" />
          Tambah permission
        </Button>
        <PermissionSheet
          open={showSheet}
          permission={editing}
          onClose={() => setShowSheet(false)}
        />
      </div>
    </div>
  );
}
