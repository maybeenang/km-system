import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, LockKeyhole } from "lucide-react";
import type { Branch } from "@/services/branch-service";
import {
  useClosingPreview,
  useClosings,
  useClosePeriod,
} from "@/hooks/use-closings";
import {
  formatDateTime,
  formatJakartaDate,
  formatMonth,
  formatRupiah,
} from "@/lib/format";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { SurfaceCard } from "@/components/ui/surface-card";
import { ClosingSummary } from "@/components/expenses/closing-summary";

const schema = z.object({
  branchId: z.coerce.number().int().positive("Pilih cabang"),
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pilih bulan"),
});
type Values = z.infer<typeof schema>;
function previousMonth() {
  const [year, month] = formatJakartaDate(new Date())
    .slice(0, 7)
    .split("-")
    .map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

export function ClosingsPanel({
  branchId,
  branches,
  onBranchChange,
}: {
  branchId?: number;
  branches: Branch[];
  onBranchChange: (id: number) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [confirming, setConfirming] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      branchId: branchId ?? (branches.length === 1 ? branches[0].id : 0),
      period: previousMonth(),
    },
  });
  useEffect(() => {
    form.setValue(
      "branchId",
      branchId ?? (branches.length === 1 ? branches[0].id : 0),
    );
  }, [branchId, branches.length, form]);
  const selectedBranch = form.watch("branchId");
  const period = form.watch("period");
  const preview = useClosingPreview(selectedBranch || undefined, period);
  const closings = useClosings(selectedBranch || undefined);
  const mutation = useClosePeriod(() => setConfirming(false));
  const summary = preview.data;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-2xl font-bold">Tutup buku bulanan</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pilih cabang dan bulan yang sudah berakhir untuk melihat ringkasan
          sebelum ditutup.
        </p>
      </div>
      <form
        onSubmit={form.handleSubmit(() => {
          if (
            !summary ||
            preview.isError ||
            preview.isFetching ||
            summary.isClosed ||
            summary.missingCompletionDate ||
            period > previousMonth()
          )
            return;
          mutation.reset();
          setConfirming(true);
        })}
        className="flex flex-col gap-4"
      >
        <SurfaceCard className="p-4">
          <FieldGroup>
            <FormField
              control={form.control}
              name="branchId"
              label="Cabang"
              required
              renderInput={({ field, isInvalid, id }) => (
                <NativeSelect
                  id={id}
                  value={field.value || ""}
                  onChange={(event) => {
                    const id = Number(event.target.value);
                    field.onChange(id);
                    onBranchChange(id);
                  }}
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
            <FormField
              control={form.control}
              name="period"
              label="Bulan"
              type="month"
              max={previousMonth()}
              required
            />
          </FieldGroup>
        </SurfaceCard>
        {preview.isFetching && selectedBranch > 0 && (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Memuat ringkasan periode...
          </p>
        )}
        {preview.isError && (
          <Alert variant="destructive">
            <AlertDescription>Gagal memuat ringkasan periode.</AlertDescription>
          </Alert>
        )}
        {Boolean(summary?.isClosed) && (
          <Alert>
            <AlertDescription>
              Periode ini sudah ditutup. Lihat ringkasannya pada riwayat.
            </AlertDescription>
          </Alert>
        )}
        {Boolean(summary?.missingCompletionDate) && (
          <Alert variant="destructive">
            <AlertDescription>
              Ada {summary?.missingCompletionDate} pekerjaan selesai tanpa
              tanggal selesai. Periode belum dapat ditutup.
            </AlertDescription>
          </Alert>
        )}
        {summary && !summary.isClosed && (
          <ClosingSummary
            totalJobs={summary.totalJobs}
            totalIncome={summary.totalIncome}
            totalExpense={summary.totalExpense}
            netProfit={summary.totalIncome - summary.totalExpense}
          />
        )}
        <p className="text-xs text-muted-foreground">
          Hanya bulan yang telah berakhir yang dapat ditutup. Pekerjaan dan
          transaksi dipilih berdasarkan tanggal Jakarta.
        </p>
        <Button
          type="submit"
          size="lg"
          disabled={
            !summary ||
            Boolean(summary.isClosed) ||
            Boolean(summary.missingCompletionDate) ||
            preview.isError ||
            preview.isFetching ||
            period > previousMonth()
          }
        >
          <LockKeyhole data-icon="inline-start" /> Tutup buku
        </Button>
      </form>
      <div className="mt-2">
        <h3 className="font-display text-2xl font-bold">Riwayat tutup buku</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Ringkasan periode yang sudah ditutup.
        </p>
      </div>
      {closings.isError ? (
        <Alert variant="destructive">
          <AlertDescription>Gagal memuat riwayat tutup buku.</AlertDescription>
        </Alert>
      ) : closings.isLoading ? (
        <p className="text-sm text-muted-foreground">Memuat riwayat...</p>
      ) : (closings.data?.pages.flatMap((page) => page.data).length ?? 0) ===
        0 ? (
        <SurfaceCard className="p-4 text-sm text-muted-foreground">
          Belum ada periode yang ditutup.
        </SurfaceCard>
      ) : (
        <SurfaceCard className="divide-y divide-border">
          {(closings.data?.pages.flatMap((page) => page.data) ?? []).map(
            (item) => (
              <button
                type="button"
                key={item.id}
                onClick={() =>
                  navigate(`/closings/${item.id}`, {
                    state: { from: location.pathname + location.search },
                  })
                }
                className="flex w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LockKeyhole className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">
                    {formatMonth(item.period)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {branches.find((branch) => branch.id === item.branchId)
                      ?.name ?? `Cabang #${item.branchId}`}{" "}
                    · {item.totalJobs} pekerjaan
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Ditutup {formatDateTime(item.closedAt)} WIB
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-lg font-semibold tabular-nums">
                    {formatRupiah(item.netProfit)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    kas bersih
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ),
          )}
        </SurfaceCard>
      )}
      {closings.hasNextPage && (
        <Button
          type="button"
          variant="outline"
          disabled={closings.isFetchingNextPage}
          onClick={() => closings.fetchNextPage()}
        >
          {closings.isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
        </Button>
      )}
      <BottomSheet
        open={confirming}
        onOpenChange={(open) => {
          if (!mutation.isPending) setConfirming(open);
        }}
        title="Konfirmasi tutup buku"
        description={`${formatMonth(period)} · ${branches.find((branch) => branch.id === selectedBranch)?.name ?? ""}`}
        footer={
          <Button
            type="button"
            size="lg"
            disabled={
              mutation.isPending ||
              preview.isFetching ||
              preview.isError ||
              !summary ||
              Boolean(summary.isClosed) ||
              Boolean(summary.missingCompletionDate)
            }
            onClick={() => {
              if (summary)
                mutation.mutate({
                  branchId: selectedBranch,
                  period,
                  expected: {
                    totalJobs: summary.totalJobs,
                    totalIncome: summary.totalIncome,
                    totalExpense: summary.totalExpense,
                  },
                });
            }}
          >
            {mutation.isPending ? "Menyimpan..." : "Konfirmasi tutup buku"}
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">
          Data bulan ini akan diarsipkan dan transaksi yang ditutup tidak dapat
          diubah.
        </p>
        {summary && (
          <div className="mt-4">
            <ClosingSummary
              totalJobs={summary.totalJobs}
              totalIncome={summary.totalIncome}
              totalExpense={summary.totalExpense}
              netProfit={summary.totalIncome - summary.totalExpense}
            />
          </div>
        )}
        {mutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menutup buku.")}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>
    </section>
  );
}
