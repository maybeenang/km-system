import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useCreateSettingKeyMutation } from "@/hooks/use-settings";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { DynamicSettingInput } from "@/components/cms/dynamic-setting-input";

const createKeySchema = z.object({
  key: z.string().min(1, "Key wajib diisi"),
  label: z.string().min(1, "Label wajib diisi"),
  type: z.enum(["boolean", "string", "number", "json"]),
  group: z.string().min(1, "Group wajib diisi"),
  defaultValue: z.string().optional(),
});

type CreateKeyForm = z.infer<typeof createKeySchema>;

type CreateKeySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateKeySheet({ open, onOpenChange }: CreateKeySheetProps) {
  const form = useForm<CreateKeyForm>({
    resolver: zodResolver(createKeySchema),
    defaultValues: {
      key: "",
      label: "",
      type: "string",
      group: "general",
      defaultValue: "",
    },
  });

  const selectedType = form.watch("type");

  const mutation = useCreateSettingKeyMutation(() => {
    form.reset();
    onOpenChange(false);
  });

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah Key CMS"
      footer={
        <Button
          type="submit"
          form="create-key-form"
          size="lg"
          className="w-full"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan Key"}
        </Button>
      }
    >
      <form
        id="create-key-form"
        onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
        className="space-y-4 pt-2"
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menambah key CMS.")}
            </AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-4">
          <FormField
            control={form.control}
            name="key"
            label="Key"
            placeholder="wo.service_categories"
          />
          <FormField
            control={form.control}
            name="label"
            label="Label"
            placeholder="Kategori Servis"
          />
          <FormField
            control={form.control}
            name="group"
            label="Group"
            placeholder="work_order"
          />
          <FormField
            control={form.control}
            name="type"
            label="Tipe"
            renderInput={({ field, isInvalid, id }) => (
              <NativeSelect
                id={id}
                value={field.value}
                aria-invalid={isInvalid}
                onChange={(e) => {
                  const nextType = e.target.value as CreateKeyForm["type"];
                  field.onChange(nextType);
                  form.setValue(
                    "defaultValue",
                    nextType === "boolean"
                      ? "false"
                      : nextType === "json"
                        ? "[]"
                        : "",
                  );
                }}
              >
                <NativeSelectOption value="string">
                  string (Teks)
                </NativeSelectOption>
                <NativeSelectOption value="number">
                  number (Angka)
                </NativeSelectOption>
                <NativeSelectOption value="boolean">
                  boolean (Ya / Tidak)
                </NativeSelectOption>
                <NativeSelectOption value="json">
                  json (List Dinamis)
                </NativeSelectOption>
              </NativeSelect>
            )}
          />
          <FormField
            control={form.control}
            name="defaultValue"
            label="Nilai Bawaan"
            renderInput={({ field, isInvalid, id }) => (
              <DynamicSettingInput
                id={id}
                type={selectedType}
                value={field.value ?? ""}
                onChange={field.onChange}
                isInvalid={isInvalid}
                placeholder="Opsional"
              />
            )}
          />
        </FieldGroup>
      </form>
    </BottomSheet>
  );
}
