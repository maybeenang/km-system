import { useEffect, useState } from "react";
import { LockKeyhole, Pencil } from "lucide-react";
import type { ExpenseDetail, FinanceFeedItem } from "@bengkel/shared";
import type { Branch } from "@/services/branch-service";
import { useExpenseDetailQuery } from "@/hooks/use-expenses";
import { formatDate, formatDateTime, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { InfoRow } from "@/components/ui/info-row";
import { SurfaceCard } from "@/components/ui/surface-card";
import { PhotoView } from "@/components/work-orders/photo-view";
import { EditExpenseSheet } from "@/components/expenses/edit-expense-sheet";

type ExpenseDetailSheetProps = {
  expense: FinanceFeedItem | null;
  branches: Branch[];
  canEdit: boolean;
  onClose: () => void;
};

export function ExpenseDetailSheet({
  expense,
  branches,
  canEdit,
  onClose,
}: ExpenseDetailSheetProps) {
  // Retain the last non-null item so drawer close animations keep content mounted.
  const [cached, setCached] = useState<FinanceFeedItem | null>(expense);
  useEffect(() => {
    if (expense) setCached(expense);
  }, [expense]);
  const feedItem = expense ?? cached;

  const [editExpense, setEditExpense] = useState<ExpenseDetail | null>(null);

  useEffect(() => {
    if (!expense) setEditExpense(null);
  }, [expense]);

  const { data: detail } = useExpenseDetailQuery(
    feedItem?.id,
    Boolean(expense),
  );

  const active: ExpenseDetail | null =
    detail && feedItem && detail.id === feedItem.id
      ? detail
      : feedItem
        ? {
            id: feedItem.id,
            branchId: feedItem.branchId,
            branchName:
              branches.find((b) => b.id === feedItem.branchId)?.name ?? null,
            createdBy: 0,
            createdByName: null,
            workOrderId: feedItem.workOrderId,
            closingId: feedItem.closingId,
            type: feedItem.type === "INCOME" ? "INCOME" : "EXPENSE",
            title: feedItem.title,
            amount: feedItem.amount ?? 0,
            notes: feedItem.notes,
            category: feedItem.category,
            transactionDate: feedItem.transactionDate,
            receiptKey: feedItem.receiptKey,
            clientName: feedItem.clientName,
            showroomName: feedItem.showroomName,
            plateNumber: feedItem.plateNumber,
            vehicleInfo: feedItem.vehicleInfo,
            createdAt: feedItem.createdAt,
          }
        : null;

  if (!active) return null;

  const isIncome = active.type === "INCOME";
  const editable = Boolean(
    canEdit && active.closingId === null && active.workOrderId === null,
  );

  return (
    <BottomSheet
      open={Boolean(expense)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={active.title}
      description={isIncome ? "Pemasukan manual" : "Pengeluaran manual"}
      headerAction={
        editable ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Ubah transaksi"
            onClick={() => setEditExpense(active)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        ) : undefined
      }
      footer={
        editable ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={() => setEditExpense(active)}
          >
            <Pencil className="h-4 w-4" />
            <span>{isIncome ? "Ubah pemasukan" : "Ubah pengeluaran"}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isIncome ? "success" : "destructive"}>
            {isIncome ? "Pemasukan" : "Pengeluaran"}
          </Badge>
          {active.closingId !== null && (
            <Badge variant="neutral">Tutup buku</Badge>
          )}
          <span
            className={cn(
              "ml-auto font-display text-lg font-bold tabular-nums",
              isIncome ? "text-success" : "text-destructive",
            )}
          >
            {isIncome ? "+ " : "- "}
            {formatRupiah(active.amount)}
          </span>
        </div>

        {active.closingId !== null && (
          <Alert>
            <LockKeyhole className="h-4 w-4" />
            <AlertDescription>
              Periode sudah ditutup. Transaksi terkunci dan tidak dapat diubah
              atau dihapus.
            </AlertDescription>
          </Alert>
        )}

        <SurfaceCard className="divide-y divide-border px-4">
          {active.branchName && (
            <InfoRow label="Cabang" value={active.branchName} className="py-2.5" />
          )}
          <InfoRow
            label="Tanggal transaksi"
            value={formatDate(active.transactionDate)}
            className="py-2.5"
          />
          {!isIncome && (
            <InfoRow
              label="Kategori"
              value={active.category || "Tanpa kategori"}
              className="py-2.5"
            />
          )}
          {detail?.createdByName && (
            <InfoRow
              label="Dicatat oleh"
              value={detail.createdByName}
              className="py-2.5"
            />
          )}
          <InfoRow
            label="Waktu dicatat"
            value={`${formatDateTime(active.createdAt)} WIB`}
            className="py-2.5"
          />
        </SurfaceCard>

        {active.notes && (
          <div className="space-y-1 px-1">
            <p className="text-sm font-semibold text-foreground">Catatan</p>
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {active.notes}
            </p>
          </div>
        )}

        {!isIncome && active.receiptKey && (
          <PhotoView label="Foto struk" storageKey={active.receiptKey} />
        )}
      </div>

      {/* Nested edit sheet: stacks above this detail sheet. */}
      <EditExpenseSheet
        expense={editExpense}
        onClose={() => setEditExpense(null)}
        onDeleted={() => {
          setEditExpense(null);
          onClose();
        }}
      />
    </BottomSheet>
  );
}
