import { useNavigate, useParams } from "react-router-dom";
import { useBranchQuery, useDeleteBranchMutation } from "@/hooks/use-branches";
import { useAllUsersQuery, useUpdateUserMutation } from "@/hooks/use-users";
import { getApiErrorMessage } from "@/lib/error";
import { BranchDetailsForm } from "@/components/branches/branch-details-form";
import { AllocationEditor } from "@/components/branches/allocation-editor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Switch } from "@/components/ui/switch";

export function BranchDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const branch = useBranchQuery(id);
  const users = useAllUsersQuery();
  const updateUser = useUpdateUserMutation();
  const deleteBranch = useDeleteBranchMutation(() =>
    navigate("/settings/branches"),
  );
  const members =
    users.data?.filter((user) => user.branchIds.includes(id)).length ?? 0;

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <PageHeader title="Detail cabang" backTo="/settings/branches" />
        {branch.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat cabang...
          </p>
        ) : branch.isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(branch.error, "Gagal memuat cabang.")}
            </AlertDescription>
          </Alert>
        ) : !branch.data ? (
          <Alert>
            <AlertDescription>
              Cabang tidak ditemukan atau tidak tersedia untuk akun ini.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground">
                CABANG #{branch.data.id}
              </p>
              <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
                {branch.data.name}
              </h1>
            </div>
            <BranchDetailsForm key={branch.data.id} branch={branch.data} />
            <AllocationEditor branchId={branch.data.id} />
            <section className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h2 className="text-base font-bold">User cabang</h2>
                <p className="text-sm text-muted-foreground">
                  {users.data ? `${members} user terhubung. ` : ""}Aktifkan
                  switch untuk menghubungkan user ke cabang ini.
                </p>
              </div>
              {users.isLoading ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Memuat user...
                </p>
              ) : users.isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    {getApiErrorMessage(users.error, "Gagal memuat user.")}
                  </AlertDescription>
                </Alert>
              ) : users.data?.length === 0 ? (
                <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
                  Belum ada user.
                </SurfaceCard>
              ) : (
                <SurfaceCard className="divide-y divide-border/60">
                  {users.data?.map((user) => (
                    <div key={user.id} className="flex items-center gap-3 p-4">
                      <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold"
                      >
                        {user.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">
                          {user.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          @{user.username} · {user.roleName}
                        </p>
                        {!user.isActive && (
                          <Badge variant="neutral">Akun nonaktif</Badge>
                        )}
                      </div>
                      <Switch
                        aria-label={`Hubungkan ${user.name} ke cabang ${branch.data?.name}`}
                        checked={user.branchIds.includes(id)}
                        disabled={updateUser.isPending}
                        onCheckedChange={(checked) =>
                          updateUser.mutate({
                            id: user.id,
                            payload: {
                              branchIds: checked
                                ? [...user.branchIds, id]
                                : user.branchIds.filter(
                                    (branchId) => branchId !== id,
                                  ),
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </SurfaceCard>
              )}
              {updateUser.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {getApiErrorMessage(
                      updateUser.error,
                      "Gagal mengubah user cabang.",
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </section>
            {deleteBranch.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {getApiErrorMessage(
                    deleteBranch.error,
                    "Gagal menghapus cabang.",
                  )}
                </AlertDescription>
              </Alert>
            )}
            <Button
              variant="destructive"
              disabled={deleteBranch.isPending}
              onClick={() => {
                if (window.confirm(`Hapus cabang ${branch.data?.name}?`))
                  deleteBranch.mutate(id);
              }}
            >
              {deleteBranch.isPending ? "Menghapus..." : "Hapus cabang"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
