import { PageRefreshButton } from "@/components/layout/page-refresh";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useWorkOrdersPage } from "@/hooks/use-work-orders-page";
import {
  WorkOrdersList,
  WorkOrdersPagination,
  WorkOrdersSearch,
} from "@/components/work-orders/work-orders-list";
import {
  BulkPaymentSheet,
  BulkSelectionBar,
  BulkSelectionControls,
} from "@/components/work-orders/bulk-payment-controls";
import { CreateWorkOrderSheet } from "@/components/work-orders/create-work-order-sheet";
import { WoDetailSheet } from "@/components/work-orders/wo-detail-sheet";
import { CompleteWorkOrderSheet } from "@/components/work-orders/complete-work-order-sheet";
import { RejectWorkOrderSheet } from "@/components/work-orders/reject-work-order-sheet";
import { WoFilterSheet } from "@/components/work-orders/wo-filter-sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function WorkOrdersPage() {
  const model = useWorkOrdersPage();
  const { state, setState } = model;

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Semua pekerjaan
          </h1>
          <PageRefreshButton />
        </div>
        {model.branchScope.branches.length > 1 && (
          <Tabs
            value={
              model.branchScope.branchId
                ? String(model.branchScope.branchId)
                : "all"
            }
            onValueChange={(value) => {
              model.branchScope.setBranchId(
                value === "all" ? undefined : Number(value),
              );
              model.cancel();
            }}
          >
            <TabsList className="max-w-full justify-start overflow-x-auto">
              {model.branchScope.showAllOption && (
                <TabsTrigger value="all" className="shrink-0 flex-none">
                  Semua cabang
                </TabsTrigger>
              )}
              {model.branchScope.branches.map((branch) => (
                <TabsTrigger
                  key={branch.id}
                  value={String(branch.id)}
                  className="shrink-0 flex-none"
                >
                  {branch.name}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
        {!model.branchScope.hasBranches && (
          <p className="text-sm text-muted-foreground">
            {model.branchScope.isLoading
              ? "Memuat cabang..."
              : model.branchScope.isError
                ? "Gagal memuat cabang."
                : "Tidak ada cabang tersedia."}
          </p>
        )}
        <WorkOrdersSearch model={model} />
        {model.permissions.create && model.branchScope.hasBranches && (
          <div className="space-y-2">
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={model.mustCheckIn}
              onClick={() => setState({ createOpen: true })}
            >
              <Plus className="h-5 w-5" />
              <span>Tambah pekerjaan</span>
            </Button>
            {model.mustCheckIn && (
              <Alert>
                <AlertDescription className="flex items-center justify-between gap-2">
                  <span>
                    {model.attendanceStatus === "PAUSED"
                      ? "Status absensi sedang jeda. Lanjutkan bertugas sebelum membuat pekerjaan."
                      : "Check-in terlebih dahulu untuk membuat pekerjaan."}
                  </span>
                  <Link
                    to="/"
                    className="shrink-0 font-semibold text-foreground underline underline-offset-2"
                  >
                    Ke Beranda
                  </Link>
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}
        <BulkSelectionControls model={model} />
        <WorkOrdersList model={model} />
        <WorkOrdersPagination model={model} />
        <p className="px-1 text-xs text-muted-foreground">
          Status pembayaran tampil setelah pekerjaan selesai. Menandai Lunas
          otomatis mencatat transaksi masuk.
        </p>
      </div>
      <BulkSelectionBar model={model} />
      {state.bulkOpen && <BulkPaymentSheet model={model} />}
      <WoFilterSheet
        open={state.filterOpen}
        onOpenChange={(filterOpen) => setState({ filterOpen })}
        filters={model.filters}
        onApply={model.applyFilters}
      />
      <CreateWorkOrderSheet
        open={state.createOpen}
        onOpenChange={(createOpen) => setState({ createOpen })}
        branchId={model.branchScope.branchId}
      />
      <WoDetailSheet
        workOrder={model.detail}
        onClose={() => setState({ detailId: null })}
      />
      <CompleteWorkOrderSheet
        workOrder={state.completing}
        onClose={() => setState({ completing: null })}
      />
      <RejectWorkOrderSheet
        workOrder={state.rejecting}
        onClose={() => setState({ rejecting: null })}
      />
    </div>
  );
}
