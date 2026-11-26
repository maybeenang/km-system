import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import type { ExpenseDetail, ExpenseUpdateInput } from "@bengkel/shared";
import {
  useDeleteExpenseMutation,
  useDeleteExpenseReceiptMutation,
  useUpdateExpenseMutation,
  useUploadExpenseReceiptMutation,
} from "@/hooks/use-expenses";
import { useAllBranchesQuery } from "@/hooks/use-branches";
import { useSettingByKeyQuery } from "@/hooks/use-settings";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { PhotoInput } from "@/components/work-orders/photo-input";

const editExpenseSchema = z.object({
  branchId: z.coerce.number().int().positive("Cabang wajib dipilih"),
  title: z.string().trim().min(1, "Judul wajib diisi"),
  amount: z.coerce
    .number()
    .int("Nominal harus bilangan bulat")
    .positive("Nominal harus lebih dari 0"),
  category: z.string().optional(),
  transactionDate: z.string().date("Tanggal wajib diisi"),
  notes: z.string().optional(),
});

type EditExpenseForm = z.infer<typeof editExpenseSchema>;

type EditExpenseSheetProps = {
  expense: ExpenseDetail | null;
  onClose: () => void;
  onDeleted?: () => void;
};

export function EditExpenseSheet({
  expense,
  onClose,
  onDeleted,
}: EditExpenseSheetProps) {
  const [cached, setCached] = useState<ExpenseDetail | null>(expense);
  useEffect(() => {
    if (expense) setCached(expense);
  }, [expense]);
  const baseItem = expense ?? cached;

  const { data: branches = [] } = useAllBranchesQuery();
  const [savedUpdate, setSavedUpdate] = useState<ExpenseDetail | null>(null);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const item = savedUpdate ?? baseItem;

  const form = useForm<EditExpenseForm>({
    resolver: zodResolver(editExpenseSchema),
    defaultValues: {
      branchId: 0,
      title: "",
      amount: 0,
      category: "",
      transactionDate: "",
      notes: "",
    },
  });

  const selectedBranch = form.watch("branchId");
  const { data: categoriesSetting } = useSettingByKeyQuery(
    "expense_categories",
    selectedBranch || undefined,
    Boolean(expense) && item?.type === "EXPENSE" && Boolean(selectedBranch),
  );
  const rawCategories = Array.isArray(categoriesSetting?.value)
    ? categoriesSetting.value.filter(
        (entry): entry is string => typeof entry === "string",
      )
    : [];
  const categoryOptions = [...rawCategories];
  if (!categoryOptions.includes("Lainnya")) {
    categoryOptions.push("Lainnya");
  }
  if (item?.category && !categoryOptions.includes(item.category)) {
    categoryOptions.push(item.category);
  }

  const updateMutation = useUpdateExpenseMutation();
  const deleteMutation = useDeleteExpenseMutation(onDeleted ?? onClose);
  const uploadReceiptMutation = useUploadExpenseReceiptMutation();
  const deleteReceiptMutation = useDeleteExpenseReceiptMutation();

  useEffect(() => {
    if (expense) {
      setSavedUpdate(null);
      setNewFile(null);
      setRemoveReceipt(false);
      setConfirmDelete(false);
      setReceiptError(null);
      updateMutation.reset();
      deleteMutation.reset();
      uploadReceiptMutation.reset();
      deleteReceiptMutation.reset();
      form.reset({
        branchId: expense.branchId,
        title: expense.title,
        amount: expense.amount,
        category: expense.category ?? "",
        transactionDate: expense.transactionDate,
        notes: expense.notes ?? "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expense, form]);

  const isBusy =
    updateMutation.isPending ||
    deleteMutation.isPending ||
    uploadReceiptMutation.isPending ||
    deleteReceiptMutation.isPending;

  const isIncome = item?.type === "INCOME";
  const itemLabel = isIncome ? "pemasukan" : "pengeluaran";

  return (
    <BottomSheet
      open={Boolean(expense)}
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
      title={isIncome ? "Ubah pemasukan" : "Ubah pengeluaran"}
      description={item?.title}
      footer={
        item ? (
          <BottomSheetSubmit form="edit-expense-form" disabled={isBusy}>
            {isBusy ? "Menyimpan..." : "Simpan perubahan"}
          </BottomSheetSubmit>
        ) : undefined
      }
    >
      {item && (
        <div className="space-y-4">
          {updateMutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  updateMutation.error,
                  `Gagal memperbarui ${itemLabel}.`,
                )}
              </AlertDescription>
            </Alert>
          )}
          {deleteMutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  deleteMutation.error,
                  `Gagal menghapus ${itemLabel}.`,
                )}
              </AlertDescription>
            </Alert>
          )}
          {receiptError && (
            <Alert variant="destructive">
              <AlertDescription>{receiptError}</AlertDescription>
            </Alert>
          )}

          <BottomSheetForm
            id="edit-expense-form"
            onSubmit={form.handleSubmit(async (values) => {
              if (isBusy) return;
              setReceiptError(null);

              const payload: ExpenseUpdateInput = {};
              if (values.branchId !== item.branchId) {
                payload.branchId = values.branchId;
              }
              const trimmedTitle = values.title.trim();
              if (trimmedTitle !== item.title) {
                payload.title = trimmedTitle;
              }
              if (values.amount !== item.amount) {
                payload.amount = values.amount;
              }
              const nextNotes = values.notes?.trim()
                ? values.notes.trim()
                : null;
              if (nextNotes !== (item.notes ?? null)) {
                payload.notes = nextNotes;
              }
              if (item.type === "EXPENSE") {
                const nextCategory = values.category?.trim()
                  ? values.category.trim()
                  : null;
                if (nextCategory !== (item.category ?? null)) {
                  payload.category = nextCategory;
                }
              }
              if (values.transactionDate !== item.transactionDate) {
                payload.transactionDate = values.transactionDate;
              }

              const hasFieldChanges = Object.keys(payload).length > 0;
              const hasReceiptChanges =
                item.type === "EXPENSE" &&
                Boolean(newFile || (removeReceipt && item.receiptKey));

              if (!hasFieldChanges && !hasReceiptChanges) {
                onClose();
                return;
              }

              let dataUpdated = Boolean(savedUpdate);
              if (hasFieldChanges) {
                try {
                  const updated = await updateMutation.mutateAsync({
                    id: item.id,
                    payload,
                  });
                  setSavedUpdate(updated);
                  dataUpdated = true;
                } catch {
                  return;
                }
              }

              if (hasReceiptChanges) {
                try {
                  if (newFile) {
                    await uploadReceiptMutation.mutateAsync({
                      id: item.id,
                      photo: newFile,
                    });
                  } else if (removeReceipt && item.receiptKey) {
                    await deleteReceiptMutation.mutateAsync(item.id);
                  }
                } catch (error) {
                  const detail = getApiErrorMessage(
                    error,
                    "Gagal memperbarui foto struk.",
                  );
                  setReceiptError(
                    dataUpdated
                      ? `Perubahan data sudah tersimpan, tetapi foto struk gagal diperbarui (${detail}). Coba lagi.`
                      : detail,
                  );
                  return;
                }
              }

              onClose();
            })}
          >
            <FieldGroup className="gap-4">
              {branches.length > 1 && (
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
                          event.target.value
                            ? Number(event.target.value)
                            : undefined,
                        )
                      }
                      onBlur={field.onBlur}
                      aria-invalid={isInvalid}
                      disabled={isBusy}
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
                disabled={isBusy}
                placeholder={isIncome ? "Sumber pemasukan" : "Solder & timah"}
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
                    disabled={isBusy}
                    aria-invalid={isInvalid}
                    placeholder="Rp 85.000"
                  />
                )}
              />
              {item.type === "EXPENSE" && (
                <FormField
                  control={form.control}
                  name="category"
                  label="Kategori"
                  renderInput={({ field, isInvalid, id }) => (
                    <NativeSelect
                      id={id}
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      aria-invalid={isInvalid}
                      disabled={isBusy}
                    >
                      <NativeSelectOption value="">
                        Tanpa kategori
                      </NativeSelectOption>
                      {categoryOptions.map((category) => (
                        <NativeSelectOption key={category} value={category}>
                          {category}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                />
              )}
              <FormField
                control={form.control}
                name="transactionDate"
                label="Tanggal"
                type="date"
                required
                disabled={isBusy}
              />
              <FormField
                control={form.control}
                name="notes"
                label="Catatan"
                disabled={isBusy}
                placeholder="Opsional"
              />
            </FieldGroup>

            {item.type === "EXPENSE" && (
              <PhotoInput
                label="Foto struk (opsional)"
                storageKey={removeReceipt ? null : item.receiptKey}
                file={newFile}
                canRemove
                disabled={isBusy}
                onFileChange={(file) => {
                  setNewFile(file);
                  if (file) setRemoveReceipt(false);
                }}
                onRemove={() => {
                  if (newFile) setNewFile(null);
                  else if (item.receiptKey) setRemoveReceipt(true);
                }}
              />
            )}
          </BottomSheetForm>

          <div className="pt-1">
            {confirmDelete ? (
              <div className="space-y-2">
                <p className="text-xs text-destructive">
                  Hapus {itemLabel} ini secara permanen? Tindakan ini tidak
                  dapat dibatalkan.
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    disabled={isBusy}
                    onClick={() => setConfirmDelete(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="flex-1"
                    disabled={isBusy}
                    onClick={() => deleteMutation.mutate(item.id)}
                  >
                    {deleteMutation.isPending ? "Menghapus..." : "Ya, hapus"}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full text-destructive"
                disabled={isBusy}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" />
                <span>Hapus {itemLabel}</span>
              </Button>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
