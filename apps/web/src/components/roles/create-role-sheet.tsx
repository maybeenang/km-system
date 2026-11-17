import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { accessIdentifierSchema } from "@bengkel/shared";
import type { PermissionItem } from "@/services/user-service";
import { useCreateRoleMutation } from "@/hooks/use-users";
import { getApiErrorMessage } from "@/lib/error";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet, BottomSheetForm, BottomSheetSubmit } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Switch } from "@/components/ui/switch";

const createRoleSchema = z.object({
  name: accessIdentifierSchema,
  description: z.string().optional(),
});

type CreateRoleForm = z.infer<typeof createRoleSchema>;

type CreateRoleSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  permissions: PermissionItem[];
};

export function CreateRoleSheet({
  open,
  onOpenChange,
  permissions,
}: CreateRoleSheetProps) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const form = useForm<CreateRoleForm>({
    resolver: zodResolver(createRoleSchema),
    defaultValues: { name: "", description: "" },
  });

  const mutation = useCreateRoleMutation(() => {
    form.reset();
    setSelectedIds([]);
    onOpenChange(false);
  });

  const toggle = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah role"
      footer={
        <BottomSheetSubmit
          form="create-role-form"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan role"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="create-role-form"
        onSubmit={form.handleSubmit((v) =>
          mutation.mutate({
            name: v.name,
            description: v.description?.trim() ? v.description.trim() : null,
            permissionIds: selectedIds,
          }),
        )}
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menambah role.")}
            </AlertDescription>
          </Alert>
        )}

        <FieldGroup className="gap-4">
          <FormField
            control={form.control}
            name="name"
            label="Nama role"
            placeholder="supervisor"
          />
          <FormField
            control={form.control}
            name="description"
            label="Keterangan (opsional)"
            placeholder="Kepala tim lapangan"
          />
        </FieldGroup>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">
            Permission ({selectedIds.length} dipilih)
          </p>
          <SurfaceCard className="divide-y divide-border/60">
            {permissions.map((p) => {
              const checked = selectedIds.includes(p.id);
              return (
                <div
                  key={p.id}
                  onClick={() => toggle(p.id)}
                  className="flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">
                      {p.description || p.slug}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {p.slug}
                    </p>
                  </div>
                  <Switch
                    checked={checked}
                    onCheckedChange={() => toggle(p.id)}
                    onClick={(e) => e.stopPropagation()}
                  />
                </div>
              );
            })}
          </SurfaceCard>
        </div>
      </BottomSheetForm>
    </BottomSheet>
  );
}
