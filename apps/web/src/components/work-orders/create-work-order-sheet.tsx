import { clientLabel, formatRupiah } from "@/lib/format";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import {
  useBranchMembersQuery,
  useClientsInfiniteQuery,
} from "@/hooks/use-clients";
import { useAllBranchesQuery } from "@/hooks/use-branches";
import { useSettingByKeyQuery } from "@/hooks/use-settings";
import { useCreateWorkOrderMutation } from "@/hooks/use-work-orders";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getApiErrorMessage } from "@/lib/error";
import type { ClientItem } from "@/services/client-service";
import { Switch } from "@/components/ui/switch";
import { FieldGroup } from "@/components/ui/field";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormField } from "@/components/ui/form-field";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { PhotoInput } from "@/components/work-orders/photo-input";
import { CreateClientSheet } from "@/components/clients/create-client-sheet";
import { AssigneeInput } from "@/components/work-orders/assignee-input";
import { PaymentStatusInput } from "@/components/work-orders/payment-status-input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

const createWorkOrderSchema = z.object({
  branchId: z.coerce.number().int().positive("Cabang wajib dipilih"),
  clientId: z.coerce.number().int().positive("Client wajib dipilih"),
  assignedTo: z
    .union([z.coerce.number().int().positive(), z.literal("")])
    .optional(),
  plateNumber: z.string().optional(),
  vehicleInfo: z.string().optional(),
  description: z.string().optional(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]),
});

type CreateWorkOrderForm = z.infer<typeof createWorkOrderSchema>;

type CreateWorkOrderSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId?: number;
};

