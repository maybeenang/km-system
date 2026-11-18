import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export type FinanceTypeFilter = "ALL" | "INCOME" | "EXPENSE";

type FinanceFilterSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startDate: string;
  endDate: string;
  type: FinanceTypeFilter;
  canViewList: boolean;
  onApply: (filters: {
    startDate: string;
    endDate: string;
    type: FinanceTypeFilter;
  }) => void;
};

export function FinanceFilterSheet({
  open,
  onOpenChange,
  startDate,
  endDate,
  type,
  canViewList,
  onApply,
}: FinanceFilterSheetProps) {
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [draftType, setDraftType] = useState(type);

  useEffect(() => {
    if (open) {
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setDraftType(type);
    }
  }, [open, startDate, endDate, type]);

  const validRange = !draftStart || !draftEnd || draftStart <= draftEnd;

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Filter transaksi"
      description="Pilih rentang tanggal dan jenis transaksi."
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
              setDraftType("ALL");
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
                type: draftType,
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
            <Label htmlFor="finance-filter-start">Dari tanggal</Label>
            <Input
              id="finance-filter-start"
              type="date"
              value={draftStart}
              onChange={(event) => setDraftStart(event.target.value)}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="finance-filter-end">Sampai tanggal</Label>
            <Input
              id="finance-filter-end"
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
        {canViewList && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="finance-filter-type">Jenis transaksi</Label>
            <NativeSelect
              id="finance-filter-type"
              value={draftType}
              onChange={(event) =>
                setDraftType(event.target.value as FinanceTypeFilter)
              }
            >
              <NativeSelectOption value="ALL">Semua</NativeSelectOption>
              <NativeSelectOption value="INCOME">Pemasukan</NativeSelectOption>
              <NativeSelectOption value="EXPENSE">
                Pengeluaran
              </NativeSelectOption>
            </NativeSelect>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
