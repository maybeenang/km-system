import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import type { SettingItem } from "@/services/settings-service";
import {
  useDeleteSettingKeyMutation,
  useDeleteSettingValueMutation,
  useUpsertSettingValueMutation,
} from "@/hooks/use-settings";
import { useSettingOverridesQuery } from "@/hooks/use-settings";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DynamicSettingInput } from "@/components/cms/dynamic-setting-input";

type EditValueSheetProps = {
  item: SettingItem | null;
  onClose: () => void;
};

/**
 * Shows ALL values at once: the global value plus one editable row per
 * branch. Empty branch input = use the effective (inherited) value shown
 * as placeholder; saving creates/updates that branch's override, and an
 * existing override can be deleted to fall back to global.
 */
export function EditValueSheet({ item, onClose }: EditValueSheetProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Draft values: "global" and per-branch drafts ("" = untouched).
  const [globalDraft, setGlobalDraft] = useState("");
  const [branchDrafts, setBranchDrafts] = useState<Record<number, string>>({});

  const mutation = useUpsertSettingValueMutation();
  const deleteMutation = useDeleteSettingKeyMutation(onClose);
  const deleteValueMutation = useDeleteSettingValueMutation();

  const { data: branchPages } = useBranchesInfiniteQuery(100);
  const branches = branchPages?.pages.flatMap((p) => p.data) ?? [];
  const { data: overrides = [] } = useSettingOverridesQuery();

  // Effective values for this key, computed from global + overrides.
  const overrideMap = new Map<number, string>();
  for (const o of overrides) {
    if (item && o.key === item.key && o.branchId !== null) {
      overrideMap.set(o.branchId, o.value);
    }
  }

  useEffect(() => {
    if (item) {
      setConfirmDelete(false);
      setGlobalDraft(item.rawValue ?? "");
      setBranchDrafts({});
      mutation.reset();
      deleteMutation.reset();
      deleteValueMutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  const isLocked = Boolean(item?.isLocked);
  const isJson = item?.type === "json";

  const setDraft = (branchId: number | null, value: string) => {
    if (branchId === null) setGlobalDraft(value);
    else setBranchDrafts((prev) => ({ ...prev, [branchId]: value }));
  };

  const getDraft = (branchId: number | null) =>
    branchId === null ? globalDraft : (branchDrafts[branchId] ?? "");

  const save = (branchId: number | null) => {
    if (!item) return;
    mutation.mutate({
      key: item.key,
      value: getDraft(branchId),
      branchId,
    });
  };

  if (!item) {
    return (
      <BottomSheet open={false} onOpenChange={() => onClose()} title="">
        <span />
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={item.label}
      description={item.key}
    >
      <div className="space-y-4 pt-2">
        {mutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(mutation.error, "Gagal menyimpan perubahan.")}
            </AlertDescription>
          </Alert>
        )}
        {deleteValueMutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(
                deleteValueMutation.error,
                "Gagal menghapus override.",
              )}
            </AlertDescription>
          </Alert>
        )}
        {isLocked && (
          <Alert>
            <AlertDescription>
              Pengaturan ini terkunci dan tidak dapat diubah.
            </AlertDescription>
          </Alert>
        )}

        {/* Global row */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">
              Global
            </span>
            <span className="text-[10px] font-medium text-muted-foreground">
              semua cabang
            </span>
          </div>
          <DynamicSettingInput
            type={item.type}
            value={globalDraft}
            onChange={(v) => setDraft(null, v)}
            disabled={isLocked}
          />
          {!isLocked && (
            <Button
              type="button"
              size="sm"
              className="w-full"
              disabled={mutation.isPending}
              onClick={() => save(null)}
            >
              {mutation.isPending && mutation.variables?.branchId === null
                ? "Menyimpan..."
                : "Simpan global"}
            </Button>
          )}
        </div>

        {/* Per-branch rows */}
        <div className="space-y-3">
          {branches.map((b) => {
            const hasOverride = overrideMap.has(b.id);
            const effective = overrideMap.get(b.id) ?? globalDraft;
            const draft = getDraft(b.id);
            return (
              <div key={b.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">
                    {b.name}
                  </span>
                  <span
                    className={
                      hasOverride
                        ? "rounded-md bg-primary/20 px-2 py-0.5 text-[10px] font-bold text-foreground"
                        : "text-[10px] font-medium text-muted-foreground"
                    }
                  >
                    {hasOverride ? "Override" : "ikut global"}
                  </span>
                </div>
                <DynamicSettingInput
                  type={item.type}
                  value={draft === "" ? effective : draft}
                  onChange={(v) => setDraft(b.id, v)}
                  disabled={isLocked}
                />
                {!isLocked && (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="flex-1"
                      disabled={mutation.isPending}
                      onClick={() => save(b.id)}
                    >
                      {mutation.isPending && mutation.variables?.branchId === b.id
                        ? "Menyimpan..."
                        : hasOverride
                          ? "Update override"
                          : "Buat override"}
                    </Button>
                    {hasOverride && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Hapus override ${b.name}`}
                        disabled={deleteValueMutation.isPending}
                        onClick={() =>
                          deleteValueMutation.mutate(
                            { key: item.key, branchId: b.id },
                            {
                              onSuccess: () => setBranchDrafts((prev) => {
                                const next = { ...prev };
                                delete next[b.id];
                                return next;
                              }),
                            },
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isJson && !isLocked && (
          <p className="text-xs text-muted-foreground">
            Untuk data list, override per cabang mengganti seluruh daftar.
          </p>
        )}

        {/* Delete key — only for non-system, non-locked keys. */}
        {!item.isSystem && !item.isLocked && (
          <div className="pt-1">
            {confirmDelete ? (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  disabled={deleteMutation.isPending}
                  onClick={() => setConfirmDelete(false)}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="flex-1"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(item.key)}
                >
                  {deleteMutation.isPending ? "Menghapus..." : "Ya, hapus"}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" />
                <span>Hapus data CMS</span>
              </Button>
            )}
          </div>
        )}
        {deleteMutation.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(deleteMutation.error, "Gagal menghapus data CMS.")}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </BottomSheet>
  );
}