export function CreateWorkOrderSheet({
  open,
  onOpenChange,
  branchId: activeBranchId,
}: CreateWorkOrderSheetProps) {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAssign = hasPermission(PERMISSIONS.WO_ASSIGN);
  const canViewPrice = hasPermission(PERMISSIONS.WO_VIEW_PRICE);
  const canEditPrice = hasPermission(PERMISSIONS.WO_EDIT_PRICE);
  const canStatusHutang = hasPermission(PERMISSIONS.WO_STATUS_HUTANG);
  const canStatusLunas = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);
  const userId = user ? Number(user.id ?? 0) : 0;

  const { data: branches = [] } = useAllBranchesQuery();
  const singleBranchId = branches.length === 1 ? branches[0].id : undefined;
  const { data: clientPages } = useClientsInfiniteQuery({}, 100);
  const clients = clientPages?.pages.flatMap((p) => p.data) ?? [];

  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [afterPhotoError, setAfterPhotoError] = useState<string | null>(null);
  const [selfReport, setSelfReport] = useState(!canAssign);
  const [showCreateClient, setShowCreateClient] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const debouncedClientSearch = useDebouncedValue(clientSearch);
  const filteredClients = useMemo(() => {
    const query = debouncedClientSearch.trim().toLowerCase();
    return query
      ? clients.filter((client) =>
          clientLabel(client).toLowerCase().includes(query),
        )
      : clients;
  }, [clients, debouncedClientSearch]);

  const form = useForm<CreateWorkOrderForm>({
    resolver: zodResolver(createWorkOrderSchema),
    defaultValues: {
      plateNumber: "",
      vehicleInfo: "",
      description: "",
      assignedTo: "",
      paymentStatus: "NA",
    },
  });

  const watchedBranchId = form.watch("branchId");
  const effectiveBranchId =
    activeBranchId ?? (Number(watchedBranchId) > 0 ? Number(watchedBranchId) : undefined);
  const { data: basePriceSetting } = useSettingByKeyQuery(
    "base_price",
    effectiveBranchId,
    open && !!effectiveBranchId,
  );
  const {
    data: members = [],
    isLoading: membersLoading,
    isError: membersError,
  } = useBranchMembersQuery(
    open && canAssign && effectiveBranchId ? effectiveBranchId : undefined,
  );

  useEffect(() => {
    if (open) {
      const initialBranch = activeBranchId ?? singleBranchId;
      form.reset({
        branchId: initialBranch,
        plateNumber: "",
        vehicleInfo: "",
        description: "",
        assignedTo: "",
        paymentStatus: "NA",
      });
      setBeforeFile(null);
      setClientSearch("");
      setAfterFile(null);
      setAfterPhotoError(null);
      setSelfReport(!canAssign);
    }
  }, [open, form, activeBranchId, singleBranchId, canAssign]);

  useEffect(() => {
    if (open && canViewPrice && basePriceSetting?.value && !form.getFieldState("totalAmount").isDirty)
      form.setValue("totalAmount", Number(basePriceSetting.value));
  }, [open, canViewPrice, basePriceSetting, form]);

  // Assign flow is determined by the toggle, not by whether an employee was picked yet.
  const isAssignFlow = canAssign && !selfReport;

  const mutation = useCreateWorkOrderMutation(() => {
    form.reset();
    onOpenChange(false);
  });

  // BE-side guard also returns "wajib menyertakan foto after"; show it inline.
  const mutationMessage = mutation.isError
    ? getApiErrorMessage(mutation.error, "")
    : "";
  const afterError =
    afterPhotoError ??
    (mutationMessage.includes("foto after") ? mutationMessage : null);

  if (!user) return null;

  const onSubmit = form.handleSubmit((v) => {
    // Client-side guard: assigning requires picking an employee.
    if (isAssignFlow && typeof v.assignedTo !== "number") {
      form.setError("assignedTo", { message: "Pilih karyawan penerima tugas" });
      return;
    }
    const trimmedPlate = v.plateNumber?.trim() ?? "";
    if (!isAssignFlow && !trimmedPlate) {
      form.setError("plateNumber", { message: "Plat nomor wajib diisi" });
      return;
    }
    // Client-side guard: self report requires an after photo (BE validates too).
    if (!isAssignFlow && !afterFile) {
      setAfterPhotoError("Laporan langsung wajib menyertakan foto after");
      return;
    }
    setAfterPhotoError(null);
    const payload = {
      branchId: v.branchId,
      clientId: v.clientId,
      plateNumber: trimmedPlate || null,
      vehicleInfo: v.vehicleInfo?.trim() ? v.vehicleInfo.trim() : null,
      description: v.description?.trim() ? v.description.trim() : null,
      totalAmount: canViewPrice && canEditPrice ? v.totalAmount : undefined,
      paymentStatus: !isAssignFlow ? v.paymentStatus : undefined,
      assignedTo:
        isAssignFlow && typeof v.assignedTo === "number"
          ? v.assignedTo
          : undefined,
    };
    mutation.mutate({
      payload,
      files: {
        before: beforeFile ?? undefined,
        // Self report flow requires an after photo; assign flow skips it.
        after: isAssignFlow ? undefined : (afterFile ?? undefined),
      },
    });
  });

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah pekerjaan"
      description={
        isAssignFlow
          ? "Ditugaskan ke karyawan lain (menunggu konfirmasi)"
          : "Laporan pekerjaan langsung (langsung selesai)"
      }
      footer={
        <BottomSheetSubmit form="create-wo-form" disabled={mutation.isPending}>
          {mutation.isPending
            ? "Menyimpan..."
            : isAssignFlow
              ? "Tugaskan pekerjaan"
              : "Laporkan pekerjaan"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm id="create-wo-form" onSubmit={onSubmit}>
        {!isAssignFlow && (
          <PhotoInput
            label="Foto after"
            required
            file={afterFile}
            error={afterError}
            onFileChange={(file) => {
              setAfterFile(file);
              if (file) setAfterPhotoError(null);
            }}
          />
        )}
        {mutation.isError && !afterError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal membuat work order.")}
            </AlertDescription>
          </Alert>
        )}

        {!activeBranchId && branches.length > 1 && (
          <FormField
            control={form.control}
            name="branchId"
            label="Cabang"
            required
            renderInput={({ field, isInvalid, id }) => (
              <NativeSelect
                id={id}
                value={field.value ?? ""}
                onChange={(event) => {
                  field.onChange(
                    event.target.value ? Number(event.target.value) : undefined,
                  );
                  form.setValue("assignedTo", "");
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
        )}

        <div className="space-y-2">
          <FormField
            control={form.control}
            name="clientId"
            label="Client"
            required
            renderInput={({ field, isInvalid }) => (
              <Combobox
                items={clients}
                filteredItems={filteredClients}
                itemToStringLabel={(client: ClientItem) => clientLabel(client)}
                itemToStringValue={(client: ClientItem) => clientLabel(client)}
                onInputValueChange={setClientSearch}
                value={clients.find((cl) => cl.id === field.value) ?? null}
                onValueChange={(cl) => field.onChange(cl ? cl.id : null)}
              >
                <ComboboxInput
                  placeholder="Cari client..."
                  aria-invalid={isInvalid}
                />
                <ComboboxContent>
                  <ComboboxEmpty>Client tidak ditemukan.</ComboboxEmpty>
                  <ComboboxList>
                    {(cl) => (
                      <ComboboxItem key={cl.id} value={cl}>
                        {clientLabel(cl)}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          />
          <button
            type="button"
            onClick={() => setShowCreateClient(true)}
            className="flex items-center gap-1 text-xs font-semibold text-foreground underline-offset-2 hover:underline cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Client belum ada? Buat baru</span>
          </button>
        </div>

        {canAssign && (
          <>
            <label className="flex cursor-pointer items-center gap-2.5">
              <Switch
                checked={selfReport}
                onCheckedChange={(checked) => {
                  setSelfReport(checked);
                  if (checked) {
                    form.setValue("assignedTo", "");
                    form.clearErrors("assignedTo");
                  } else {
                    form.clearErrors("plateNumber");
                    setAfterPhotoError(null);
                  }
                }}
                size="sm"
                aria-label="Untuk diri sendiri"
              />
              <span className="text-sm font-medium text-foreground">
                Untuk diri sendiri (laporan langsung)
              </span>
            </label>

            {isAssignFlow && (
              <>
                {membersError && (
                  <Alert variant="destructive">
                    <AlertDescription>
                      Gagal memuat karyawan cabang.
                    </AlertDescription>
                  </Alert>
                )}
                <FormField
                  control={form.control}
                  name="assignedTo"
                  label="Tugaskan ke"
                  required
                  description="Karyawan harus menerima tugas sebelum mengerjakan."
                  renderInput={({ field, isInvalid }) => (
                    <AssigneeInput
                      members={members.filter((member) => member.id !== userId)}
                      value={
                        field.value === undefined ? "" : String(field.value)
                      }
                      onChange={(value) => field.onChange(Number(value))}
                      onBlur={field.onBlur}
                      invalid={isInvalid}
                      disabled={
                        membersLoading || membersError || !effectiveBranchId
                      }
                      emptyMessage={
                        !effectiveBranchId
                          ? "Pilih cabang terlebih dahulu."
                          : membersLoading
                            ? "Memuat karyawan..."
                            : membersError
                              ? "Data karyawan belum tersedia."
                              : undefined
                      }
                    />
                  )}
                />
              </>
            )}
          </>
        )}

        <FieldGroup className="gap-4">
          <FormField
            control={form.control}
            name="plateNumber"
            label="Plat nomor"
            required={!isAssignFlow}
            placeholder="B 1234 ABC"
          />
          <FormField
            control={form.control}
            name="vehicleInfo"
            label="Info kendaraan"
            placeholder="Toyota Avansa 2015, hitam"
          />
          <FormField
            control={form.control}
            name="description"
            label="Deskripsi kerusakan"
            placeholder="Jarum speedometer mati"
          />
          {canViewPrice && (
            <FormField
              control={form.control}
              name="totalAmount"
              label="Harga"
              required
              renderInput={({ field, isInvalid, id }) => (
                <CurrencyInput
                  id={id}
                  value={field.value}
                  onValueChange={(values) => field.onChange(values.floatValue)}
                  onBlur={field.onBlur}
                  getInputRef={field.ref}
                  disabled={!canEditPrice}
                  aria-invalid={isInvalid}
                  placeholder={formatRupiah(
                    Number(basePriceSetting?.value ?? 200000),
                  )}
                />
              )}
            />
          )}
          {!isAssignFlow && (canStatusHutang || canStatusLunas) && (
            <FormField
              control={form.control}
              name="paymentStatus"
              label="Status pembayaran"
              description="Menandai Lunas otomatis mencatat transaksi masuk ke keuangan."
              renderInput={({ field }) => (
                <PaymentStatusInput
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  canHutang={canStatusHutang}
                  canLunas={canStatusLunas}
                />
              )}
            />
          )}
        </FieldGroup>

        {/* Photos: hidden when assigning to another employee; shown for self report (direct DONE). */}
        {!isAssignFlow && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-foreground">
              Foto pekerjaan
            </p>
            <div className="space-y-3">
              <PhotoInput
                label="Foto before"
                file={beforeFile}
                onFileChange={setBeforeFile}
              />
            </div>
          </div>
        )}
      </BottomSheetForm>

      <CreateClientSheet
        open={showCreateClient}
        onOpenChange={setShowCreateClient}
        onCreated={(client) => form.setValue("clientId", client.id)}
      />
    </BottomSheet>
  );
}
