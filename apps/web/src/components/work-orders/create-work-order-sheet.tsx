import { clientLabel } from "@/lib/format";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import {
  useBranchMembersQuery,
  useClientsInfiniteQuery,
} from "@/hooks/use-clients";
import { useSettingByKeyQuery } from "@/hooks/use-settings";
import { useCreateWorkOrderMutation } from "@/hooks/use-work-orders";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { getApiErrorMessage } from "@/lib/error";
import type { ClientItem } from "@/services/client-service";
import { Switch } from "@/components/ui/switch";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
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

const createWorkOrderSchema = z.object({
  branchId: z.coerce.number().int().positive("Cabang wajib dipilih"),
  clientId: z.coerce.number().int().positive("Client wajib dipilih"),
  assignedTo: z
    .union([z.coerce.number().int().positive(), z.literal("")])
    .optional(),
  plateNumber: z.string(),
  vehicleInfo: z.string().optional(),
  description: z.string().optional(),
  totalAmount: z.coerce.number().int().min(0).optional(),
  paymentStatus: z.enum(["NA", "HUTANG", "LUNAS"]),
});

type CreateWorkOrderForm = z.infer<typeof createWorkOrderSchema>;

type CreateWorkOrderSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateWorkOrderSheet({
  open,
  onOpenChange,
}: CreateWorkOrderSheetProps) {
  const user = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canAssign = hasPermission(PERMISSIONS.WO_ASSIGN);
  const canViewPrice = hasPermission(PERMISSIONS.WO_VIEW_PRICE);
  const canEditPrice = hasPermission(PERMISSIONS.WO_EDIT_PRICE);
  const canStatusHutang = hasPermission(PERMISSIONS.WO_STATUS_HUTANG);
  const canStatusLunas = hasPermission(PERMISSIONS.WO_STATUS_LUNAS);
  const userId = user ? Number(user.id ?? 0) : 0;

  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];
  const { data: clientPages } = useClientsInfiniteQuery({}, 100);
  const clients = clientPages?.pages.flatMap((p) => p.data) ?? [];
  const { data: basePriceSetting } = useSettingByKeyQuery("base_price");

  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const pendingRequest = useRef<{
    key: string;
    payload: string;
    before: File | null;
    after: File | null;
  } | null>(null);
  const [afterPhotoError, setAfterPhotoError] = useState<string | null>(null);
  const [selfReport, setSelfReport] = useState(true);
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

  const singleBranchId =
    user && user.branchIds.length === 1 ? user.branchIds[0] : undefined;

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

  const branchId = form.watch("branchId");

  const effectiveBranchId = singleBranchId ?? branchId;
  const {
    data: members = [],
    isLoading: membersLoading,
    isError: membersError,
  } = useBranchMembersQuery(
    open && canAssign && effectiveBranchId ? effectiveBranchId : undefined,
  );

  useEffect(() => {
    if (open) {
      form.reset({
        plateNumber: "",
        vehicleInfo: "",
        description: "",
        assignedTo: "",
        paymentStatus: "NA",
        ...(singleBranchId ? { branchId: singleBranchId } : {}),
        ...(canViewPrice && basePriceSetting?.value
          ? { totalAmount: Number(basePriceSetting.value) }
          : {}),
      });
      setBeforeFile(null);
      setClientSearch("");
      setAfterFile(null);
      setAfterPhotoError(null);
      setSelfReport(true);
    }
  }, [open, form, singleBranchId, canViewPrice, basePriceSetting]);

  // Assign flow is determined by the toggle, not by whether an employee was picked yet.
  const isAssignFlow = canAssign && !selfReport;

  const mutation = useCreateWorkOrderMutation(() => {
    form.reset();
    pendingRequest.current = null;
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
    // Client-side guard: self report requires an after photo (BE validates too).
    if (!isAssignFlow && !afterFile) {
      setAfterPhotoError("Laporan langsung wajib menyertakan foto after");
      return;
    }
    setAfterPhotoError(null);
    const payload = {
      branchId: effectiveBranchId ?? v.branchId,
      clientId: v.clientId,
      plateNumber: v.plateNumber.trim(),
      vehicleInfo: v.vehicleInfo?.trim() ? v.vehicleInfo.trim() : null,
      description: v.description?.trim() ? v.description.trim() : null,
      totalAmount: canViewPrice && canEditPrice ? v.totalAmount : undefined,
      paymentStatus: !isAssignFlow ? v.paymentStatus : undefined,
      assignedTo:
        isAssignFlow && typeof v.assignedTo === "number"
          ? v.assignedTo
          : undefined,
    };
    const currentAfter = isAssignFlow ? null : afterFile;
    const serialized = JSON.stringify(payload);
    if (
      !pendingRequest.current ||
      pendingRequest.current.payload !== serialized ||
      pendingRequest.current.before !== beforeFile ||
      pendingRequest.current.after !== currentAfter
    ) {
      pendingRequest.current = {
        key: crypto.randomUUID(),
        payload: serialized,
        before: beforeFile,
        after: currentAfter,
      };
    }
    mutation.mutate({
      payload,
      requestKey: pendingRequest.current.key,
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
        {mutation.isError && !afterError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal membuat work order.")}
            </AlertDescription>
          </Alert>
        )}

        {/* Branch first: assignee list depends on it. Hidden when single branch. */}
        {!singleBranchId && (
          <FormField
            control={form.control}
            name="branchId"
            label="Cabang"
            required
            renderInput={({ field, isInvalid, id }) => (
              <NativeSelect
                id={id}
                value={field.value ? String(field.value) : ""}
                aria-invalid={isInvalid}
                onChange={(e) => {
                  field.onChange(Number(e.target.value));
                  form.setValue("assignedTo", "");
                }}
              >
                <option value="" disabled>
                  Pilih cabang
                </option>
                {branches.map((b) => (
                  <NativeSelectOption key={b.id} value={String(b.id)}>
                    {b.name}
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
              disabled={!canEditPrice}
              type="number"
              min={0}
              inputMode="numeric"
              required
              placeholder={String(basePriceSetting?.value ?? "150000")}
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
              <PhotoInput
                label="Foto after"
                required
                file={afterFile}
                error={afterError}
                onFileChange={(f) => {
                  setAfterFile(f);
                  if (f) setAfterPhotoError(null);
                }}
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
