import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useCreateBranchMutation } from "@/hooks/use-branches";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";

const branchSchema = z.object({
  name: z.string().min(1, "Nama cabang wajib diisi"),
});

type BranchFormValues = z.infer<typeof branchSchema>;

type CreateBranchSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function CreateBranchSheet({
  open,
  onOpenChange,
}: CreateBranchSheetProps) {
  const form = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    defaultValues: { name: "" },
  });

  const mutation = useCreateBranchMutation(() => {
    form.reset();
    onOpenChange(false);
  });

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Tambah cabang"
      footer={
        <Button
          type="submit"
          form="create-branch-form"
          size="lg"
          className="w-full"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Menyimpan..." : "Simpan cabang"}
        </Button>
      }
    >
      <form
        id="create-branch-form"
        onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
        className="space-y-4 pt-2"
      >
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menambah cabang.")}
            </AlertDescription>
          </Alert>
        )}
        <FormField
          control={form.control}
          name="name"
          label="Nama cabang"
          placeholder="Cabang C — Bekasi"
        />
      </form>
    </BottomSheet>
  );
}
