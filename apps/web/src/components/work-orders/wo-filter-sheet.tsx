import { useEffect, useState } from "react";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { useBranchMembersQuery } from "@/hooks/use-clients";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { WorkOrderFilters } from "@/hooks/use-work-orders";

type WoFilterSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: WorkOrderFilters;
  onApply: (filters: WorkOrderFilters) => void;
};

const PAYMENT_OPTIONS = [
  { value: undefined, label: "Semua pembayaran" },
  { value: "NA" as const, label: "N/A" },
  { value: "HUTANG" as const, label: "Hutang" },
  { value: "LUNAS" as const, label: "Lunas" },
];

export function WoFilterSheet({
  open,
  onOpenChange,
  filters,
  onApply,
}: WoFilterSheetProps) {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAssign = hasPermission(PERMISSIONS.WO_ASSIGN);
  const isMultiBranch = (user?.branchIds.length ?? 0) > 1;

  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];

  const [branchId, setBranchId] = useState<number | undefined>(
    filters.branchId
  );
  const [assignedTo, setAssignedTo] = useState<number | undefined>(
    filters.assignedTo
  );
  const [paymentStatus, setPaymentStatus] = useState<
    "NA" | "HUTANG" | "LUNAS" | undefined
  >(filters.paymentStatus);
  const [startDate, setStartDate] = useState(filters.startDate ?? "");
  const [endDate, setEndDate] = useState(filters.endDate ?? "");

  const { data: members = [] } = useBranchMembersQuery(
    canAssign && branchId ? branchId : undefined
  );

  // Re-sync local state each time the sheet opens.
  useEffect(() => {
    if (open) {
      setBranchId(filters.branchId);
      setAssignedTo(filters.assignedTo);
      setPaymentStatus(filters.paymentStatus);
      setStartDate(filters.startDate ?? "");
      setEndDate(filters.endDate ?? "");
    }
  }, [open, filters]);

  const apply = () => {
    onApply({
      ...filters,
      branchId,
      assignedTo,
      paymentStatus,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    });
    onOpenChange(false);
  };

  const reset = () => {
    setBranchId(undefined);
    setAssignedTo(undefined);
    setPaymentStatus(undefined);
    setStartDate("");
    setEndDate("");
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Filter pekerjaan"
      description="Saring daftar pekerjaan"
    >
      <div className="space-y-4 pt-2">
        {/* Waktu */}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">Waktu</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label
                htmlFor="filter-start"
                className="text-xs font-medium text-muted-foreground"
              >
                Dari tanggal
              </label>
              <Input
                id="filter-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="filter-end"
                className="text-xs font-medium text-muted-foreground"
              >
                Sampai tanggal
              </label>
              <Input
                id="filter-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Cabang (hanya untuk multi-cabang) */}
        {isMultiBranch && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">Cabang</p>
            <NativeSelect
              id="filter-branch"
              value={branchId ? String(branchId) : ""}
              onChange={(e) => {
                setBranchId(
                  e.target.value ? Number(e.target.value) : undefined
                );
                setAssignedTo(undefined);
              }}
            >
              <option value="">Semua cabang</option>
              {branches.map((b) => (
                <NativeSelectOption key={b.id} value={String(b.id)}>
                  {b.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}

        {/* Karyawan (butuh wo-assign + cabang terpilih) */}
        {canAssign && branchId !== undefined && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">Karyawan</p>
            <NativeSelect
              id="filter-assigned"
              value={assignedTo ? String(assignedTo) : ""}
              onChange={(e) =>
                setAssignedTo(
                  e.target.value ? Number(e.target.value) : undefined
                )
              }
            >
              <option value="">Semua karyawan</option>
              {members.map((m) => (
                <NativeSelectOption key={m.id} value={String(m.id)}>
                  {m.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        )}

        {/* Status pembayaran */}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">
            Status pembayaran
          </p>
          <NativeSelect
            id="filter-payment"
            value={paymentStatus ?? ""}
            onChange={(e) =>
              setPaymentStatus(
                e.target.value
                  ? (e.target.value as "NA" | "HUTANG" | "LUNAS")
                  : undefined
              )
            }
          >
            {PAYMENT_OPTIONS.map((o) => (
              <NativeSelectOption key={o.label} value={o.value ?? ""}>
                {o.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        <div className={cn("flex gap-2 pt-1")}>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="flex-1"
            onClick={reset}
          >
            Reset
          </Button>
          <Button
            type="button"
            size="lg"
            className="flex-1"
            onClick={apply}
          >
            Terapkan
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
}
