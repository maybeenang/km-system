import { useEffect, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { ClientSelect } from "@/components/clients/client-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export type ReceivableStatusFilter = "ALL" | "HUTANG" | "NA";

type ReceivablesFilterSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startDate: string;
  endDate: string;
  paymentStatus: ReceivableStatusFilter;
  clientId?: number;
  onApply: (filters: {
    startDate: string;
    endDate: string;
    paymentStatus: ReceivableStatusFilter;
    clientId?: number;
  }) => void;
};

export function ReceivablesFilterSheet({
  open,
  onOpenChange,
  startDate,
  endDate,
  paymentStatus,
  clientId,
  onApply,
}: ReceivablesFilterSheetProps) {
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [draftStatus, setDraftStatus] =
    useState<ReceivableStatusFilter>(paymentStatus);
  const [draftClientId, setDraftClientId] = useState<number | undefined>(
    clientId,
  );

  useEffect(() => {
    if (open) {
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setDraftStatus(paymentStatus);
      setDraftClientId(clientId);
    }
  }, [open, startDate, endDate, paymentStatus, clientId]);

  const validRange = !draftStart || !draftEnd || draftStart <= draftEnd;

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Filter piutang"
      description="Filter berdasarkan rentang tanggal, status pembayaran, atau client."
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
              setDraftStatus("ALL");
              setDraftClientId(undefined);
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
                paymentStatus: draftStatus,
                clientId: draftClientId,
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
            <Label htmlFor="receivable-filter-start">Dari tanggal</Label>
            <Input
              id="receivable-filter-start"
              type="date"
              value={draftStart}
              onChange={(event) => setDraftStart(event.target.value)}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="receivable-filter-end">Sampai tanggal</Label>
            <Input
              id="receivable-filter-end"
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
          <Label htmlFor="receivable-filter-status">Status pembayaran</Label>
          <NativeSelect
            id="receivable-filter-status"
            value={draftStatus}
            onChange={(event) =>
              setDraftStatus(event.target.value as ReceivableStatusFilter)
            }
          >
            <NativeSelectOption value="ALL">Semua</NativeSelectOption>
            <NativeSelectOption value="HUTANG">Hutang</NativeSelectOption>
            <NativeSelectOption value="NA">N/A</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="receivable-filter-client">Client</Label>
            {draftClientId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-auto px-2 py-0.5 text-xs"
                onClick={() => {
                  setDraftClientId(undefined);
                }}
              >
                Semua client
              </Button>
            )}
          </div>
          <ClientSelect
            id="receivable-filter-client"
            value={draftClientId}
            onChange={setDraftClientId}
            placeholder="Semua client..."
            menuPlacement="top"
            maxMenuHeight={160}
          />
        </div>
      </div>
    </BottomSheet>
  );
}
