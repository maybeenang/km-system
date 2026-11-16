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
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PhotoInput } from "@/components/work-orders/photo-input";
import { woClientTitle } from "@/components/work-orders/wo-title";

const completeWorkOrderSchema = z.object({
  plateNumber: z.string().min(1, "Plat nomor wajib diisi"),
  vehicleInfo: z.string().optional(),
  description: z.string().optional(),
  totalAmount: z.coerce.number().int().min(0).optional(),
});

type CompleteWorkOrderForm = z.infer<typeof completeWorkOrderSchema>;

type CompleteWorkOrderSheetProps = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
};

/**
 * Completion flow for accepted work: same inputs as the edit sheet (photos,
 * plate, vehicle, description, gated price) but WITHOUT a status picker —
 * submitting uploads new photos, saves the fields, and marks the WO DONE
 * (BE re-validates the required AFTER photo).
 */
export function CompleteWorkOrderSheet({
  workOrder,
  onClose,
}: CompleteWorkOrderSheetProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canViewPrice = hasPermission(PERMISSIONS.WO_VIEW_PRICE);
  const canEditPrice = hasPermission(PERMISSIONS.WO_EDIT_PRICE);

  // Keep the last non-null work order so the drawer stays mounted while closing.
  const [cachedWo, setCachedWo] = useState<WorkOrderItem | null>(workOrder);
  useEffect(() => {
    if (workOrder) setCachedWo(workOrder);
  }, [workOrder]);
  const wo = workOrder ?? cachedWo;

  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [afterError, setAfterError] = useState<string | null>(null);

  const updateMutation = useUpdateWorkOrderMutation(onClose);
  const uploadMutation = useUploadWorkOrderPhotoMutation();

  const form = useForm<CompleteWorkOrderForm>({
    resolver: zodResolver(completeWorkOrderSchema),
    defaultValues: { plateNumber: "", vehicleInfo: "", description: "" },
  });

  useEffect(() => {
    if (workOrder) {
      setBeforeFile(null);
      setAfterFile(null);
      setAfterError(null);
      updateMutation.reset();
      uploadMutation.reset();
      form.reset({
        plateNumber: workOrder.plateNumber,
        vehicleInfo: workOrder.vehicleInfo ?? "",
        description: workOrder.description ?? "",
        totalAmount: workOrder.totalAmount ?? 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workOrder]);

  const { data: photos = [] } = useWorkOrderPhotosQuery(wo?.id);
  const beforePhotos = photos.filter((p) => p.type === "BEFORE");
  const afterPhotos = photos.filter((p) => p.type === "AFTER");
  const hasAfterPhoto = afterPhotos.length > 0 || Boolean(afterFile);

  const onSubmit = form.handleSubmit((v) => {
    if (!wo) return;
    if (!hasAfterPhoto) {
      setAfterError("Foto after wajib untuk menyelesaikan pekerjaan");
      return;
    }
    setAfterError(null);

    // Upload newly picked photos first, then save fields + mark DONE.
    const tasks: Promise<unknown>[] = [];
    if (beforeFile) {
      tasks.push(workOrderService.uploadPhoto(wo.id, "BEFORE", beforeFile));
    }
    if (afterFile) {
      tasks.push(workOrderService.uploadPhoto(wo.id, "AFTER", afterFile));
    }

    Promise.all(tasks)
      .then(() => {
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
          },
        });
      })
      .catch(() => {
        setAfterError("Gagal mengunggah foto. Coba lagi.");
      });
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
          <Button
            type="submit"
            form="complete-wo-form"
            size="lg"
            className="w-full"
            disabled={updateMutation.isPending || uploadMutation.isPending}
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {updateMutation.isPending || uploadMutation.isPending
                ? "Menyelesaikan..."
                : "Tandai selesai"}
            </span>
          </Button>
        ) : undefined
      }
    >
      {wo && (
        <form
          id="complete-wo-form"
          onSubmit={onSubmit}
          className="space-y-4 pt-2"
        >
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
                type="number"
                min={0}
                inputMode="numeric"
                disabled={!canEditPrice}
              />
            )}
          </FieldGroup>

          {/* Photos: same tiles as the edit sheet */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Foto</p>
              {!hasAfterPhoto && (
                <p className="text-xs text-destructive">
                  Foto after wajib sebelum selesai
                </p>
              )}
            </div>
            <div className="space-y-3">
              <PhotoInput
                label="Foto before"
                storageKey={beforePhotos[0]?.storageKey}
                timestamp={beforePhotos[0]?.createdAt.slice(11, 16)}
                file={beforeFile}
                onFileChange={setBeforeFile}
              />
              <PhotoInput
                label="Foto after"
                required
                storageKey={afterPhotos[0]?.storageKey}
                timestamp={afterPhotos[0]?.createdAt.slice(11, 16)}
                file={afterFile}
                error={afterError}
                onFileChange={(f) => {
                  setAfterFile(f);
                  if (f) setAfterError(null);
                }}
              />
            </div>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
