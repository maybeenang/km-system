import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { WorkOrderItem } from "@/services/work-order-service";
import { useRejectWorkOrderMutation } from "@/hooks/use-work-orders";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet, BottomSheetForm } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";

const rejectSchema = z.object({
  reason: z.string().min(1, "Alasan penolakan wajib diisi"),
});

type RejectForm = z.infer<typeof rejectSchema>;

type RejectWorkOrderSheetProps = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
};

export function RejectWorkOrderSheet({
  workOrder,
  onClose,
}: RejectWorkOrderSheetProps) {
  // Keep the drawer mounted so open/close animations run.
  const [cachedWo, setCachedWo] = useState<WorkOrderItem | null>(workOrder);
  useEffect(() => {
    if (workOrder) setCachedWo(workOrder);
  }, [workOrder]);
  const wo = workOrder ?? cachedWo;

  const form = useForm<RejectForm>({
    resolver: zodResolver(rejectSchema),
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (workOrder) form.reset({ reason: "" });
  }, [workOrder, form]);

  const mutation = useRejectWorkOrderMutation(onClose);

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Tolak tugas"
      description={
        wo
          ? wo.plateNumber
            ? `WO #${wo.id} — ${wo.plateNumber}`
            : `WO #${wo.id}`
          : undefined
      }
      footer={
        <Button
          type="submit"
          form="reject-wo-form"
          variant="destructive"
          size="lg"
          className="w-full"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menolak..." : "Kirim penolakan"}
        </Button>
      }
    >
      <BottomSheetForm
        id="reject-wo-form"
        onSubmit={form.handleSubmit((v) => {
          if (!wo) return;
          mutation.mutate({ id: wo.id, reason: v.reason.trim() });
        })}
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menolak tugas.")}
            </AlertDescription>
          </Alert>
        )}

        <FormField
          control={form.control}
          name="reason"
          label="Alasan penolakan"
          required
          placeholder="Sedang menangani pekerjaan lain"
        />
      </BottomSheetForm>
    </BottomSheet>
  );
}
