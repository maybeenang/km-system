import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { updateProfileSchema, type UpdateProfile } from "@bengkel/shared";
import { useUpdateProfile } from "@/hooks/use-profile";
import { getApiErrorMessage } from "@/lib/error";
import type { AuthUser } from "@/stores/auth-store";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";

export function EditProfileSheet({
  user,
  open,
  onOpenChange,
}: {
  user: AuthUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const form = useForm<UpdateProfile>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      name: user.name,
      username: user.username,
      email: user.email ?? "",
      phone: user.phone ?? "",
    },
  });
  const mutation = useUpdateProfile(() => onOpenChange(false));
  useEffect(() => {
    if (open) {
      form.reset({
        name: user.name,
        username: user.username,
        email: user.email ?? "",
        phone: user.phone ?? "",
      });
      mutation.reset();
    }
  }, [open, user.id]);

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => {
        if (!mutation.isPending) onOpenChange(next);
      }}
      title="Ubah profil"
      description="Perbarui data akun Anda."
      footer={
        <BottomSheetSubmit
          form="edit-profile-form"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan perubahan"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="edit-profile-form"
        onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
      >
        <FieldGroup>
          <FormField
            control={form.control}
            name="name"
            label="Nama"
            required
            autoComplete="name"
            maxLength={100}
          />
          <FormField
            control={form.control}
            name="username"
            label="Username"
            required
            autoComplete="username"
            maxLength={50}
          />
          <FormField
            control={form.control}
            name="email"
            label="Email"
            type="email"
            autoComplete="email"
            maxLength={254}
          />
          <FormField
            control={form.control}
            name="phone"
            label="Nomor HP"
            type="tel"
            autoComplete="tel"
            maxLength={25}
          />
        </FieldGroup>
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menyimpan profil.")}
            </AlertDescription>
          </Alert>
        )}
      </BottomSheetForm>
    </BottomSheet>
  );
}
