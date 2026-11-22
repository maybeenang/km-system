import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Trash2 } from "lucide-react";
import type { SettingItem } from "@/services/settings-service";
import { useDeleteSettingKeyMutation, useDeleteSettingValueMutation, useUpsertSettingValueMutation } from "@/hooks/use-settings";
import { getApiErrorMessage } from "@/lib/error";
import { Button } from "@/components/ui/button";
import { BottomSheet, BottomSheetForm } from "@/components/ui/bottom-sheet";
import { FormField } from "@/components/ui/form-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DynamicSettingInput } from "@/components/cms/dynamic-setting-input";

const valueSchema = z.object({ value: z.string() });
export function EditValueSheet({ item, branchId, branchName, onClose }: { item: SettingItem | null; branchId?: number; branchName: string; onClose: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const form = useForm<z.infer<typeof valueSchema>>({ resolver: zodResolver(valueSchema), defaultValues: { value: "" } });
  const mutation = useUpsertSettingValueMutation(onClose);
  const deleteKey = useDeleteSettingKeyMutation(onClose);
  const deleteValue = useDeleteSettingValueMutation(onClose);
  useEffect(() => { if (item) { form.reset({ value: item.rawValue ?? "" }); setConfirmDelete(false); mutation.reset(); deleteKey.reset(); deleteValue.reset(); } }, [item, branchId, form.reset]);
  return <BottomSheet open={!!item && !!branchId} onOpenChange={(open) => { if (!open) onClose(); }} title={item?.label ?? "Pengaturan"} description={`${item?.key ?? ""} · ${branchName}`}>
    {item && branchId && <BottomSheetForm onSubmit={form.handleSubmit(({ value }) => mutation.mutate({ key: item.key, value, branchId }))}>
      {item.isLocked && <Alert><AlertDescription>Pengaturan ini terkunci dan tidak dapat diubah.</AlertDescription></Alert>}
      {(mutation.isError || deleteValue.isError || deleteKey.isError) && <Alert variant="destructive"><AlertDescription>{getApiErrorMessage(mutation.error ?? deleteValue.error ?? deleteKey.error, "Gagal menyimpan perubahan.")}</AlertDescription></Alert>}
      <p className="text-xs text-muted-foreground">{item.isBranchOverride ? "Nilai khusus cabang" : "Menggunakan nilai bawaan"}</p>
      <FormField control={form.control} name="value" label="Nilai" renderInput={({ field }) => <DynamicSettingInput type={item.type} value={field.value} onChange={field.onChange} disabled={item.isLocked} />} />
      {!item.isLocked && <div className="flex gap-2"><Button type="submit" className="flex-1" disabled={mutation.isPending}>{mutation.isPending ? "Menyimpan..." : "Simpan untuk cabang"}</Button>{item.isBranchOverride && <Button type="button" variant="outline" disabled={deleteValue.isPending} onClick={() => deleteValue.mutate({ key: item.key, branchId })}>Gunakan bawaan</Button>}</div>}
      {!item.isSystem && !item.isLocked && <div className="space-y-2 border-t pt-4">{confirmDelete ? <><p className="text-sm text-muted-foreground">Menghapus definisi ini juga menghapus nilainya di cabang lain.</p><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setConfirmDelete(false)}>Batal</Button><Button type="button" variant="destructive" disabled={deleteKey.isPending} onClick={() => deleteKey.mutate(item.key)}>Ya, hapus definisi</Button></div></> : <Button type="button" variant="outline" onClick={() => setConfirmDelete(true)}><Trash2 />Hapus definisi CMS</Button>}</div>}
    </BottomSheetForm>}
  </BottomSheet>;
}
