import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { ClientItem } from "@/services/client-service";
import { useCreateClientMutation } from "@/hooks/use-clients";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";

const createClientSchema = z.object({
  name: z.string().min(1, "Nama wajib diisi"),
  showroomName: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
});

type CreateClientForm = z.infer<typeof createClientSchema>;

type CreateClientSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the newly created client so the parent can select it. */
  onCreated?: (client: ClientItem) => void;
};

export function CreateClientSheet({
  open,
  onOpenChange,
  onCreated,
}: CreateClientSheetProps) {
  const form = useForm<CreateClientForm>({
    resolver: zodResolver(createClientSchema),
    defaultValues: { name: "", showroomName: "", phone: "", address: "" },
  });

  useEffect(() => {
    if (open) form.reset();
  }, [open, form]);

  const mutation = useCreateClientMutation();

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah client"
      description="Client baru langsung bisa dipilih"
      footer={
        <Button
          type="submit"
          form="create-client-form"
          size="lg"
          className="w-full"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan client"}
        </Button>
      }
    >
      <form
        id="create-client-form"
        onSubmit={form.handleSubmit((v) =>
          mutation.mutate(
            {
              name: v.name.trim(),
              showroomName: v.showroomName?.trim()
                ? v.showroomName.trim()
                : null,
              phone: v.phone?.trim() ? v.phone.trim() : null,
              address: v.address?.trim() ? v.address.trim() : null,
            },
            {
              onSuccess: (client) => {
                onCreated?.(client);
                onOpenChange(false);
              },
            },
          ),
        )}
        className="space-y-4 pt-2"
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menambah client.")}
            </AlertDescription>
          </Alert>
        )}

        <FieldGroup className="gap-4">
          <FormField
            control={form.control}
            name="name"
            label="Nama client"
            required
            placeholder="Dewi Lestari"
          />
          <FormField
            control={form.control}
            name="showroomName"
            label="Nama showroom"
            placeholder="Sinar Abadi Motor"
          />
          <FormField
            control={form.control}
            name="phone"
            label="Nomor HP"
            placeholder="081234567890"
          />
          <FormField
            control={form.control}
            name="address"
            label="Alamat"
            placeholder="Jl. Asia Afrika 88"
          />
        </FieldGroup>
      </form>
    </BottomSheet>
  );
}
