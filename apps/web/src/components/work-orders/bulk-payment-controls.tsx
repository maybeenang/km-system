import { useState } from "react";
import axios from "axios";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { BottomNav } from "@/components/layout/bottom-nav";
import type { WorkOrdersPageModel } from "@/hooks/use-work-orders-page";

type Props = { model: WorkOrdersPageModel };
export function BulkSelectionControls({ model }: Props) {
  if (
    !model.permissions.bulkPayment ||
    (!model.permissions.hutang && !model.permissions.lunas) ||
    (!model.state.selecting && !model.hasWorkOrders)
  )
    return null;
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">
        {model.state.selecting
          ? `${model.selectedCount} pekerjaan dipilih`
          : "Pekerjaan selesai dapat dipilih bersama"}
      </p>
      {model.state.selecting ? (
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={model.selectableCount === 0}
            onClick={model.toggleAll}
          >
            {model.allSelected ? "Hapus pilihan" : "Pilih yang tampil"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={model.cancel}
          >
            Batal
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => model.setState({ selecting: true })}
        >
          Pilih
        </Button>
      )}
    </div>
  );
}

export function BulkSelectionBar({ model }: Props) {
  if (!model.state.selecting) return <BottomNav />;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-lg">
      <div className="mx-auto flex max-w-md items-center gap-3">
        <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
          {model.selectedCount} dipilih
        </span>
        <Button
          type="button"
          disabled={model.selectedCount === 0}
          onClick={() => model.setState({ bulkOpen: true })}
        >
          Ubah pembayaran
        </Button>
      </div>
    </div>
  );
}

export function BulkPaymentSheet({ model }: Props) {
  const [status, setStatus] = useState<"HUTANG" | "LUNAS" | null>(null);
  const { bulk } = model;
  return (
    <BottomSheet
      open={model.state.bulkOpen}
      onOpenChange={(open) => {
        if (bulk.isPending) return;
        model.setState({ bulkOpen: open });
        if (!open) {
          bulk.reset();
          setStatus(null);
        }
      }}
      title="Ubah status pembayaran"
      description={`${model.selectedCount} pekerjaan dipilih`}
      footer={
        <Button
          type="button"
          className="w-full"
          disabled={!status || bulk.isPending || model.selectedCount === 0}
          onClick={() => {
            if (status) model.submitBulk(status);
          }}
        >
          {bulk.isPending ? "Menyimpan..." : "Simpan perubahan"}
        </Button>
      }
    >
      <div className="flex flex-col gap-2 pt-2">
        {bulk.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {axios.isAxiosError(bulk.error)
                ? (bulk.error.response?.data?.error ??
                  "Gagal menyimpan perubahan.")
                : "Gagal menyimpan perubahan."}
            </AlertDescription>
          </Alert>
        )}
        {model.permissions.hutang && (
          <Button
            type="button"
            variant={status === "HUTANG" ? "default" : "outline"}
            className="w-full justify-start"
            onClick={() => setStatus("HUTANG")}
          >
            Hutang
          </Button>
        )}
        {model.permissions.lunas && (
          <Button
            type="button"
            variant={status === "LUNAS" ? "default" : "outline"}
            className="w-full justify-start"
            onClick={() => setStatus("LUNAS")}
          >
            Lunas
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
