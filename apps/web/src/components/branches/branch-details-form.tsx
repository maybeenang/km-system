import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { Branch } from "@/services/branch-service";
import { useUpdateBranchMutation } from "@/hooks/use-branches";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { SurfaceCard } from "@/components/ui/surface-card";

const schema = z.object({
  name: z.string().trim().min(1, "Nama cabang wajib diisi"),
});
type Values = z.infer<typeof schema>;

export function BranchDetailsForm({ branch }: { branch: Branch }) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: branch.name },
  });
  const update = useUpdateBranchMutation();

  return (
    <SurfaceCard className="p-4">
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) =>
          update.mutate(
            { id: branch.id, name: values.name },
            { onSuccess: () => form.reset(values) },
          ),
        )}
      >
        <FormField control={form.control} name="name" label="Nama cabang" />
        {update.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(update.error, "Gagal menyimpan cabang.")}
            </AlertDescription>
          </Alert>
        )}
        {update.isSuccess && !form.formState.isDirty && (
          <p role="status" className="text-sm text-muted-foreground">
            Nama cabang berhasil disimpan.
          </p>
        )}
        <Button
          type="submit"
          disabled={!form.formState.isDirty || update.isPending}
        >
          {update.isPending ? "Menyimpan..." : "Simpan perubahan"}
        </Button>
      </form>
    </SurfaceCard>
  );
}
