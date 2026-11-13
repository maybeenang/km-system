import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { SettingItem } from "@/services/settings-service";
import { useUpsertSettingValueMutation } from "@/hooks/use-settings";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DynamicSettingInput } from "@/components/cms/dynamic-setting-input";

const editValueSchema = z.object({
  value: z.string().min(1, "Nilai wajib diisi"),
});

type EditValueForm = z.infer<typeof editValueSchema>;

type EditValueSheetProps = {
  item: SettingItem | null;
  onClose: () => void;
};

export function EditValueSheet({ item, onClose }: EditValueSheetProps) {
  const form = useForm<EditValueForm>({
    resolver: zodResolver(editValueSchema),
    defaultValues: { value: "" },
  });

  const mutation = useUpsertSettingValueMutation(onClose);

  useEffect(() => {
    if (item) {
      form.reset({ value: item.rawValue ?? "" });
      mutation.reset();
    }
  }, [item]);

  return (
    <BottomSheet
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={item?.label ?? ""}
      description={item?.key}
    >
      {item && (
        <form
          onSubmit={form.handleSubmit((v) =>
            mutation.mutate({ key: item.key, value: v.value })
          )}
          className="space-y-4 pt-2"
        >
          {mutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(mutation.error, "Gagal menyimpan perubahan.")}
              </AlertDescription>
            </Alert>
          )}
          <FormField
            control={form.control}
            name="value"
            label="Nilai"
            renderInput={({ field, isInvalid, id }) => (
              <DynamicSettingInput
                id={id}
                type={item.type}
                value={field.value}
                onChange={field.onChange}
                isInvalid={isInvalid}
              />
            )}
          />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? "Menyimpan..." : "Simpan Perubahan"}
          </Button>
        </form>
      )}
    </BottomSheet>
  );
}
