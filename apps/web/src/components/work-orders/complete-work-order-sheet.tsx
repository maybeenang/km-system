import { formatPhotoTimestamp } from "@/lib/format";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2 } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import type { WorkOrderItem } from "@/services/work-order-service";
import { workOrderService } from "@/services/work-order-service";
import {
  useUpdateWorkOrderMutation,
  useUploadWorkOrderPhotoMutation,
  useWorkOrderPhotosQuery,
} from "@/hooks/use-work-orders";
import { useAuthStore } from "@/stores/auth-store";
import { getApiErrorMessage } from "@/lib/error";
import { formatRupiah } from "@/lib/format";
import { FieldGroup } from "@/components/ui/field";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormField } from "@/components/ui/form-field";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PhotoInput } from "@/components/work-orders/photo-input";
import { PaymentStatusInput } from "@/components/work-orders/payment-status-input";
import { woClientTitle } from "@/lib/format";

const completeWorkOrderSchema = z.object({
  plateNumber: z.string().trim().min(1, "Plat nomor wajib diisi"),
  vehicleInfo: z.string().optional(),
  description: z.string().optional(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]),
});

type CompleteWorkOrderForm = z.infer<typeof completeWorkOrderSchema>;

type CompleteWorkOrderSheetProps = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
};

/**
 * Completion flow for accepted work: uploads/removes staged photos, saves
 * fields, and marks the WO DONE (defaulting payment status to HUTANG).
 */
