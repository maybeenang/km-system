import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { cn } from "@/lib/utils";
import {
  useCreateUserMutation,
  usePermissionsQuery,
  useRolesQuery,
} from "@/hooks/use-users";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { getApiErrorMessage } from "@/lib/error";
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

const createUserSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  username: z.string().min(3, "Username minimal 3 karakter"),
  phone: z.string().optional(),
  email: z.union([z.string().trim().email("Email tidak valid"), z.literal("")]),
  password: z.string().min(6, "Sandi minimal 6 karakter"),
  roleId: z.coerce.number().int().positive("Role wajib dipilih"),
  branchIds: z.array(z.number().int()),
  permissionIds: z.array(z.number().int()),
});

type CreateUserForm = z.infer<typeof createUserSchema>;

type CreateUserSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateUserSheet({ open, onOpenChange }: CreateUserSheetProps) {
  const { data: roles = [] } = useRolesQuery();
  const { data: permissions = [] } = usePermissionsQuery();
  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];

  const form = useForm<CreateUserForm>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      name: "",
      username: "",
      phone: "",
      email: "",
      password: "",
      roleId: 3,
      branchIds: [],
      permissionIds: [],
    },
  });

  const branchIds = form.watch("branchIds");
  const permissionIds = form.watch("permissionIds");

  const mutation = useCreateUserMutation(() => {
    form.reset();
    onOpenChange(false);
  });

  const toggleId = (list: number[], id: number) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah user"
      footer={
        <BottomSheetSubmit
          form="create-user-form"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan user"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="create-user-form"
        onSubmit={form.handleSubmit((v) =>
          mutation.mutate({
            ...v,
            phone: v.phone?.trim() ? v.phone.trim() : null,
            email: v.email.trim() || null,
          }),
        )}
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menambah user.")}
            </AlertDescription>
          </Alert>
        )}

        <FieldGroup className="gap-4">
          <FormField
            control={form.control}
            name="name"
            label="Nama lengkap"
            placeholder="Andi Mekanik"
          />
          <FormField
            control={form.control}
            name="username"
            label="Username"
            placeholder="andi.mekanik"
          />
          <FormField
            control={form.control}
            name="phone"
            label="Nomor HP"
            placeholder="081234567890"
          />
          <FormField
            control={form.control}
            name="email"
            label="Email"
            type="email"
            placeholder="nama@contoh.com"
          />
          <FormField
            control={form.control}
            name="password"
            label="Sandi"
            type="password"
            placeholder="Minimal 6 karakter"
          />
          <FormField
            control={form.control}
            name="roleId"
            label="Role"
            renderInput={({ field, isInvalid, id }) => (
              <NativeSelect
                id={id}
                value={String(field.value)}
                aria-invalid={isInvalid}
                onChange={(e) => field.onChange(Number(e.target.value))}
              >
                {roles.map((r) => (
                  <NativeSelectOption key={r.id} value={String(r.id)}>
                    {r.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          />
        </FieldGroup>

        {/* Cabang */}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">Cabang</p>
          <div className="flex flex-wrap gap-2">
            {branches.map((b) => {
              const selected = branchIds.includes(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    form.setValue("branchIds", toggleId(branchIds, b.id))
                  }
                  className={cn(
                    "rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    selected
                      ? "border-foreground bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {b.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Direct Permissions */}
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">
            Permission Langsung (Opsional)
          </p>
          <div className="flex flex-wrap gap-2">
            {permissions.map((p) => {
              const selected = permissionIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    form.setValue(
                      "permissionIds",
                      toggleId(permissionIds, p.id),
                    )
                  }
                  className={cn(
                    "rounded-xl border px-2.5 py-1 font-mono text-xs transition-colors cursor-pointer",
                    selected
                      ? "border-foreground bg-primary font-semibold text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.slug}
                </button>
              );
            })}
          </div>
        </div>
      </BottomSheetForm>
    </BottomSheet>
  );
}
