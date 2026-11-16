import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import type { WorkOrderItem } from "@/services/work-order-service";
import {
  useDeleteWorkOrderMutation,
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
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  PaymentStatusBadge,
  WorkStatusBadge,
} from "@/components/work-orders/wo-badges";
import { PhotoInput } from "@/components/work-orders/photo-input";
import { woClientTitle } from "@/components/work-orders/wo-title";

const editWorkOrderSchema = z.object({
  plateNumber: z.string().min(1, "Plat nomor wajib diisi"),
  vehicleInfo: z.string().optional(),
  description: z.string().optional(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  workStatus: z.enum(["ASSIGNED", "DOING", "REJECTED", "DONE"]),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]),
});

type EditWorkOrderForm = z.infer<typeof editWorkOrderSchema>;

type EditWorkOrderSheetProps = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
};

export function EditWorkOrderSheet({
  workOrder,
  onClose,
}: EditWorkOrderSheetProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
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

  const form = useForm<EditWorkOrderForm>({
    resolver: zodResolver(editWorkOrderSchema),
    defaultValues: {
      plateNumber: "",
      vehicleInfo: "",
      description: "",
      workStatus: "ASSIGNED",
      paymentStatus: "NA",
    },
  });

  useEffect(() => {
    if (workOrder) {
      setConfirmDelete(false);
      form.reset({
        plateNumber: workOrder.plateNumber,
        vehicleInfo: workOrder.vehicleInfo ?? "",
        description: workOrder.description ?? "",
        totalAmount: workOrder.totalAmount ?? 0,
        workStatus:
          workOrder.workStatus === "PENDING"
            ? "ASSIGNED"
            : workOrder.workStatus,
        paymentStatus: workOrder.paymentStatus,
      });
    }
  }, [workOrder, form]);

  const { data: photos = [] } = useWorkOrderPhotosQuery(wo?.id);

  const updateMutation = useUpdateWorkOrderMutation(onClose);
  const deleteMutation = useDeleteWorkOrderMutation(onClose);
  const uploadMutation = useUploadWorkOrderPhotoMutation();

  const paymentOptions = [
    { value: "NA" as const, label: "N/A" },
    ...(canStatusHutang ? [{ value: "HUTANG" as const, label: "Hutang" }] : []),
    ...(canStatusLunas ? [{ value: "LUNAS" as const, label: "Lunas" }] : []),
  ];
  if (!paymentOptions.some((o) => o.value === form.watch("paymentStatus"))) {
    // current value not selectable anymore; keep it visible so the form stays valid
    paymentOptions.push({
      value: form.watch("paymentStatus") as "NA" | "HUTANG" | "LUNAS",
      label: form.watch("paymentStatus"),
    });
  }

  const beforePhotos = photos.filter((p) => p.type === "BEFORE");
  const afterPhotos = photos.filter((p) => p.type === "AFTER");

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={wo ? woClientTitle(wo) : ""}
      description={wo?.plateNumber || undefined}
    >
      {wo && (
        <div className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <WorkStatusBadge status={wo.workStatus} />
            <PaymentStatusBadge status={wo.paymentStatus} />
            {canViewPrice && (
              <span className="ml-auto text-sm font-extrabold text-foreground">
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
            uploadMutation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  updateMutation.error ??
                    deleteMutation.error ??
                    uploadMutation.error,
                  "Gagal menyimpan work order.",
                )}
              </AlertDescription>
            </Alert>
          )}

          <form
            onSubmit={form.handleSubmit((v) =>
              updateMutation.mutate({
                id: wo.id,
                payload: {
                  plateNumber: v.plateNumber.trim(),
                  vehicleInfo: v.vehicleInfo?.trim()
                    ? v.vehicleInfo.trim()
                    : null,
                  description: v.description?.trim()
                    ? v.description.trim()
                    : null,
                  totalAmount:
                    canViewPrice && canEditPrice ? v.totalAmount : undefined,
                  // DONE is final: no status change after completion.
                  workStatus:
                    wo.workStatus === "DONE" ? undefined : v.workStatus,
                  paymentStatus:
                    canStatusHutang || canStatusLunas
                      ? v.paymentStatus
                      : undefined,
                },
              }),
            )}
            className="space-y-4"
          >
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
                  label={
                    canEditPrice
                      ? "Harga"
                      : "Harga (hanya owner/admin dapat mengubah)"
                  }
                  type="number"
                  min={0}
                  inputMode="numeric"
                  disabled={!canEditPrice}
                />
              )}
              {wo.workStatus !== "DONE" && (
                <FormField
                  control={form.control}
                  name="workStatus"
                  label="Status pekerjaan"
                  description={
                    wo.afterPhotoCount === 0
                      ? "Foto after wajib sebelum status Selesai."
                      : undefined
                  }
                  renderInput={({ field, id }) => (
                    <NativeSelect
                      id={id}
                      value={field.value}
                      onChange={(e) => field.onChange(e.target.value)}
                    >
                      <NativeSelectOption value="ASSIGNED">
                        Ditugaskan
                      </NativeSelectOption>
                      <NativeSelectOption value="DOING">
                        Dikerjakan
                      </NativeSelectOption>
                      <NativeSelectOption value="DONE">
                        Selesai
                      </NativeSelectOption>
                      <NativeSelectOption value="REJECTED">
                        Ditolak
                      </NativeSelectOption>
                    </NativeSelect>
                  )}
                />
              )}
              {(canStatusHutang || canStatusLunas) && (
                <FormField
                  control={form.control}
                  name="paymentStatus"
                  label="Status pembayaran"
                  description="Menandai Lunas otomatis mencatat transaksi masuk ke keuangan."
                  renderInput={({ field, id }) => (
                    <NativeSelect
                      id={id}
                      value={field.value}
                      onChange={(e) => field.onChange(e.target.value)}
                    >
                      {paymentOptions.map((o) => (
                        <NativeSelectOption key={o.value} value={o.value}>
                          {o.label}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                />
              )}
            </FieldGroup>
          </form>

          {/* Photos */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Foto</p>
              {wo.afterPhotoCount === 0 && (
                <p className="text-xs text-destructive">
                  Foto after wajib sebelum selesai
                </p>
              )}
            </div>
            <div className="space-y-3">
              <div className="space-y-2">
                <PhotoInput
                  label="Foto before"
                  storageKey={beforePhotos[0]?.storageKey}
                  timestamp={beforePhotos[0]?.createdAt.slice(11, 16)}
                  disabled={wo.workStatus === "DONE"}
                  onFileChange={(f) => {
                    if (!f) return;
                    uploadMutation.mutate({
                      id: wo.id,
                      type: "BEFORE",
                      file: f,
                    });
                  }}
                />
              </div>
              <div className="space-y-2">
                <PhotoInput
                  label="Foto after"
                  required
                  storageKey={afterPhotos[0]?.storageKey}
                  timestamp={afterPhotos[0]?.createdAt.slice(11, 16)}
                  disabled={wo.workStatus === "DONE"}
                  onFileChange={(f) => {
                    if (!f) return;
                    uploadMutation.mutate({
                      id: wo.id,
                      type: "AFTER",
                      file: f,
                    });
                  }}
                />
              </div>
            </div>
          </div>

          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={
              updateMutation.isPending ||
              deleteMutation.isPending ||
              uploadMutation.isPending
            }
            onClick={form.handleSubmit((v) => {
              updateMutation.mutate({
                id: wo.id,
                payload: {
                  plateNumber: v.plateNumber.trim(),
                  vehicleInfo: v.vehicleInfo?.trim()
                    ? v.vehicleInfo.trim()
                    : null,
                  description: v.description?.trim()
                    ? v.description.trim()
                    : null,
                  totalAmount:
                    canViewPrice && canEditPrice ? v.totalAmount : undefined,
                  // DONE is final: no status change after completion.
                  workStatus:
                    wo.workStatus === "DONE" ? undefined : v.workStatus,
                  paymentStatus:
                    canStatusHutang || canStatusLunas
                      ? v.paymentStatus
                      : undefined,
                },
              });
            })}
          >
            {updateMutation.isPending ? "Menyimpan..." : "Simpan perubahan"}
          </Button>

          {canDelete && (
            <div className="pt-1">
              {confirmDelete ? (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    disabled={deleteMutation.isPending}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="flex-1"
                    disabled={deleteMutation.isPending}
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