export function CompleteWorkOrderSheet({
  workOrder,
  onClose,
}: CompleteWorkOrderSheetProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAssign = hasPermission(PERMISSIONS.WO_ASSIGN);
  const canViewPrice = hasPermission(PERMISSIONS.WO_VIEW_PRICE);
  const canEditPrice = hasPermission(PERMISSIONS.WO_EDIT_PRICE);
  const canStatusHutang = hasPermission(PERMISSIONS.WO_STATUS_HUTANG);
  const canStatusLunas = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);

  // Keep the last non-null work order so the drawer stays mounted while closing.
  const [cachedWo, setCachedWo] = useState<WorkOrderItem | null>(workOrder);
  useEffect(() => {
    if (workOrder) setCachedWo(workOrder);
  }, [workOrder]);
  const wo = workOrder ?? cachedWo;

  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [removeBefore, setRemoveBefore] = useState(false);
  const [removeAfter, setRemoveAfter] = useState(false);
  const [afterError, setAfterError] = useState<string | null>(null);
  const [beforeError, setBeforeError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const updateMutation = useUpdateWorkOrderMutation(onClose);
  const uploadMutation = useUploadWorkOrderPhotoMutation();

  const form = useForm<CompleteWorkOrderForm>({
    resolver: zodResolver(completeWorkOrderSchema),
    defaultValues: {
      plateNumber: "",
      vehicleInfo: "",
      description: "",
      paymentStatus: "HUTANG",
    },
  });

  const watchedPaymentStatus = form.watch("paymentStatus");

  useEffect(() => {
    if (workOrder) {
      setBeforeFile(null);
      setAfterFile(null);
      setRemoveBefore(false);
      setRemoveAfter(false);
      setAfterError(null);
      setBeforeError(null);
      setUploading(false);
      updateMutation.reset();
      uploadMutation.reset();
      form.reset({
        plateNumber: workOrder.plateNumber ?? "",
        vehicleInfo: workOrder.vehicleInfo ?? "",
        description: workOrder.description ?? "",
        totalAmount: workOrder.totalAmount ?? 0,
        paymentStatus: "HUTANG",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workOrder]);

  useEffect(() => {
    if (watchedPaymentStatus !== "LUNAS") {
      setBeforeError(null);
    }
  }, [watchedPaymentStatus]);

  const { data: photos = [] } = useWorkOrderPhotosQuery(
    wo?.id,
    Boolean(workOrder),
  );
  const beforePhotos = photos.filter((p) => p.type === "BEFORE");
  const afterPhotos = photos.filter((p) => p.type === "AFTER");
  const hasAfterPhoto =
    Boolean(afterFile) || (afterPhotos.length > 0 && !removeAfter);
  const hasPaymentProof =
    Boolean(beforeFile) || (beforePhotos.length > 0 && !removeBefore);

  const onSubmit = form.handleSubmit(async (v) => {
    if (!wo) return;
    if (!hasAfterPhoto) {
      setAfterError("Foto after wajib untuk menyelesaikan pekerjaan");
      return;
    }
    if (v.paymentStatus === "LUNAS" && !canAssign && !hasPaymentProof) {
      setBeforeError("Foto bukti pembayaran wajib diisi saat status Lunas");
      return;
    }
    setAfterError(null);
    setBeforeError(null);
    setUploading(true);

    try {
      const tasks: Promise<unknown>[] = [];
      if (v.paymentStatus === "LUNAS" && beforeFile) {
        tasks.push(workOrderService.uploadPhoto(wo.id, "BEFORE", beforeFile));
      } else if (removeBefore && beforePhotos[0]) {
        tasks.push(workOrderService.deletePhoto(wo.id, beforePhotos[0].id));
      }
      if (afterFile) {
        tasks.push(workOrderService.uploadPhoto(wo.id, "AFTER", afterFile));
      } else if (removeAfter && afterPhotos[0]) {
        tasks.push(workOrderService.deletePhoto(wo.id, afterPhotos[0].id));
      }
      await Promise.all(tasks);
      updateMutation.mutate({
        id: wo.id,
        payload: {
          plateNumber: v.plateNumber.trim(),
          vehicleInfo: v.vehicleInfo?.trim() ? v.vehicleInfo.trim() : null,
          description: v.description?.trim() ? v.description.trim() : null,
          totalAmount:
            canViewPrice && canEditPrice && v.totalAmount !== undefined
              ? v.totalAmount
              : undefined,
          workStatus: "DONE",
          paymentStatus: v.paymentStatus,
        },
      });
    } catch {
      setAfterError("Gagal mengunggah foto. Coba lagi.");
    } finally {
      setUploading(false);
    }
  });

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Selesaikan pekerjaan"
      description={wo ? woClientTitle(wo) : undefined}
      footer={
        wo ? (
          <BottomSheetSubmit
            form="complete-wo-form"
            disabled={
              updateMutation.isPending || uploadMutation.isPending || uploading
            }
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {updateMutation.isPending || uploadMutation.isPending || uploading
                ? "Menyelesaikan..."
                : "Tandai selesai"}
            </span>
          </BottomSheetSubmit>
        ) : undefined
      }
    >
      {wo && (
        <BottomSheetForm id="complete-wo-form" onSubmit={onSubmit}>
          {(updateMutation.isError || uploadMutation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  updateMutation.error ?? uploadMutation.error,
                  "Gagal menyelesaikan pekerjaan.",
                )}
              </AlertDescription>
            </Alert>
          )}

          <FieldGroup className="gap-4">
            <FormField
              control={form.control}
              name="plateNumber"
              label="Plat nomor"
              required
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
                label="Harga"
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
            {(canStatusHutang || canStatusLunas) && (
              <FormField
                control={form.control}
                name="paymentStatus"
                label="Status pembayaran"
                description="Lunas mencatat pemasukan pada hari pekerjaan diselesaikan."
                renderInput={({ field }) => (
                  <PaymentStatusInput
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    canHutang
                    canLunas={canStatusLunas}
                    allowNa={canAssign}
                  />
                )}
              />
            )}
          </FieldGroup>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Foto</p>
            </div>
            <div className="space-y-3">
              <PhotoInput
                label="Foto after"
                required
                canRemove
                storageKey={removeAfter ? null : afterPhotos[0]?.storageKey}
                timestamp={formatPhotoTimestamp(afterPhotos[0]?.createdAt)}
                file={afterFile}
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
              {watchedPaymentStatus === "LUNAS" && (
                <PhotoInput
                  label="Bukti pembayaran"
                  required={!canAssign}
                  canRemove={canAssign || Boolean(beforeFile)}
                  storageKey={removeBefore ? null : beforePhotos[0]?.storageKey}
                  timestamp={formatPhotoTimestamp(beforePhotos[0]?.createdAt)}
                  file={beforeFile}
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
            </div>
          </div>
        </BottomSheetForm>
      )}
    </BottomSheet>
  );
}
