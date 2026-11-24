import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { WorkOrderItem } from "@/services/work-order-service";
import { useUpdateWorkOrderMutation } from "@/hooks/use-work-orders";
import { getApiErrorMessage } from "@/lib/error";
import { woClientTitle } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormField } from "@/components/ui/form-field";

const schema = z.object({
  price: z
    .string()
    .min(1, "Harga wajib diisi")
    .regex(/^\d+$/, "Harga harus berupa bilangan bulat")
    .refine(
      (value) => Number.isSafeInteger(Number(value)),
      "Harga terlalu besar",
    ),
});
type Values = z.infer<typeof schema>;

export function EditPriceSheet({
  workOrder,
  onClose,
}: {
  workOrder: WorkOrderItem | null;
  onClose: () => void;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { price: "" },
  });
  const mutation = useUpdateWorkOrderMutation(onClose);

  useEffect(() => {
    if (workOrder) {
      form.reset({ price: String(workOrder.totalAmount ?? 0) });
      mutation.reset();
    }
  }, [workOrder, form.reset]);

  return (
    <BottomSheet
      open={Boolean(workOrder)}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
      title="Ubah harga"
      description={workOrder ? woClientTitle(workOrder) : undefined}
      footer={
        <BottomSheetSubmit form="edit-price-form" disabled={mutation.isPending}>
          {mutation.isPending ? "Menyimpan..." : "Simpan harga"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="edit-price-form"
        onSubmit={form.handleSubmit(({ price }) => {
          if (workOrder)
            mutation.mutate({
              id: workOrder.id,
              payload: { totalAmount: Number(price) },
            });
        })}
      >
        <FormField
          control={form.control}
          name="price"
          label="Harga"
          required
          renderInput={({ field, isInvalid, id }) => (
            <CurrencyInput
              id={id}
              value={field.value}
              onValueChange={(values) => field.onChange(values.value)}
              onBlur={field.onBlur}
              getInputRef={field.ref}
              aria-invalid={isInvalid}
            />
          )}
        />
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal mengubah harga.")}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheetForm>
    </BottomSheet>
  );
}
