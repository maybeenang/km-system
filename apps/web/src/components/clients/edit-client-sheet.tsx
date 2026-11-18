import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { ClientItem } from "@/services/client-service";
import { useUpdateClientMutation } from "@/hooks/use-clients";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetForm,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";

const schema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi"),
  showroomName: z.string(),
  phone: z.string(),
  address: z.string(),
});
type Values = z.infer<typeof schema>;

export function EditClientSheet({
  client,
  onClose,
}: {
  client: ClientItem | null;
  onClose: () => void;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", showroomName: "", phone: "", address: "" },
  });
  const mutation = useUpdateClientMutation(onClose);
  useEffect(() => {
    if (client)
      form.reset({
        name: client.name,
        showroomName: client.showroomName ?? "",
        phone: client.phone ?? "",
        address: client.address ?? "",
      });
  }, [client, form]);
  return (
    <BottomSheet
      open={Boolean(client)}
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) {
          mutation.reset();
          onClose();
        }
      }}
      title="Ubah client"
      description="Perubahan berlaku untuk seluruh pekerjaan client ini."
      footer={
        <BottomSheetSubmit
          form="edit-client-form"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan perubahan"}
        </BottomSheetSubmit>
      }
    >
      <BottomSheetForm
        id="edit-client-form"
        onSubmit={form.handleSubmit((v) => {
          if (client)
            mutation.mutate({
              id: client.id,
              payload: {
                name: v.name,
                showroomName: v.showroomName.trim() || null,
                phone: v.phone.trim() || null,
                address: v.address.trim() || null,
              },
            });
        })}
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal mengubah client.")}
            </AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-4">
          <FormField
            control={form.control}
            name="name"
            label="Nama client"
            required
          />
          <FormField
            control={form.control}
            name="showroomName"
            label="Nama showroom"
          />
          <FormField control={form.control} name="phone" label="Nomor HP" />
          <FormField control={form.control} name="address" label="Alamat" />
        </FieldGroup>
      </BottomSheetForm>
    </BottomSheet>
  );
}
