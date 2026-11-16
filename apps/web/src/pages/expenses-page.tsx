import { useState } from "react";
import { Navigate } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, Plus } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { cn } from "@/lib/utils";
import { formatDayLabel, formatRupiah } from "@/lib/format";
import type { ExpenseItem } from "@/services/expense-service";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useExpensesInfiniteQuery, useProfitQuery } from "@/hooks/use-expenses";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";
import { BottomNav } from "@/components/layout/bottom-nav";
import { CreateExpenseSheet } from "@/components/expenses/create-expense-sheet";
import { positiveIdParam, useUrlFilters } from "@/hooks/use-url-filters";

type TypeFilter = "ALL" | "INCOME" | "EXPENSE";

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "ALL", label: "Semua" },
  { value: "INCOME", label: "Pemasukan" },
  { value: "EXPENSE", label: "Pengeluaran" },
];

function groupByDay(items: ExpenseItem[]) {
  const groups: { day: string; items: ExpenseItem[] }[] = [];
  for (const item of items) {
    const day = item.createdAt.slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

export function ExpensesPage() {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewList = hasPermission(PERMISSIONS.EXP_VIEW_ALL);
  const canViewProfit = hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT);
  const canCreate = hasPermission(PERMISSIONS.EXP_CREATE);

  const { params, setFilters } = useUrlFilters();
  const selectedBranchId = positiveIdParam(params, "branchId");
  const typeParam = params.get("type");
  const typeFilter: TypeFilter =
    typeParam === "INCOME" || typeParam === "EXPENSE" ? typeParam : "ALL";
  const [showCreate, setShowCreate] = useState(false);

  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];
  const branchNames = new Map(branches.map((b) => [b.id, b.name]));

  const { data: profit } = useProfitQuery(selectedBranchId, canViewProfit);
  const { data, isLoading, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useExpensesInfiniteQuery(
      {
        branchId: selectedBranchId,
        type: typeFilter === "ALL" ? undefined : typeFilter,
      },
      20,
    );

  const items = data?.pages.flatMap((p) => p.data) ?? [];
  const groups = groupByDay(items);

  if (!user) return null;
  if (!canViewList && !canViewProfit) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-5">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Keuangan
        </h1>

        {/* Branch selector */}
        {branches.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFilters({ branchId: undefined })}
              className={cn(
                "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer",
                selectedBranchId === undefined
                  ? "bg-foreground text-card"
                  : "border border-border bg-card text-foreground",
              )}
            >
              Semua cabang
            </button>
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setFilters({ branchId: b.id })}
                className={cn(
                  "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  selectedBranchId === b.id
                    ? "bg-foreground text-card"
                    : "border border-border bg-card text-foreground",
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
        )}

        {/* Summary */}
        {canViewProfit && (
          <div className="space-y-4 rounded-2xl bg-foreground p-5 text-card">
            <div className="flex items-center justify-between text-xs text-card/70">
              <span>Kas bersih</span>
              <span>Seluruh catatan</span>
            </div>
            <p className="text-3xl font-extrabold tracking-tight">
              {formatRupiah(profit?.netProfit ?? 0)}
            </p>
            <div className="divide-y divide-card/15 border-t border-card/15 pt-2">
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-card/80">Pemasukan</span>
                <span className="font-bold">
                  + {formatRupiah(profit?.totalIncome ?? 0)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-card/80">Pengeluaran</span>
                <span className="font-bold">
                  - {formatRupiah(profit?.totalExpense ?? 0)}
                </span>
              </div>
            </div>
          </div>
        )}

        {canCreate && (
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => setShowCreate(true)}
          >
            <Plus className="h-5 w-5" />
            <span>Catat pengeluaran</span>
          </Button>
        )}

        {canViewList && (
          <>
            {/* Type filter */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {TYPE_FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilters({ type: f.value === "ALL" ? undefined : f.value })}
                  className={cn(
                    "shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer",
                    typeFilter === f.value
                      ? "bg-foreground text-card"
                      : "border border-border bg-card text-foreground",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Transactions */}
            {isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Memuat transaksi...
              </p>
            ) : items.length === 0 ? (
              <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
                Belum ada transaksi.
              </SurfaceCard>
            ) : (
              <SurfaceCard className="divide-y divide-border/60">
                {groups.map((group) => (
                  <div key={group.day} className="px-4 pt-3 pb-1">
                    <p className="text-xs text-muted-foreground">
                      {formatDayLabel(group.day)}
                    </p>
                    <div className="divide-y divide-border/60">
                      {group.items.map((item) => {
                        const isIncome = item.type === "INCOME";
                        const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;
                        const subtitle =
                          item.notes ||
                          (item.workOrderId
                            ? `Pekerjaan #${item.workOrderId}`
                            : null);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center gap-3 py-3"
                          >
                            <Icon
                              className={cn(
                                "h-5 w-5 shrink-0",
                                isIncome
                                  ? "text-emerald-600"
                                  : "text-destructive",
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-foreground">
                                {item.title}
                              </p>
                              {(subtitle ||
                                (selectedBranchId === undefined &&
                                  branches.length > 1)) && (
                                <p className="truncate text-xs text-muted-foreground">
                                  {[
                                    subtitle,
                                    selectedBranchId === undefined &&
                                    branches.length > 1
                                      ? branchNames.get(item.branchId)
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              )}
                            </div>
                            <span
                              className={cn(
                                "shrink-0 text-sm font-extrabold",
                                isIncome
                                  ? "text-emerald-600"
                                  : "text-destructive",
                              )}
                            >
                              {isIncome ? "+" : "-"} {formatRupiah(item.amount)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </SurfaceCard>
            )}

            {hasNextPage && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={isFetchingNextPage}
                onClick={() => fetchNextPage()}
              >
                {isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
              </Button>
            )}

            <p className="px-1 text-xs text-muted-foreground">
              Hanya uang yang benar-benar masuk atau keluar. Pekerjaan berstatus
              Lunas masuk otomatis sebagai pemasukan.
            </p>
          </>
        )}
      </div>

      <BottomNav />

      <CreateExpenseSheet
        open={showCreate}
        onOpenChange={setShowCreate}
        defaultBranchId={selectedBranchId}
      />
    </div>
  );
}
