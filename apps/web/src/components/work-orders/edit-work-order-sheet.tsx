import { formatPhotoTimestamp, woClientTitle } from "@/lib/format";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import type { WorkOrderItem } from "@/services/work-order-service";
import {
  useDeleteWorkOrderMutation,
  useDeleteWorkOrderPhotoMutation,
  useUpdateWorkOrderMutation,
  useUploadWorkOrderPhotoMutation,
  useWorkOrderPhotosQuery,
} from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { getApiErrorMessage } from "@/lib/error";
import { formatRupiah } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormField } from "@/components/ui/form-field";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PaymentStatusInput } from "@/components/work-orders/payment-status-input";
import {
  PaymentStatusBadge,
  WorkStatusBadge,
} from "@/components/work-orders/wo-badges";
import { PhotoInput } from "@/components/work-orders/photo-input";

const editWorkOrderSchema = z.object({
  plateNumber: z.string().optional(),
  vehicleInfo: z.string().optional(),
  description: z.string().optional(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]),
});

type EditWorkOrderForm = z.infer<typeof editWorkOrderSchema>;

type EditWorkOrderSheetProps = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
  onDeleted?: () => void;
};

export function EditWorkOrderSheet({
  workOrder,
  onClose,
  onDeleted,
}: EditWorkOrderSheetProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAssign = hasPermission(PERMISSIONS.WO_ASSIGN);
  const canViewPrice = hasPermission(PERMISSIONS.WO_VIEW_PRICE);
  const canEditPrice = hasPermission(PERMISSIONS.WO_EDIT_PRICE);
  const canStatusHutang = hasPermission(PERMISSIONS.WO_STATUS_HUTANG);
  const canStatusLunas = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);
  const canDelete = hasPermission(PERMISSIONS.WO_DELETE);

  // Keep the last non-null work order so the drawer stays mounted (open/close
  // animations work) and its content doesn't collapse while closing.
  const [cachedWo, setCachedWo] = useState<WorkOrderItem | null>(workOrder);
  useEffect(() => {
    if (workOrder) setCachedWo(workOrder);
  }, [workOrder]);
  const wo = workOrder ?? cachedWo;

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [removeBefore, setRemoveBefore] = useState(false);
  const [removeAfter, setRemoveAfter] = useState(false);
  const [beforeError, setBeforeError] = useState<string | null>(null);
  const [afterError, setAfterError] = useState<string | null>(null);
  const [savingPhotos, setSavingPhotos] = useState(false);

  const form = useForm<EditWorkOrderForm>({
    resolver: zodResolver(editWorkOrderSchema),
    defaultValues: {
      plateNumber: "",
      vehicleInfo: "",
      description: "",
      paymentStatus: "NA",
    },
  });

  const watchedPaymentStatus = form.watch("paymentStatus");

  useEffect(() => {
    if (workOrder) {
      setConfirmDelete(false);
      setBeforeFile(null);
      setAfterFile(null);
      setRemoveBefore(false);
      setRemoveAfter(false);
      setBeforeError(null);
      setAfterError(null);
      setSavingPhotos(false);
      form.reset({
        plateNumber: workOrder.plateNumber ?? "",
        vehicleInfo: workOrder.vehicleInfo ?? "",
        description: workOrder.description ?? "",
        totalAmount: workOrder.totalAmount ?? 0,
        paymentStatus: workOrder.paymentStatus,
      });
    }
  }, [workOrder, form]);

  useEffect(() => {
    if (watchedPaymentStatus !== "LUNAS") {
      setBeforeError(null);
    }
  }, [watchedPaymentStatus]);

  const { data: photos = [] } = useWorkOrderPhotosQuery(
    wo?.id,
    Boolean(workOrder),
  );

  const updateMutation = useUpdateWorkOrderMutation(onClose);
  const deleteMutation = useDeleteWorkOrderMutation(onDeleted ?? onClose);
  const uploadMutation = useUploadWorkOrderPhotoMutation();
  const deletePhotoMutation = useDeleteWorkOrderPhotoMutation();

  const beforePhotos = photos.filter((p) => p.type === "BEFORE");
  const afterPhotos = photos.filter((p) => p.type === "AFTER");
  const plateRequired = Boolean(wo && wo.workStatus === "DONE" && wo.plateNumber);
  const photosLocked = Boolean(wo && wo.closingId !== null);
  const hasExistingBefore = Boolean(beforePhotos[0]) && !removeBefore;
  const showPaymentProof =
    watchedPaymentStatus === "LUNAS" ||
    hasExistingBefore ||
    Boolean(beforeFile);
  const isBusy =
    savingPhotos ||
    updateMutation.isPending ||
    deleteMutation.isPending ||
    uploadMutation.isPending ||
    deletePhotoMutation.isPending;

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
      title={wo ? woClientTitle(wo) : ""}
      description={wo?.plateNumber || undefined}
      footer={
        wo ? (
          <BottomSheetSubmit form="edit-wo-form" disabled={isBusy}>
            {isBusy ? "Menyimpan..." : "Simpan perubahan"}
          </BottomSheetSubmit>
        ) : undefined
      }
    >
      {wo && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <WorkStatusBadge status={wo.workStatus} />
            <PaymentStatusBadge status={wo.paymentStatus} />
            {canViewPrice && (
              <span className="ml-auto font-display text-lg font-bold tabular-nums text-foreground">
                {formatRupiah(wo.totalAmount ?? 0)}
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

          {(updateMutation.isError ||
            deleteMutation.isError ||
            uploadMutation.isError ||
            deletePhotoMutation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  updateMutation.error ??
                    deleteMutation.error ??
                    uploadMutation.error ??
                    deletePhotoMutation.error,
                  "Gagal menyimpan work order.",
                )}
              </AlertDescription>
            </Alert>
          )}

          <BottomSheetForm
            id="edit-wo-form"
            onSubmit={form.handleSubmit(async (v) => {
              const trimmedPlate = v.plateNumber?.trim() ?? "";
              if (plateRequired && !trimmedPlate) {
                form.setError("plateNumber", {
                  message: "Plat nomor wajib diisi",
                });
                return;
              }
              const hasAfter =
                Boolean(afterFile) || (Boolean(afterPhotos[0]) && !removeAfter);
              if (wo.workStatus === "DONE" && !hasAfter) {
                setAfterError("Foto after wajib diisi untuk pekerjaan selesai");
                return;
              }
              const hasProof =
                Boolean(beforeFile) ||
                (Boolean(beforePhotos[0]) && !removeBefore);
              if (v.paymentStatus === "LUNAS" && !canAssign && !hasProof) {
                setBeforeError(
                  "Foto bukti pembayaran wajib diisi saat status Lunas",
                );
                return;
              }
              setAfterError(null);
              setBeforeError(null);

              setSavingPhotos(true);
              try {
                if (beforeFile) {
                  await uploadMutation.mutateAsync({
                    id: wo.id,
                    type: "BEFORE",
                    file: beforeFile,
                  });
                } else if (removeBefore && beforePhotos[0]) {
                  await deletePhotoMutation.mutateAsync({
                    workOrderId: wo.id,
                    photoId: beforePhotos[0].id,
                  });
                }

                if (afterFile) {
                  await uploadMutation.mutateAsync({
                    id: wo.id,
                    type: "AFTER",
                    file: afterFile,
                  });
                } else if (removeAfter && afterPhotos[0]) {
                  await deletePhotoMutation.mutateAsync({
                    workOrderId: wo.id,
                    photoId: afterPhotos[0].id,
                  });
                }
              } catch {
                setSavingPhotos(false);
                return;
              }
              setSavingPhotos(false);

              updateMutation.mutate({
                id: wo.id,
                payload: {
                  plateNumber: trimmedPlate || null,
                  vehicleInfo: v.vehicleInfo?.trim()
                    ? v.vehicleInfo.trim()
                    : null,
                  description: v.description?.trim()
                    ? v.description.trim()
                    : null,
                  totalAmount:
                    canViewPrice && canEditPrice ? v.totalAmount : undefined,
                  paymentStatus:
                    (canStatusHutang || canStatusLunas) &&
                    v.paymentStatus !== wo.paymentStatus
                      ? v.paymentStatus
                      : undefined,
                },
              });
            })}
          >
            <FieldGroup className="gap-4">
              <FormField
                control={form.control}
                name="plateNumber"
                label="Plat nomor"
                required={plateRequired}
                placeholder="B 1234 ABC"
              />
              <FormField
                control={form.control}
                name="vehicleInfo"
                label="Info kendaraan"
                placeholder="Toyota Avansa 2015, hitam"
              />
              <FormField
                control={form.control}
                name="description"
                label="Deskripsi kerusakan"
                placeholder="Jarum speedometer mati"
              />
              {canViewPrice && (
                <FormField
                  control={form.control}
                  name="totalAmount"
                  label={
                    canEditPrice
                      ? "Harga"
                      : "Harga (hanya owner/admin dapat mengubah)"
                  }
                  renderInput={({ field, isInvalid, id }) => (
                    <CurrencyInput
                      id={id}
                      value={field.value}
                      onValueChange={(values) =>
                        field.onChange(values.floatValue)
                      }
                      onBlur={field.onBlur}
                      getInputRef={field.ref}
                      disabled={!canEditPrice}
                      aria-invalid={isInvalid}
                    />
                  )}
                />
              )}
              {wo.workStatus === "DONE" &&
                (canStatusHutang || canStatusLunas) && (
                  <FormField
                    control={form.control}
                    name="paymentStatus"
                    label="Status pembayaran"
                    description="Menandai Lunas otomatis mencatat transaksi masuk ke keuangan."
                    renderInput={({ field }) => (
                      <PaymentStatusInput
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        canHutang={canStatusHutang}
                        canLunas={canStatusLunas}
                      />
                    )}
                  />
                )}
            </FieldGroup>
          </BottomSheetForm>

          {/* Photos */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Foto</p>
            </div>
            <div className="space-y-3">
              {showPaymentProof && (
                <PhotoInput
                  label="Bukti pembayaran"
                  required={watchedPaymentStatus === "LUNAS" && !canAssign}
                  canRemove={!(watchedPaymentStatus === "LUNAS" && !canAssign)}
                  storageKey={removeBefore ? null : beforePhotos[0]?.storageKey}
                  file={beforeFile}
                  timestamp={formatPhotoTimestamp(beforePhotos[0]?.createdAt)}
                  disabled={photosLocked}
                  error={beforeError}
                  onFileChange={(f) => {
                    setBeforeFile(f);
                    if (f) {
                      setRemoveBefore(false);
                      setBeforeError(null);
                    }
                  }}
                  onRemove={() => {
                    if (beforeFile) setBeforeFile(null);
                    else if (beforePhotos[0]) setRemoveBefore(true);
                    setBeforeError(null);
                  }}
                />
              )}
              <PhotoInput
                label="Foto after"
                required={wo.workStatus === "DONE"}
                canRemove={wo.workStatus !== "DONE"}
                storageKey={removeAfter ? null : afterPhotos[0]?.storageKey}
                file={afterFile}
                timestamp={formatPhotoTimestamp(afterPhotos[0]?.createdAt)}
                disabled={photosLocked}
                error={afterError}
                onFileChange={(f) => {
                  setAfterFile(f);
                  if (f) {
                    setRemoveAfter(false);
                    setAfterError(null);
                  }
                }}
                onRemove={() => {
                  if (afterFile) setAfterFile(null);
                  else if (afterPhotos[0]) setRemoveAfter(true);
                  setAfterError(null);
                }}
              />
            </div>
          </div>

          {canDelete && (
            <div className="pt-1">
              {confirmDelete ? (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    disabled={isBusy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="flex-1"
                    disabled={isBusy}
                    onClick={() => deleteMutation.mutate(wo.id)}
                  >
                    {deleteMutation.isPending ? "Menghapus..." : "Ya, hapus"}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full text-destructive"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Hapus work order</span>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
