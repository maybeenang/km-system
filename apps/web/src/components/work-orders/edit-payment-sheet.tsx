import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { PERMISSIONS } from "@bengkel/shared";
import type { WorkOrderItem } from "@/services/work-order-service";
import { useAuthStore } from "@/stores/auth-store";
import { useUpdateWorkOrderMutation } from "@/hooks/use-work-orders";
import { getApiErrorMessage } from "@/lib/error";
import { woClientTitle } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet, BottomSheetForm, BottomSheetSubmit } from "@/components/ui/bottom-sheet";
import { FormField } from "@/components/ui/form-field";
import { PaymentStatusInput } from "@/components/work-orders/payment-status-input";

const schema = z.object({ paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]) });
type Values = z.infer<typeof schema>;

export function EditPaymentSheet({ workOrder, onClose }: { workOrder: WorkOrderItem | null; onClose: () => void }) {
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { paymentStatus: "NA" } });
  const mutation = useUpdateWorkOrderMutation(onClose);
  useEffect(() => { if (workOrder) { form.reset({ paymentStatus: workOrder.paymentStatus }); mutation.reset(); } }, [workOrder, form.reset]);
  return <BottomSheet open={!!workOrder} onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }} title="Koreksi pembayaran" description={workOrder ? woClientTitle(workOrder) : undefined} footer={<BottomSheetSubmit form="edit-payment-form" disabled={mutation.isPending}>{mutation.isPending ? "Menyimpan..." : "Simpan status"}</BottomSheetSubmit>}>
    <BottomSheetForm id="edit-payment-form" onSubmit={form.handleSubmit(({ paymentStatus }) => { if (!workOrder) return; if (paymentStatus === workOrder.paymentStatus) { onClose(); return; } mutation.mutate({ id: workOrder.id, payload: { paymentStatus } }); })}>
      <FormField control={form.control} name="paymentStatus" label="Status pembayaran" description="Pembatalan lunas menghitung ulang pemasukan pada periode pembayaran yang masih terbuka." renderInput={({ field }) => <PaymentStatusInput value={field.value} onChange={field.onChange} onBlur={field.onBlur} canHutang={hasPermission(PERMISSIONS.WO_STATUS_HUTANG)} canLunas={hasPermission(PERMISSIONS.WO_STATUS_LUNAS)} />} />
      {mutation.isError && <Alert variant="destructive"><AlertDescription>{getApiErrorMessage(mutation.error, "Gagal mengubah pembayaran.")}</AlertDescription></Alert>}
    </BottomSheetForm>
  </BottomSheet>;
}
