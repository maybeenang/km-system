import { useEffect, useState } from "react";
import type { FinanceFeedItem } from "@bengkel/shared";
import {
  useDeleteExpenseReceiptMutation,
  useUploadExpenseReceiptMutation,
} from "@/hooks/use-expenses";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BottomSheet,
  BottomSheetSubmit,
} from "@/components/ui/bottom-sheet";
import { PhotoInput } from "@/components/work-orders/photo-input";
import { PhotoView } from "@/components/work-orders/photo-view";

type Props = {
  expense: FinanceFeedItem | null;
  canEdit: boolean;
  onClose: () => void;
};

export function ExpenseReceiptSheet({ expense, canEdit, onClose }: Props) {
  const [cached, setCached] = useState<FinanceFeedItem | null>(expense);
  useEffect(() => {
    if (expense) setCached(expense);
  }, [expense]);
  const item = expense ?? cached;

  const [newFile, setNewFile] = useState<File | null>(null);
  const [removed, setRemoved] = useState(false);

  const uploadMutation = useUploadExpenseReceiptMutation(onClose);
  const deleteMutation = useDeleteExpenseReceiptMutation(onClose);

  useEffect(() => {
    if (expense) {
      setNewFile(null);
      setRemoved(false);
      uploadMutation.reset();
      deleteMutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expense]);

  const editable = Boolean(
    item && canEdit && item.type === "EXPENSE" && item.closingId === null,
  );
  const isBusy = uploadMutation.isPending || deleteMutation.isPending;
  const hasChanges = Boolean(
    newFile || (removed && Boolean(item?.receiptKey)),
  );

  const handleSave = () => {
    if (!item || !editable || !hasChanges) return;
    if (newFile) {
      uploadMutation.mutate({ id: item.id, photo: newFile });
      return;
    }
    if (removed && item.receiptKey) {
      deleteMutation.mutate(item.id);
    }
  };

  return (
    <BottomSheet
      open={Boolean(expense)}
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
      title="Foto struk"
      description={item?.title}
      footer={
        editable ? (
          <BottomSheetSubmit
            type="button"
            disabled={!hasChanges || isBusy}
            onClick={handleSave}
          >
            {isBusy ? "Menyimpan..." : "Simpan struk"}
          </BottomSheetSubmit>
        ) : undefined
      }
    >
      {item && (
        <div className="space-y-4">
          {(uploadMutation.isError || deleteMutation.isError) && (
            <Alert variant="destructive">
              <AlertDescription>
                {getApiErrorMessage(
                  uploadMutation.error ?? deleteMutation.error,
                  "Gagal memperbarui foto struk.",
                )}
              </AlertDescription>
            </Alert>
          )}
          {editable ? (
            <PhotoInput
              label="Foto struk (opsional)"
              storageKey={removed ? null : item.receiptKey}
              file={newFile}
              canRemove
              onFileChange={(file) => {
                setNewFile(file);
                if (file) setRemoved(false);
              }}
              onRemove={() => {
                if (newFile) setNewFile(null);
                else if (item.receiptKey) setRemoved(true);
              }}
            />
          ) : (
            <PhotoView label="Foto struk" storageKey={item.receiptKey} />
          )}
        </div>
      )}
    </BottomSheet>
  );
}
