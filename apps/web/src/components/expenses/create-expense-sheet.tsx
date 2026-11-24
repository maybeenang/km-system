import { formatJakartaDate } from "@/lib/format";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateExpenseMutation } from "@/hooks/use-expenses";
import { useAllBranchesQuery } from "@/hooks/use-branches";
import { useSettingByKeyQuery } from "@/hooks/use-settings";
import { expenseService } from "@/services/expense-service";
import { compressImage } from "@/lib/image";
import { getApiErrorMessage } from "@/lib/error";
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
  category: z.string().min(1, "Kategori wajib dipilih"),
  transactionDate: z.string().date("Tanggal wajib diisi"),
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
  const queryClient = useQueryClient();
  const { data: branches = [] } = useAllBranchesQuery();
  const singleBranchId = branches.length === 1 ? branches[0].id : undefined;
  const [receipt, setReceipt] = useState<File | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const form = useForm<CreateExpenseForm>({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: { title: "", notes: "", category: "", transactionDate: "" },
  });
  const selectedBranch = form.watch("branchId");
  const { data: categoriesSetting } = useSettingByKeyQuery(
    "expense_categories",
    selectedBranch || undefined,
    open && !!selectedBranch,
  );
  const categories = Array.isArray(categoriesSetting?.value)
    ? categoriesSetting.value.filter(
        (item): item is string => typeof item === "string",
      )
    : [];

  useEffect(() => {
    if (open) {
      const initialBranch = defaultBranchId ?? singleBranchId;
      form.reset({
        branchId: initialBranch,
        title: "",
        notes: "",
        category: "",
        transactionDate: formatJakartaDate(new Date()),
      });
      setReceipt(null);
      setSavedId(null);
      setUploadError(null);
    }
  }, [open, form, defaultBranchId, singleBranchId]);

  const mutation = useCreateExpenseMutation();

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Catat pengeluaran"
      description="Tambah catatan kas keluar cabang"
      footer={
        <BottomSheetSubmit
          form="create-expense-form"
          disabled={mutation.isPending || uploading}
        >
          {mutation.isPending || uploading
            ? "Menyimpan..."
            : savedId
              ? "Coba unggah struk lagi"
              : "Simpan pengeluaran"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="create-expense-form"
        onSubmit={form.handleSubmit(async (v) => {
          let id = savedId;
          if (!id) {
            try {
              const created = await mutation.mutateAsync({
                branchId: v.branchId,
                type: "EXPENSE",
                title: v.title,
                amount: v.amount,
                notes: v.notes?.trim() ? v.notes.trim() : null,
                category: v.category,
                transactionDate: v.transactionDate,
              });
              id = created.id;
              setSavedId(id);
            } catch {
              return;
            }
          }
          if (receipt) {
            setUploading(true);
            try {
              await expenseService.uploadReceipt(
                id,
                await compressImage(receipt),
              );
            } catch {
              setUploadError(
                "Pengeluaran sudah tersimpan, tetapi struk gagal diunggah. Coba lagi.",
              );
              setUploading(false);
              return;
            }
            setUploading(false);
            await queryClient.invalidateQueries({ queryKey: ["expenses"] });
          }
          onOpenChange(false);
        })}
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(
                mutation.error,
                "Gagal mencatat pengeluaran.",
              )}
            </AlertDescription>
          </Alert>
        )}
        {uploadError && (
          <Alert variant="destructive">
            <AlertDescription>{uploadError}</AlertDescription>
          </Alert>
        )}

        <fieldset disabled={Boolean(savedId)}>
          <FieldGroup className="gap-4">
            {!defaultBranchId && branches.length > 1 && (
              <FormField
                control={form.control}
                name="branchId"
                label="Cabang"
                required
                renderInput={({ field, isInvalid, id }) => (
                  <NativeSelect
                    id={id}
                    value={field.value ?? ""}
                    onChange={(event) =>
                      field.onChange(
                        event.target.value ? Number(event.target.value) : undefined,
                      )
                    }
                    onBlur={field.onBlur}
                    aria-invalid={isInvalid}
                    disabled={Boolean(savedId)}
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
              placeholder="Solder & timah"
            />
            <FormField
              control={form.control}
              name="amount"
              label="Nominal (Rp)"
              required
              renderInput={({ field, isInvalid, id }) => (
                <CurrencyInput
                  id={id}
                  value={field.value}
                  onValueChange={(values) =>
                    field.onChange(values.floatValue ?? "")
                  }
                  onBlur={field.onBlur}
                  getInputRef={field.ref}
                  disabled={Boolean(savedId)}
                  aria-invalid={isInvalid}
                  placeholder="Rp 85.000"
                />
              )}
            />
            <FormField
              control={form.control}
              name="category"
              label="Kategori"
              required
              renderInput={({ field, isInvalid, id }) => (
                <NativeSelect
                  id={id}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  aria-invalid={isInvalid}
                  disabled={Boolean(savedId)}
                >
                  <NativeSelectOption value="" disabled>
                    Pilih kategori
                  </NativeSelectOption>
                  {categories.map((category) => (
                    <NativeSelectOption key={category} value={category}>
                      {category}
                    </NativeSelectOption>
                  ))}
                  {!categories.includes("Lainnya") && (
                    <NativeSelectOption value="Lainnya">
                      Lainnya
                    </NativeSelectOption>
                  )}
                </NativeSelect>
              )}
            />
            <FormField
              control={form.control}
              name="transactionDate"
              label="Tanggal"
              type="date"
              required
              disabled={Boolean(savedId)}
            />
            <FormField
              control={form.control}
              name="notes"
              label="Catatan"
              placeholder="Opsional"
            />
          </FieldGroup>
        </fieldset>
        <PhotoInput
          label="Foto struk (opsional)"
          file={receipt}
          onFileChange={setReceipt}
        />
      </BottomSheetForm>
    </BottomSheet>
  );
}
