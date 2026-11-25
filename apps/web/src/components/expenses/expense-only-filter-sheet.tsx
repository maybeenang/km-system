import { useEffect, useState } from "react";
import { useSettingByKeyQuery } from "@/hooks/use-settings";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

type ExpenseOnlyFilterSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId?: number;
  startDate: string;
  endDate: string;
  category: string;
  onApply: (filters: {
    startDate: string;
    endDate: string;
    category: string;
  }) => void;
};

export function ExpenseOnlyFilterSheet({
  open,
  onOpenChange,
  branchId,
  startDate,
  endDate,
  category,
  onApply,
}: ExpenseOnlyFilterSheetProps) {
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [draftCategory, setDraftCategory] = useState(category);
  const { data: categoriesSetting } = useSettingByKeyQuery(
    "expense_categories",
    branchId,
    open && branchId !== undefined,
  );
  const categories = Array.isArray(categoriesSetting?.value)
    ? categoriesSetting.value.filter(
        (item): item is string => typeof item === "string",
      )
    : [];

  useEffect(() => {
    if (open) {
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setDraftCategory(category);
    }
  }, [open, startDate, endDate, category]);

  const validRange = !draftStart || !draftEnd || draftStart <= draftEnd;

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Filter pengeluaran"
      description="Pilih rentang tanggal dan kategori pengeluaran."
      footer={
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="flex-1"
            onClick={() => {
              setDraftStart("");
              setDraftEnd("");
              setDraftCategory("");
            }}
          >
            Reset
          </Button>
          <Button
            type="button"
            size="lg"
            className="flex-1"
            disabled={!validRange}
            onClick={() => {
              onApply({
                startDate: draftStart,
                endDate: draftEnd,
                category: draftCategory,
              });
              onOpenChange(false);
            }}
          >
            Terapkan
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="expense-only-filter-start">Dari tanggal</Label>
            <Input
              id="expense-only-filter-start"
              type="date"
              value={draftStart}
              onChange={(event) => setDraftStart(event.target.value)}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="expense-only-filter-end">Sampai tanggal</Label>
            <Input
              id="expense-only-filter-end"
              type="date"
              value={draftEnd}
              onChange={(event) => setDraftEnd(event.target.value)}
            />
          </div>
        </div>
        {!validRange && (
          <Alert variant="destructive">
            <AlertDescription>
              Tanggal awal harus sebelum atau sama dengan tanggal akhir.
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="expense-only-filter-category">Kategori</Label>
          <NativeSelect
            id="expense-only-filter-category"
            value={draftCategory}
            onChange={(event) => setDraftCategory(event.target.value)}
          >
            <NativeSelectOption value="">Semua kategori</NativeSelectOption>
            {categories.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {item}
              </NativeSelectOption>
            ))}
            {!categories.includes("Lainnya") && (
              <NativeSelectOption value="Lainnya">Lainnya</NativeSelectOption>
            )}
          </NativeSelect>
        </div>
      </div>
    </BottomSheet>
  );
}
