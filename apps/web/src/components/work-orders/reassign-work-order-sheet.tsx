import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  reassignWorkOrderSchema,
  type ReassignWorkOrderInput,
} from "@bengkel/shared";
import { useBranchMembersQuery } from "@/hooks/use-clients";
import { useReassignWorkOrderMutation } from "@/hooks/use-work-orders";
import { getApiErrorMessage } from "@/lib/error";
import type { WorkOrderItem } from "@/services/work-order-service";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { FormField } from "@/components/ui/form-field";
import { AssigneeInput } from "@/components/work-orders/assignee-input";
import { woClientTitle } from "@/lib/format";

type Props = {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
  onSuccess?: () => void;
};

export function ReassignWorkOrderSheet({
  workOrder,
  onClose,
  onSuccess,
}: Props) {
  const form = useForm<ReassignWorkOrderInput>({
    resolver: zodResolver(reassignWorkOrderSchema),
    defaultValues: { assignedTo: 0 },
  });
  const {
    data: members = [],
    isLoading,
    isError,
  } = useBranchMembersQuery(workOrder?.branchId);
  const mutation = useReassignWorkOrderMutation(() => {
    onClose();
    onSuccess?.();
  });

  useEffect(() => {
    if (workOrder) {
      form.reset({ assignedTo: 0 });
      mutation.reset();
    }
  }, [workOrder?.id]);

  const candidates = members.filter(
    (member) => member.id !== workOrder?.assignedTo,
  );

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Tugaskan ulang"
      description={workOrder ? woClientTitle(workOrder) : undefined}
      footer={
        <BottomSheetSubmit
          form="reassign-wo-form"
          disabled={
            mutation.isPending ||
            isLoading ||
            isError ||
            candidates.length === 0
          }
        >
          {mutation.isPending ? "Menyimpan..." : "Tugaskan ulang"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="reassign-wo-form"
        onSubmit={form.handleSubmit((values) => {
          if (workOrder)
            mutation.mutate({
              id: workOrder.id,
              assignedTo: values.assignedTo,
            });
        })}
      >
        {workOrder?.rejectReason && (
          <Alert variant="destructive">
            <AlertDescription>
              Alasan penolakan: {workOrder.rejectReason}
            </AlertDescription>
          </Alert>
        )}
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(
                mutation.error,
                "Gagal menugaskan ulang pekerjaan.",
              )}
            </AlertDescription>
          </Alert>
        )}
        {isError && (
          <Alert variant="destructive">
            <AlertDescription>Gagal memuat karyawan cabang.</AlertDescription>
          </Alert>
        )}
        {!isLoading && !isError && candidates.length === 0 && (
          <Alert>
            <AlertDescription>
              Tidak ada karyawan aktif lain di cabang pekerjaan.
            </AlertDescription>
          </Alert>
        )}
        <FormField
          control={form.control}
          name="assignedTo"
          label="Tugaskan ke"
          required
          renderInput={({ field, isInvalid }) => (
            <AssigneeInput
              members={candidates}
              value={field.value ? String(field.value) : ""}
              onBlur={field.onBlur}
              invalid={isInvalid}
              onChange={(value) => field.onChange(Number(value))}
              disabled={isLoading || isError || candidates.length === 0}
              emptyMessage={
                isLoading
                  ? "Memuat karyawan..."
                  : isError
                    ? "Data karyawan belum tersedia."
                    : undefined
              }
            />
          )}
        />
      </BottomSheetForm>
    </BottomSheet>
  );
}
