import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { accessIdentifierSchema, PERMISSIONS } from "@bengkel/shared";
import type { PermissionItem } from "@/services/user-service";
import {
  useDeletePermissionMutation,
  useSavePermissionMutation,
} from "@/hooks/use-users";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";

const schema = z.object({
  slug: accessIdentifierSchema.max(80),
  description: z.string().trim().max(500),
});
type Values = z.infer<typeof schema>;

export function PermissionSheet({
  open,
  permission,
  onClose,
}: {
  open: boolean;
  permission: PermissionItem | null;
  onClose: () => void;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { slug: "", description: "" },
  });
  const save = useSavePermissionMutation(onClose);
  const remove = useDeletePermissionMutation(onClose);
  const isSystem = permission
    ? Object.values(PERMISSIONS).some((slug) => slug === permission.slug)
    : false;
  useEffect(() => {
    if (!open) return;
    form.reset({
      slug: permission?.slug ?? "",
      description: permission?.description ?? "",
    });
    save.reset();
    remove.reset();
  }, [open, permission, form]);
  return (
    <BottomSheet
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
      title={permission ? "Ubah permission" : "Tambah permission"}
      footer={
        <BottomSheetSubmit
          form="permission-form"
          disabled={save.isPending || remove.isPending}
        >
          {save.isPending ? "Menyimpan..." : "Simpan permission"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="permission-form"
        onSubmit={form.handleSubmit((value) =>
          save.mutate({
            id: permission?.id,
            slug: value.slug,
            description: value.description || null,
          }),
        )}
      >
        {(save.isError || remove.isError) && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(
                save.error ?? remove.error,
                "Gagal menyimpan permission.",
              )}
            </AlertDescription>
          </Alert>
        )}
        <FieldGroup>
          <FormField
            control={form.control}
            name="slug"
            label="Kode permission"
            required
            disabled={isSystem}
            description={
              isSystem
                ? "Kode permission sistem digunakan oleh aplikasi."
                : "Gunakan huruf kecil, angka, tanda hubung, atau garis bawah."
            }
          />
          <FormField
            control={form.control}
            name="description"
            label="Keterangan"
          />
        </FieldGroup>
        {!isSystem && (
          <Alert>
            <AlertDescription>
              Permission tambahan baru memengaruhi akses setelah digunakan oleh
              fitur aplikasi.
            </AlertDescription>
          </Alert>
        )}
        {permission && !isSystem && (
          <Button
            type="button"
            variant="destructive"
            className="w-full"
            disabled={remove.isPending || save.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Hapus permission ${permission.slug}? Permission ini juga akan dilepas dari role dan user.`,
                )
              )
                remove.mutate(permission.id);
            }}
          >
            Hapus permission
          </Button>
        )}
      </BottomSheetForm>
    </BottomSheet>
  );
}
