import { useEffect, useState } from "react";
import type { PermissionItem, RoleItem } from "@/services/user-service";
import {
  useDeleteRoleMutation,
  useUpdateRoleMutation,
  useUpdateRolePermissionsMutation,
} from "@/hooks/use-users";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { accessIdentifierSchema } from "@bengkel/shared";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Switch } from "@/components/ui/switch";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";

const roleSchema = z.object({
  name: accessIdentifierSchema,
  description: z.string(),
});

type EditRolePermissionsSheetProps = {
  role: RoleItem | null;
  permissions: PermissionItem[];
  onClose: () => void;
};

export function EditRolePermissionsSheet({
  role,
  permissions,
  onClose,
}: EditRolePermissionsSheetProps) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const mutation = useUpdateRolePermissionsMutation(onClose);
  const updateRole = useUpdateRoleMutation(onClose);
  const deleteRole = useDeleteRoleMutation(onClose);
  const form = useForm<z.infer<typeof roleSchema>>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: "", description: "" },
  });

  useEffect(() => {
    if (role) {
      setSelectedIds(role.permissionIds);
      mutation.reset();
      updateRole.reset();
      deleteRole.reset();
      form.reset({ name: role.name, description: role.description ?? "" });
    }
  }, [role]);

  const toggle = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <BottomSheet
      open={Boolean(role)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={role ? `Ubah role: ${role.name}` : "Ubah role"}
      description={role?.description ?? undefined}
      footer={
        role ? (
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate({ roleId: role.id, permissionIds: selectedIds })
            }
          >
            {mutation.isPending ? "Menyimpan..." : "Simpan role"}
          </Button>
        ) : undefined
      }
    >
      {role && (
        <div className="space-y-4">
          {mutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  mutation.error,
                  "Gagal menyimpan permission role.",
                )}
              </AlertDescription>
            </Alert>
          )}
          {(updateRole.isError || deleteRole.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  updateRole.error ?? deleteRole.error,
                  "Gagal memperbarui role.",
                )}
              </AlertDescription>
            </Alert>
          )}

          {!["super-admin", "owner", "karyawan"].includes(role.name) && (
            <>
              <form
                onSubmit={form.handleSubmit((values) =>
                  updateRole.mutate({
                    roleId: role.id,
                    payload: {
                      name: values.name,
                      description: values.description.trim() || null,
                    },
                  }),
                )}
              >
                <FieldGroup className="gap-4">
                  <FormField
                    control={form.control}
                    name="name"
                    label="Nama role"
                  />
                  <FormField
                    control={form.control}
                    name="description"
                    label="Keterangan"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={updateRole.isPending}
                  >
                    Simpan nama dan keterangan
                  </Button>
                </FieldGroup>
              </form>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteRole.isPending}
                onClick={() => {
                  if (window.confirm(`Hapus role ${role.name}?`))
                    deleteRole.mutate(role.id);
                }}
              >
                Hapus role
              </Button>
            </>
          )}

          <SurfaceCard className="bg-muted/60 p-4">
            <p className="text-xs text-muted-foreground">Permission dipilih</p>
            <p className="mt-0.5 text-2xl font-extrabold text-foreground">
              {selectedIds.length} dari {permissions.length}
            </p>
          </SurfaceCard>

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
      )}
    </BottomSheet>
  );
}
