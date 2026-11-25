import { formatPhotoTimestamp } from "@/lib/format";
import { formatLocalDateTime } from "@/lib/format";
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
import { PhotoView } from "@/components/work-orders/photo-view";
import { EditWorkOrderSheet } from "@/components/work-orders/edit-work-order-sheet";
import { ReassignWorkOrderSheet } from "@/components/work-orders/reassign-work-order-sheet";
import { ClientLink } from "@/components/clients/client-link";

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
  const user = useAuthStore((s) => s.user);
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
  const [reassignWo, setReassignWo] = useState<WorkOrderItem | null>(null);

  const { data: photos = [] } = useWorkOrderPhotosQuery(
    wo?.id,
    Boolean(workOrder),
  );
  const beforePhotos = photos.filter((p) => p.type === "BEFORE");
  const afterPhotos = photos.filter((p) => p.type === "AFTER");

  if (!wo) return null;

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        <>
          <ClientLink clientId={wo.clientId} onNavigate={onClose}>
            {wo.clientName || "Tanpa client"}
          </ClientLink>
          {wo.showroomName && ` — ${wo.showroomName}`}
        </>
      }
      description={wo?.plateNumber || undefined}
      headerAction={
        wo.closingId === null &&
        (hasPermission(PERMISSIONS.WO_ASSIGN) ||
          wo.assignedTo === user?.id ||
          wo.createdBy === user?.id) ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Edit work order"
            onClick={() => setEditWo(wo)}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <WorkStatusBadge status={wo.workStatus} />
          <PaymentStatusBadge status={wo.paymentStatus} />
          {canViewPrice && wo.totalAmount !== null && (
            <span className="ml-auto font-display text-lg font-bold tabular-nums text-foreground">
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

        {wo.workStatus === "REJECTED" &&
          wo.closingId === null &&
          hasPermission(PERMISSIONS.WO_ASSIGN) && (
            <Button
              type="button"
              className="w-full"
              onClick={() => setReassignWo(wo)}
            >
              Tugaskan ulang
            </Button>
          )}

        <SurfaceCard className="divide-y divide-border px-4">
          <InfoRow
            label="Plat nomor"
            value={wo.plateNumber || "—"}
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
            value={formatLocalDateTime(wo.createdAt)}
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
            <div className="grid grid-cols-2 gap-3">
              {beforePhotos.length > 0 && (
                <PhotoView
                  label="Bukti pembayaran"
                  storageKey={beforePhotos[0]?.storageKey}
                  timestamp={formatPhotoTimestamp(beforePhotos[0]?.createdAt)}
                />
              )}
              <PhotoView
                label="Foto after"
                storageKey={afterPhotos[0]?.storageKey}
                timestamp={formatPhotoTimestamp(afterPhotos[0]?.createdAt)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Nested edit sheet: mounts on top of this detail sheet. */}
      <EditWorkOrderSheet
        workOrder={editWo}
        onClose={() => setEditWo(null)}
        onDeleted={() => {
          setEditWo(null);
          onClose();
        }}
      />
      <ReassignWorkOrderSheet
        workOrder={reassignWo}
        onClose={() => setReassignWo(null)}
        onSuccess={onClose}
      />
    </BottomSheet>
  );
}
