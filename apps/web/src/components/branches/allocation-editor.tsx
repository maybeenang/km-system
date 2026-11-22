import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import {
  PERMISSIONS,
  type AllocationColumn,
  type AllocationConfiguration,
  type AllocationExpression,
  validateAllocation,
} from "@bengkel/shared";
import {
  useAllocationEditor,
  useAllocationSave,
  useAllocationSimulation,
} from "@/hooks/use-allocations";
import { getApiErrorMessage } from "@/lib/error";
import { formatRupiah } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { SurfaceCard } from "@/components/ui/surface-card";
import { useAuthStore } from "@/stores/auth-store";

const empty: AllocationConfiguration = { columns: [], pockets: [] };
const fixed = (): AllocationExpression => ({ type: "fixed", value: 0 });
const fresh = (type: AllocationExpression["type"]): AllocationExpression => {
  if (type === "income" || type === "jobs") return { type };
  if (type === "column") return { type, id: "" };
  if (type === "multiply")
    return {
      type,
      expression: { type: "income" },
      numerator: 1,
      denominator: 100,
    };
  if (type === "add" || type === "subtract")
    return { type, left: { type: "income" }, right: fixed() };
  return fixed();
};

function ExpressionEditor({
  value,
  onChange,
  columns,
  owner,
  depth = 0,
}: {
  value: AllocationExpression;
  onChange: (next: AllocationExpression) => void;
  columns: AllocationColumn[];
  owner: string;
  depth?: number;
}) {
  const selected =
    value.type === "column" &&
    !columns.some((column) => column.id === value.id);
  return (
    <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
      <NativeSelect
        aria-label="Jenis rumus"
        value={value.type === "column" && !selected ? `column:${value.id}` : value.type}
        onChange={(event) => {
          const choice = event.target.value;
          onChange(choice.startsWith("column:")
            ? { type: "column", id: choice.slice("column:".length) }
            : fresh(choice as AllocationExpression["type"]));
        }}
      >
        <NativeSelectOption value="income">Total pemasukan</NativeSelectOption>
        <NativeSelectOption value="jobs">Jumlah WO selesai</NativeSelectOption>
        <NativeSelectOption value="fixed">Nominal tetap</NativeSelectOption>
        <NativeSelectOption value="column">Hasil kolom lain</NativeSelectOption>
        {columns.some((column) => column.id !== owner) && (
          <NativeSelectOptGroup label="Kolom yang tersedia">
            {columns.filter((column) => column.id !== owner).map((column) => (
              <NativeSelectOption key={column.id} value={`column:${column.id}`}>
                {column.name || "Kolom tanpa nama"}
              </NativeSelectOption>
            ))}
          </NativeSelectOptGroup>
        )}
        {depth < 12 && (
          <>
            <NativeSelectOption value="add">Penjumlahan</NativeSelectOption>
            <NativeSelectOption value="subtract">
              Pengurangan
            </NativeSelectOption>
            <NativeSelectOption value="multiply">
              Perkalian / persentase
            </NativeSelectOption>
          </>
        )}
      </NativeSelect>
      {value.type === "fixed" && (
        <Input
          aria-label="Nominal tetap"
          type="number"
          step="1"
          value={value.value}
          onChange={(event) =>
            onChange({ ...value, value: Number(event.target.value) })
          }
        />
      )}
      {value.type === "column" && (
        <NativeSelect
          aria-label="Kolom yang digunakan"
          value={value.id}
          onChange={(event) => onChange({ ...value, id: event.target.value })}
        >
          {selected && (
            <NativeSelectOption value={value.id}>
              Pilih kolom
            </NativeSelectOption>
          )}
          {columns
            .filter((column) => column.id !== owner)
            .map((column) => (
              <NativeSelectOption key={column.id} value={column.id}>
                {column.name || "Kolom tanpa nama"}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      )}
      {(value.type === "add" || value.type === "subtract") && (
        <>
          <p className="text-xs font-semibold">Angka pertama</p>
          <ExpressionEditor
            value={value.left}
            columns={columns}
            owner={owner}
            depth={depth + 1}
            onChange={(left) => onChange({ ...value, left })}
          />
          <p className="text-xs font-semibold">
            {value.type === "add" ? "Ditambah" : "Dikurangi"}
          </p>
          <ExpressionEditor
            value={value.right}
            columns={columns}
            owner={owner}
            depth={depth + 1}
            onChange={(right) => onChange({ ...value, right })}
          />
        </>
      )}
      {value.type === "multiply" && (
        <>
          <p className="text-xs font-semibold">Angka yang dikalikan</p>
          <ExpressionEditor
            value={value.expression}
            columns={columns}
            owner={owner}
            depth={depth + 1}
            onChange={(expression) => onChange({ ...value, expression })}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs">
              Pembilang
              <Input
                aria-label="Pembilang"
                type="number"
                step="1"
                value={value.numerator}
                onChange={(event) =>
                  onChange({ ...value, numerator: Number(event.target.value) })
                }
              />
            </label>
            <label className="space-y-1 text-xs">
              Penyebut
              <Input
                aria-label="Penyebut"
                type="number"
                min="1"
                step="1"
                value={value.denominator}
                onChange={(event) =>
                  onChange({
                    ...value,
                    denominator: Number(event.target.value),
                  })
                }
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            Contoh 2,5%: isi 25 dan 1.000. Untuk Rp10.000 per WO: isi 10.000 dan
            1.
          </p>
        </>
      )}
    </div>
  );
}

function ConfigurationFields({
  value,
  onChange,
}: {
  value: AllocationConfiguration;
  onChange: (value: AllocationConfiguration) => void;
}) {
  const [deleteError, setDeleteError] = useState("");
  const references = (expression: AllocationExpression, id: string): boolean => {
    if (expression.type === "column") return expression.id === id;
    if (expression.type === "add" || expression.type === "subtract") return references(expression.left, id) || references(expression.right, id);
    if (expression.type === "multiply") return references(expression.expression, id);
    return false;
  };
  const columnChange = (index: number, next: AllocationColumn) =>
    onChange({
      ...value,
      columns: value.columns.map((column, i) => (i === index ? next : column)),
    });
  return (
    <div className="space-y-4">
      {value.columns.map((column, index) => (
        <SurfaceCard key={column.id} className="space-y-3 p-4">
          <label className="space-y-1 text-sm font-semibold">
            Nama kolom
            <Input
              aria-label="Nama kolom"
              value={column.name}
              onChange={(event) =>
                columnChange(index, { ...column, name: event.target.value })
              }
            />
          </label>
          <ExpressionEditor
            value={column.expression}
            columns={value.columns}
            owner={column.id}
            onChange={(expression) =>
              columnChange(index, { ...column, expression })
            }
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={index === 0}
              onClick={() => {
                const columns = [...value.columns];
                [columns[index - 1], columns[index]] = [
                  columns[index],
                  columns[index - 1],
                ];
                onChange({ ...value, columns });
              }}
            >
              Naik
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const dependents = value.columns.filter((item) => item.id !== column.id && references(item.expression, column.id)).map((item) => item.name || "Kolom tanpa nama");
                const pockets = value.pockets.filter((item) => item.columnIds.includes(column.id)).map((item) => item.name || "Kantong tanpa nama");
                if (dependents.length || pockets.length) {
                  setDeleteError(`Kolom ${column.name || "ini"} masih digunakan oleh: ${[...dependents, ...pockets].join(", ")}. Hapus referensinya terlebih dahulu.`);
                  return;
                }
                setDeleteError("");
                onChange({ ...value, columns: value.columns.filter((_, i) => i !== index) });
              }}
            >
              Hapus
            </Button>
          </div>
        </SurfaceCard>
      ))}
      {deleteError && <Alert variant="destructive"><AlertDescription>{deleteError}</AlertDescription></Alert>}
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          onChange({
            ...value,
            columns: [
              ...value.columns,
              { id: crypto.randomUUID(), name: "", expression: fixed() },
            ],
          })
        }
      >
        Tambah kolom
      </Button>
      {value.pockets.map((pocket, index) => (
        <SurfaceCard key={pocket.id} className="space-y-3 p-4">
          <label className="space-y-1 text-sm font-semibold">
            Nama kantong
            <Input
              aria-label="Nama kantong"
              value={pocket.name}
              onChange={(event) =>
                onChange({
                  ...value,
                  pockets: value.pockets.map((item, i) =>
                    i === index ? { ...item, name: event.target.value } : item,
                  ),
                })
              }
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Pilih kolom anggota. Kolom hanya dapat masuk satu kantong.
          </p>
          {value.columns.map((column) => (
            <label key={column.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={pocket.columnIds.includes(column.id)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    pockets: value.pockets.map((item, i) =>
                      i === index
                        ? {
                            ...item,
                            columnIds: event.target.checked
                              ? [...item.columnIds, column.id]
                              : item.columnIds.filter((id) => id !== column.id),
                          }
                        : item,
                    ),
                  })
                }
              />
              {column.name || "Kolom tanpa nama"}
            </label>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              onChange({
                ...value,
                pockets: value.pockets.filter((_, i) => i !== index),
              })
            }
          >
            Hapus kantong
          </Button>
        </SurfaceCard>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          onChange({
            ...value,
            pockets: [
              ...value.pockets,
              { id: crypto.randomUUID(), name: "", columnIds: [] },
            ],
          })
        }
      >
        Tambah kantong
      </Button>
    </div>
  );
}

export function AllocationEditor({ branchId }: { branchId: number }) {
  const query = useAllocationEditor(branchId);
  const save = useAllocationSave(branchId);
  const simulation = useAllocationSimulation(branchId);
  const [error, setError] = useState("");
  const canSimulate = useAuthStore((state) =>
    state.hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT),
  );
  const form = useForm<{ configuration: AllocationConfiguration }>({
    defaultValues: { configuration: empty },
  });
  useEffect(() => {
    if (query.data)
      form.reset({ configuration: query.data.configuration ?? empty });
  }, [query.data, form]);
  const configuration = form.watch("configuration");
  const validate = () => {
    try {
      validateAllocation(configuration);
      setError("");
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Rumus tidak valid");
      return false;
    }
  };
  return (
    <section className="space-y-3">
      <h2 className="text-base font-bold">Pengaturan alokasi</h2>
      <p className="text-sm text-muted-foreground">
        Perubahan berlaku dari tanggal 1 bulan berjalan. Alokasi tidak membuat
        transaksi pengeluaran.
      </p>
      {query.isLoading && (
        <p className="text-sm text-muted-foreground">Memuat pengaturan...</p>
      )}
      {query.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {getApiErrorMessage(query.error, "Gagal memuat pengaturan.")}
          </AlertDescription>
        </Alert>
      )}
      {query.data && (
        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => {
            if (validate())
              save.mutate({
                configuration: values.configuration,
                revision: query.data!.revision,
              });
          })}
        >
          <FormField
            control={form.control}
            name="configuration"
            label="Kolom dan kantong"
            renderInput={({ field }) => (
              <ConfigurationFields
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  simulation.reset();
                }}
              />
            )}
          />
          {(error || save.isError || simulation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {error ||
                  getApiErrorMessage(
                    save.error ?? simulation.error,
                    "Gagal memproses konfigurasi.",
                  )}
              </AlertDescription>
            </Alert>
          )}
          {save.isSuccess && (
            <Alert>
              <AlertDescription>Pengaturan alokasi disimpan.</AlertDescription>
            </Alert>
          )}
          {simulation.data && (
            <SurfaceCard className="space-y-2 p-4">
              <p className="text-sm font-bold">
                Simulasi total sampai hari ini
              </p>
              {configuration.columns.map((column) => (
                <div
                  key={column.id}
                  className="flex justify-between gap-3 text-sm"
                >
                  <span>{column.name}</span>
                  <strong>
                    {formatRupiah(simulation.data!.totals.columns[column.id])}
                  </strong>
                </div>
              ))}
            </SurfaceCard>
          )}
          <div className="flex gap-2">
            {canSimulate && (
              <Button
                type="button"
                variant="outline"
                disabled={simulation.isPending}
                onClick={() => {
                  if (validate()) simulation.mutate(configuration);
                }}
              >
                Simulasikan
              </Button>
            )}
            <Button type="submit" disabled={save.isPending}>
              Simpan
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
