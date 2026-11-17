import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { Branch } from "@/services/branch-service";
import type { Closing } from "@/services/closing-service";
import {
  useClosingPreview,
  useClosings,
  useClosePeriod,
} from "@/hooks/use-closings";
import { formatJakartaDate, formatRupiah } from "@/lib/format";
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
  const [confirming, setConfirming] = useState(false);
  const [selectedClosing, setSelectedClosing] = useState<Closing | null>(null);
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
      <h2 className="text-base font-bold">Tutup buku bulanan</h2>
      <form
        onSubmit={form.handleSubmit(() => {
          mutation.reset();
          setConfirming(true);
        })}
        className="flex flex-col gap-4"
      >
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
        {summary && (
          <SurfaceCard className="flex flex-col gap-3 p-4 text-sm">
            <p>
              Pekerjaan selesai: <strong>{summary.totalJobs}</strong>
            </p>
            <p>
              Pemasukan: <strong>{formatRupiah(summary.totalIncome)}</strong>
            </p>
            <p>
              Pengeluaran: <strong>{formatRupiah(summary.totalExpense)}</strong>
            </p>
            <p>
              Kas bersih:{" "}
              <strong>
                {formatRupiah(summary.totalIncome - summary.totalExpense)}
              </strong>
            </p>
          </SurfaceCard>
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
            preview.isFetching ||
            period > previousMonth()
          }
        >
          Tutup buku
        </Button>
      </form>
      <h3 className="text-base font-bold">Riwayat tutup buku</h3>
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
                onClick={() => setSelectedClosing(item)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left hover:bg-muted/30"
              >
                <span>
                  <span className="block text-sm font-semibold">
                    {item.period}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {branches.find((branch) => branch.id === item.branchId)
                      ?.name ?? `Cabang #${item.branchId}`}{" "}
                    · {item.totalJobs} pekerjaan
                  </span>
                </span>
                <span className="font-display text-lg font-semibold">
                  {formatRupiah(item.netProfit)}
                </span>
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
          Muat lebih banyak
        </Button>
      )}
      <BottomSheet
        open={confirming}
        onOpenChange={setConfirming}
        title="Konfirmasi tutup buku"
        description={`${period} · ${branches.find((branch) => branch.id === selectedBranch)?.name ?? ""}`}
        footer={
          <Button
            type="button"
            size="lg"
            disabled={
              mutation.isPending ||
              preview.isFetching ||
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
          <p className="mt-3 text-sm">
            {summary.totalJobs} pekerjaan · pemasukan{" "}
            {formatRupiah(summary.totalIncome)} · pengeluaran{" "}
            {formatRupiah(summary.totalExpense)}
          </p>
        )}
        {mutation.isError && (
          <Alert variant="destructive" className="mt-3">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menutup buku.")}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheet>
      <BottomSheet
        open={Boolean(selectedClosing)}
        onOpenChange={(open) => {
          if (!open) setSelectedClosing(null);
        }}
        title="Detail tutup buku"
        description={selectedClosing?.period}
      >
        {selectedClosing && (
          <SurfaceCard className="flex flex-col gap-3 p-4 text-sm">
            <p>
              Pekerjaan selesai: <strong>{selectedClosing.totalJobs}</strong>
            </p>
            <p>
              Pemasukan:{" "}
              <strong>{formatRupiah(selectedClosing.totalIncome)}</strong>
            </p>
            <p>
              Pengeluaran:{" "}
              <strong>{formatRupiah(selectedClosing.totalExpense)}</strong>
            </p>
            <p>
              Kas bersih:{" "}
              <strong>{formatRupiah(selectedClosing.netProfit)}</strong>
            </p>
          </SurfaceCard>
        )}
      </BottomSheet>
    </section>
  );
}
