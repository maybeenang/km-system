import { PageRefreshButton } from "@/components/layout/page-refresh";
import { formatPhotoTimestamp } from "@/lib/format";
import { useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import {
  useSettleWorkOrderMutation,
  useWorkOrderPhotosQuery,
  useWorkOrderQuery,
} from "@/hooks/use-work-orders";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfoRow } from "@/components/ui/info-row";
import { SurfaceCard } from "@/components/ui/surface-card";
import {
  PaymentStatusBadge,
  WorkStatusBadge,
} from "@/components/work-orders/wo-badges";
import { PhotoView } from "@/components/work-orders/photo-view";
import { EditWorkOrderSheet } from "@/components/work-orders/edit-work-order-sheet";
import { EditPriceSheet } from "@/components/work-orders/edit-price-sheet";
import { EditPaymentSheet } from "@/components/work-orders/edit-payment-sheet";
import { ReassignWorkOrderSheet } from "@/components/work-orders/reassign-work-order-sheet";
import { ClientLink } from "@/components/clients/client-link";

export function WorkOrderDetailPage() {
  const { id } = useParams();
  const numericId = Number(id);
  const workOrderId =
    Number.isSafeInteger(numericId) && numericId > 0 ? numericId : undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const from =
    typeof location.state?.from === "string" &&
    (location.state.from.startsWith("/expenses") ||
      /^\/clients\/[1-9]\d*$/.test(location.state.from))
      ? location.state.from
      : "/expenses";
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const user = useAuthStore((state) => state.user);
  const query = useWorkOrderQuery(workOrderId);
  const { data: photos = [] } = useWorkOrderPhotosQuery(workOrderId);
  const [editing, setEditing] = useState(false);
  const [editingPrice, setEditingPrice] = useState(false);
  const [editingPayment, setEditingPayment] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [settling, setSettling] = useState(false);
  const settlement = useSettleWorkOrderMutation(() => setSettling(false));
  const wo = query.data;
  const before = photos.find((photo) => photo.type === "BEFORE");
  const after = photos.find((photo) => photo.type === "AFTER");

  return (
    <main className="min-h-screen bg-background px-5 pt-6 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <header className="relative flex items-center justify-center min-h-11">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="absolute left-0 rounded-full"
            aria-label="Kembali"
            onClick={() => navigate(from)}
          >
            <ArrowLeft />
          </Button>
          <h1 className="text-lg font-bold">Detail pekerjaan</h1>
          <PageRefreshButton className="absolute right-0" />
        </header>
        {query.isLoading && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat pekerjaan...
          </p>
        )}
        {(!workOrderId || query.isError) && (
          <Alert variant="destructive">
            <AlertDescription>
              Pekerjaan tidak ditemukan atau tidak dapat diakses.
            </AlertDescription>
          </Alert>
        )}
        {wo && (
          <>
            <div className="flex items-center gap-2">
              <WorkStatusBadge status={wo.workStatus} />
              {wo.completedAt && (
                <span className="text-xs text-muted-foreground">
                  Selesai {formatDateTime(wo.completedAt)}
                </span>
              )}
            </div>
            <div>
              <h2 className="font-display text-3xl leading-tight font-bold">
                <ClientLink clientId={wo.clientId}>
                  {wo.clientName || "Tanpa client"}
                </ClientLink>
                {wo.plateNumber && ` — ${wo.plateNumber}`}
              </h2>
              {wo.showroomName && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {wo.showroomName}
                </p>
              )}
            </div>
            {wo.rejectReason && (
              <Alert variant="destructive">
                <AlertDescription>
                  Alasan penolakan: {wo.rejectReason}
                </AlertDescription>
              </Alert>
            )}
            {(before || after) && (
              <div className="grid grid-cols-2 gap-3">
                {before && (
                  <PhotoView
                    label="Bukti pembayaran"
                    storageKey={before?.storageKey}
                    timestamp={formatPhotoTimestamp(before?.createdAt)}
                  />
                )}
                {after && (
                  <PhotoView
                    label="Foto after"
                    storageKey={after?.storageKey}
                    timestamp={formatPhotoTimestamp(after?.createdAt)}
                  />
                )}
              </div>
            )}
            <SurfaceCard className="flex flex-col gap-4 p-4">
              {wo.totalAmount !== null && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-muted-foreground">Harga</p>
                    <p className="font-display text-3xl font-bold">
                      {formatRupiah(wo.totalAmount)}
                    </p>
                  </div>
                  {wo.closingId === null &&
                    hasPermission(PERMISSIONS.WO_EDIT_PRICE) && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setEditingPrice(true)}
                      >
                        <Pencil data-icon="inline-start" /> Ubah harga
                      </Button>
                    )}
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Status pembayaran</span>
                <PaymentStatusBadge status={wo.paymentStatus} />
              </div>
              {wo.workStatus === "DONE" &&
                wo.paymentStatus !== "LUNAS" &&
                hasPermission(PERMISSIONS.WO_STATUS_LUNAS) && (
                  <Button
                    type="button"
                    onClick={() => {
                      settlement.reset();
                      setSettling(true);
                    }}
                  >
                    Tandai lunas
                  </Button>
                )}
              {wo.workStatus === "DONE" &&
                (hasPermission(PERMISSIONS.WO_STATUS_HUTANG) ||
                  hasPermission(PERMISSIONS.WO_STATUS_LUNAS)) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingPayment(true)}
                  >
                    Koreksi status pembayaran
                  </Button>
                )}
            </SurfaceCard>
            <SurfaceCard className="divide-y divide-border px-4">
              <div className="flex items-center justify-between gap-4 py-3 text-sm">
                <span className="text-muted-foreground">Customer</span>
                <ClientLink
                  clientId={wo.clientId}
                  className="min-w-0 text-right font-semibold"
                >
                  {wo.clientName || "Tanpa client"}
                </ClientLink>
              </div>
              {wo.showroomName && (
                <InfoRow
                  label="Showroom"
                  value={wo.showroomName}
                  className="py-3"
                />
              )}
              <InfoRow
                label="Plat nomor"
                value={wo.plateNumber || "—"}
                className="py-3"
              />
              {wo.vehicleInfo && (
                <InfoRow
                  label="Kendaraan"
                  value={wo.vehicleInfo}
                  className="py-3"
                />
              )}
              {wo.description && (
                <InfoRow
                  label="Deskripsi kerusakan"
                  value={wo.description}
                  className="py-3"
                />
              )}
              {wo.assignedToName && (
                <InfoRow
                  label="Dikerjakan oleh"
                  value={wo.assignedToName}
                  className="py-3"
                />
              )}
              <InfoRow
                label="Dibuat"
                value={formatDateTime(wo.createdAt)}
                className="py-3"
              />
            </SurfaceCard>
            {wo.closingId === null &&
              (hasPermission(PERMISSIONS.WO_ASSIGN) ||
                wo.assignedTo === user?.id ||
                wo.createdBy === user?.id) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(true)}
                >
                  <Pencil data-icon="inline-start" />
                  Ubah data pekerjaan
                </Button>
              )}
            {wo.workStatus === "REJECTED" &&
              wo.closingId === null &&
              hasPermission(PERMISSIONS.WO_ASSIGN) && (
                <Button type="button" onClick={() => setReassigning(true)}>
                  Tugaskan ulang
                </Button>
              )}
            <EditWorkOrderSheet
              workOrder={editing ? wo : null}
              onClose={() => setEditing(false)}
              onDeleted={() => {
                setEditing(false);
                navigate(from, { replace: true });
              }}
            />
            <EditPriceSheet
              workOrder={editingPrice ? wo : null}
              onClose={() => setEditingPrice(false)}
            />
            <EditPaymentSheet
              workOrder={editingPayment ? wo : null}
              onClose={() => setEditingPayment(false)}
            />
            <ReassignWorkOrderSheet
              workOrder={reassigning ? wo : null}
              onClose={() => setReassigning(false)}
            />
            <BottomSheet
              open={settling}
              onOpenChange={(open) => {
                if (!settlement.isPending) setSettling(open);
              }}
              title="Tandai lunas"
              description="Pelunasan akan dicatat sebagai pemasukan pada tanggal pembayaran."
              footer={
                <Button
                  type="button"
                  disabled={settlement.isPending}
                  onClick={() => settlement.mutate(wo.id)}
                >
                  {settlement.isPending ? "Menyimpan..." : "Tandai lunas"}
                </Button>
              }
            >
              <p className="text-sm">
                Tandai pekerjaan {wo.clientName || `#${wo.id}`} sebagai lunas?
              </p>
              {settlement.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {getApiErrorMessage(
                      settlement.error,
                      "Gagal melunasi pekerjaan.",
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </BottomSheet>
          </>
        )}
      </div>
    </main>
  );
}
