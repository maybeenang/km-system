import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import type { Branch } from "@/services/branch-service";
import {
  useDeleteBranchMutation,
  useUpdateBranchMutation,
} from "@/hooks/use-branches";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { BottomSheet, BottomSheetForm } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";

const branchSchema = z.object({
  name: z.string().min(1, "Nama cabang wajib diisi"),
});

type BranchFormValues = z.infer<typeof branchSchema>;

type EditBranchSheetProps = {
  branch: Branch | null;
  onClose: () => void;
};

export function EditBranchSheet({ branch, onClose }: EditBranchSheetProps) {
  const form = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    defaultValues: { name: "" },
  });

  const updateMutation = useUpdateBranchMutation(onClose);
  const deleteMutation = useDeleteBranchMutation(onClose);

  useEffect(() => {
    if (branch) {
      form.reset({ name: branch.name });
      updateMutation.reset();
      deleteMutation.reset();
    }
  }, [branch]);

  return (
    <BottomSheet
      open={Boolean(branch)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Ubah cabang"
      description={branch ? `ID #${branch.id}` : undefined}
      footer={
        branch ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate(branch.id)}
              aria-label="Hapus cabang"
            >
              <Trash2 className="h-5 w-5" />
            </Button>
            <Button
              type="submit"
              form="edit-branch-form"
              size="lg"
              className="flex-1"
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? "Menyimpan..." : "Simpan cabang"}
            </Button>
          </div>
        ) : undefined
      }
    >
      {branch && (
        <BottomSheetForm
          id="edit-branch-form"
          onSubmit={form.handleSubmit((v) =>
            updateMutation.mutate({ id: branch.id, name: v.name }),
          )}
        >
          {(updateMutation.isError || deleteMutation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  updateMutation.error || deleteMutation.error,
                  "Gagal memproses cabang.",
                )}
              </AlertDescription>
            </Alert>
          )}
          <FormField
            control={form.control}
            name="name"
            label="Nama cabang"
            placeholder="Nama cabang"
          />
        </BottomSheetForm>
      )}
    </BottomSheet>
  );
}
