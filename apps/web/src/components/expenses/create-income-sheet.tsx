import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useCreateExpenseMutation } from "@/hooks/use-expenses";
import { getApiErrorMessage } from "@/lib/error";
import { formatJakartaDate } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

const incomeSchema = z.object({
  branchId: z.coerce.number().int().positive("Cabang wajib dipilih"),
  title: z.string().trim().min(1, "Judul wajib diisi"),
  amount: z.coerce
    .number()
    .int("Nominal harus bilangan bulat")
    .positive("Nominal harus lebih dari 0"),
  transactionDate: z.string().date("Tanggal wajib diisi"),
  notes: z.string().optional(),
});

type IncomeForm = z.infer<typeof incomeSchema>;

type CreateIncomeSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultBranchId?: number;
};

export function CreateIncomeSheet({
  open,
  onOpenChange,
  defaultBranchId,
}: CreateIncomeSheetProps) {
  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((page) => page.data) ?? [];
  const singleBranchId = branches.length === 1 ? branches[0].id : undefined;
  const form = useForm<IncomeForm>({
    resolver: zodResolver(incomeSchema),
    defaultValues: { title: "", notes: "", transactionDate: "" },
  });
  const mutation = useCreateExpenseMutation(() => onOpenChange(false));

  useEffect(() => {
    if (open) {
      form.reset({
        title: "",
        notes: "",
        transactionDate: formatJakartaDate(new Date()),
        ...((singleBranchId ?? defaultBranchId)
          ? { branchId: singleBranchId ?? defaultBranchId }
          : {}),
      });
    }
  }, [open, form, singleBranchId, defaultBranchId]);

  return (
    <BottomSheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && mutation.isPending) return;
        if (!nextOpen) mutation.reset();
        onOpenChange(nextOpen);
      }}
      title="Catat pemasukan"
      description="Tambah pemasukan di luar pekerjaan"
      footer={
        <BottomSheetSubmit
          form="create-income-form"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan pemasukan"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="create-income-form"
        onSubmit={form.handleSubmit((values) => {
          if (mutation.isPending) return;
          mutation.mutate({
            branchId: values.branchId,
            type: "INCOME",
            title: values.title,
            amount: values.amount,
            transactionDate: values.transactionDate,
            notes: values.notes?.trim() || null,
          });
        })}
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal mencatat pemasukan.")}
            </AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-4">
          {!singleBranchId && (
            <FormField
              control={form.control}
              name="branchId"
              label="Cabang"
              required
              renderInput={({ field, isInvalid, id }) => (
                <NativeSelect
                  id={id}
                  value={field.value ? String(field.value) : ""}
                  onChange={(event) =>
                    field.onChange(Number(event.target.value))
                  }
                  onBlur={field.onBlur}
                  aria-invalid={isInvalid}
                >
                  <NativeSelectOption value="" disabled>
                    Pilih cabang
                  </NativeSelectOption>
                  {branches.map((branch) => (
                    <NativeSelectOption key={branch.id} value={branch.id}>
                      {branch.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
            />
          )}
          <FormField
            control={form.control}
            name="title"
            label="Judul"
            required
            placeholder="Sumber pemasukan"
          />
          <FormField
            control={form.control}
            name="amount"
            label="Nominal (Rp)"
            required
            type="number"
            min={1}
            inputMode="numeric"
            placeholder="150000"
          />
          <FormField
            control={form.control}
            name="transactionDate"
            label="Tanggal"
            required
            type="date"
          />
          <FormField
            control={form.control}
            name="notes"
            label="Catatan"
            placeholder="Opsional"
          />
        </FieldGroup>
      </BottomSheetForm>
    </BottomSheet>
  );
}
