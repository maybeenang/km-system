import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useCreateExpenseMutation } from "@/hooks/use-expenses";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

const createExpenseSchema = z.object({
  branchId: z.coerce.number().int().positive("Cabang wajib dipilih"),
  title: z.string().trim().min(1, "Judul wajib diisi"),
  amount: z.coerce
    .number()
    .int("Nominal harus bilangan bulat")
    .positive("Nominal harus lebih dari 0"),
  notes: z.string().optional(),
});

type CreateExpenseForm = z.infer<typeof createExpenseSchema>;

type CreateExpenseSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Branch pre-selected from the page filter (if any). */
  defaultBranchId?: number;
};

export function CreateExpenseSheet({
  open,
  onOpenChange,
  defaultBranchId,
}: CreateExpenseSheetProps) {
  const user = useAuthStore((s) => s.user);
  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];

  const singleBranchId =
    branches.length === 1
      ? branches[0].id
      : user && user.branchIds.length === 1
        ? user.branchIds[0]
        : undefined;

  const form = useForm<CreateExpenseForm>({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: { title: "", notes: "" },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        title: "",
        notes: "",
        ...(singleBranchId ?? defaultBranchId
          ? { branchId: singleBranchId ?? defaultBranchId }
          : {}),
      });
    }
  }, [open, form, singleBranchId, defaultBranchId]);

  const mutation = useCreateExpenseMutation(() => onOpenChange(false));

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Catat pengeluaran"
      description="Tambah catatan kas keluar cabang"
      footer={
        <Button
          type="submit"
          form="create-expense-form"
          size="lg"
          className="w-full"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan pengeluaran"}
        </Button>
      }
    >
      <form
        id="create-expense-form"
        onSubmit={form.handleSubmit((v) =>
          mutation.mutate({
            branchId: v.branchId,
            type: "EXPENSE",
            title: v.title,
            amount: v.amount,
            notes: v.notes?.trim() ? v.notes.trim() : null,
          }),
        )}
        className="space-y-4 pt-2"
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal mencatat pengeluaran.")}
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
                  aria-invalid={isInvalid}
                  onChange={(e) => field.onChange(Number(e.target.value))}
                >
                  <option value="" disabled>
                    Pilih cabang
                  </option>
                  {branches.map((b) => (
                    <NativeSelectOption key={b.id} value={String(b.id)}>
                      {b.name}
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
            placeholder="Solder & timah"
          />
          <FormField
            control={form.control}
            name="amount"
            label="Nominal (Rp)"
            required
            type="number"
            min={1}
            inputMode="numeric"
            placeholder="85000"
          />
          <FormField
            control={form.control}
            name="notes"
            label="Catatan"
            placeholder="Opsional"
          />
        </FieldGroup>
      </form>
    </BottomSheet>
  );
}
