import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import type { WorkOrderItem } from "@/services/work-order-service";
import { useWorkOrderPhotosQuery } from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { formatRupiah } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { InfoRow } from "@/components/ui/info-row";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  PaymentStatusBadge,
  WorkStatusBadge,
} from "@/components/work-orders/wo-badges";
import { PhotoInput } from "@/components/work-orders/photo-input";
import { EditWorkOrderSheet } from "@/components/work-orders/edit-work-order-sheet";

const PAYMENT_LABELS = {
  NA: "N/A",
  HUTANG: "Hutang",
  LUNAS: "Lunas",
} as const;

type WoDetailSheetProps = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
};

/** Read-only work order detail; edit lives behind the header button. */
export function WoDetailSheet({ workOrder, onClose }: WoDetailSheetProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewPrice = hasPermission(PERMISSIONS.WO_VIEW_PRICE);

  // Keep the last non-null work order so the drawer stays mounted while closing.
  const [cachedWo, setCachedWo] = useState<WorkOrderItem | null>(workOrder);
  useEffect(() => {
    if (workOrder) setCachedWo(workOrder);
  }, [workOrder]);
  const wo = workOrder ?? cachedWo;

  // Nested edit sheet (vaul pattern): rendered inside this sheet's children so
  // it stacks on top, same mechanism as the nested client creation sheet.
  const [editWo, setEditWo] = useState<WorkOrderItem | null>(null);

  const { data: photos = [] } = useWorkOrderPhotosQuery(wo?.id);
  const beforePhotos = photos.filter((p) => p.type === "BEFORE");
  const afterPhotos = photos.filter((p) => p.type === "AFTER");

  if (!wo) return null;

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={wo.plateNumber}
      description={`${wo.clientName ?? "Client"}${wo.showroomName ? ` — ${wo.showroomName}` : ""}`}
      headerAction={
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label="Edit work order"
          onClick={() => setEditWo(wo)}
        >
          <Pencil className="h-4 w-4" />
        </Button>
      }
    >
      <div className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <WorkStatusBadge status={wo.workStatus} />
          <PaymentStatusBadge status={wo.paymentStatus} />
          {canViewPrice && wo.totalAmount !== null && (
            <span className="ml-auto text-sm font-extrabold text-foreground">
              {formatRupiah(wo.totalAmount)}
            </span>
          )}
        </div>

        {wo.rejectReason && (
          <Alert variant="destructive">
            <AlertDescription>
              Alasan penolakan: {wo.rejectReason}
            </AlertDescription>
          </Alert>
        )}

        <SurfaceCard className="divide-y divide-border/60">
          <InfoRow
            label="Nomor polisi"
            value={wo.plateNumber}
            className="py-2.5"
          />
          {wo.vehicleInfo && (
            <InfoRow
              label="Info kendaraan"
              value={wo.vehicleInfo}
              className="py-2.5"
            />
          )}
          {wo.assignedToName && (
            <InfoRow
              label="Ditugaskan ke"
              value={wo.assignedToName}
              className="py-2.5"
            />
          )}
          <InfoRow
            label="Status pembayaran"
            value={PAYMENT_LABELS[wo.paymentStatus]}
            className="py-2.5"
          />
          <InfoRow
            label="Dibuat"
            value={new Date(wo.createdAt).toLocaleString("id-ID", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
            className="py-2.5"
          />
        </SurfaceCard>

        {wo.description && (
          <div className="space-y-1 px-1">
            <p className="text-sm font-semibold text-foreground">
              Deskripsi kerusakan
            </p>
            <p className="text-sm text-muted-foreground">{wo.description}</p>
          </div>
        )}

        {(beforePhotos.length > 0 || afterPhotos.length > 0) && (
          <div className="space-y-2">
            <p className="px-1 text-sm font-semibold text-foreground">Foto</p>
            <div className="grid grid-cols-2 gap-3">
              <PhotoInput
                label="Foto before"
                storageKey={beforePhotos[0]?.storageKey}
                timestamp={beforePhotos[0]?.createdAt.slice(11, 16)}
                disabled
              />
              <PhotoInput
                label="Foto after"
                storageKey={afterPhotos[0]?.storageKey}
                timestamp={afterPhotos[0]?.createdAt.slice(11, 16)}
                disabled
              />
            </div>
          </div>
        )}
      </div>

      {/* Nested edit sheet: mounts on top of this detail sheet. */}
      <EditWorkOrderSheet
        workOrder={editWo}
        onClose={() => setEditWo(null)}
      />
    </BottomSheet>
  );
}
