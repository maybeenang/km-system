import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Pencil, Trash2 } from "lucide-react";
import { PERMISSIONS } from "@bengkel/shared";
import { useClientQuery, useDeleteClientMutation } from "@/hooks/use-clients";
import { useWorkOrdersInfiniteQuery } from "@/hooks/use-work-orders";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { formatDate, formatRupiah, getInitials } from "@/lib/format";
import { getApiErrorMessage } from "@/lib/error";
import { useAuthStore } from "@/stores/auth-store";
import { EditClientSheet } from "@/components/clients/edit-client-sheet";
import {
  PaymentStatusBadge,
  WorkStatusBadge,
} from "@/components/work-orders/wo-badges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function ClientDetailPage() {
  const rawId = Number(useParams().id);
  const id = Number.isSafeInteger(rawId) && rawId > 0 ? rawId : undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const from =
    typeof location.state?.from === "string" &&
    (location.state.from === "/" ||
      location.state.from === "/clients" ||
      location.state.from.startsWith("/clients?") ||
      location.state.from === "/work-orders" ||
      location.state.from.startsWith("/work-orders?") ||
      /^\/work-orders\/[1-9]\d*$/.test(location.state.from) ||
      location.state.from === "/expenses" ||
      location.state.from.startsWith("/expenses?"))
      ? location.state.from
      : "/clients";
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEdit =
    hasPermission(PERMISSIONS.WO_ASSIGN) ||
    hasPermission(PERMISSIONS.CMS_MANAGE_ACCESS);
  const canDelete = hasPermission(PERMISSIONS.CMS_MANAGE_ACCESS);
  const [editing, setEditing] = useState(false);
  const client = useClientQuery(id);
  const branchScope = useBranchScope();
  const history = useWorkOrdersInfiniteQuery(
    { clientId: id, branchId: branchScope.branchId },
    20,
    id !== undefined && Boolean(client.data) && !!branchScope.branchId,
  );
  const remove = useDeleteClientMutation(() => navigate("/clients"));
  const workOrders = history.data?.pages.flatMap((page) => page.data) ?? [];

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <PageHeader title="Riwayat client" backTo={from} />
        {client.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat client...
          </p>
        ) : client.isError ? (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(client.error, "Gagal memuat client.")}
            </AlertDescription>
          </Alert>
        ) : !client.data ? (
          <Alert>
            <AlertDescription>Client tidak ditemukan.</AlertDescription>
          </Alert>
        ) : (
          <>
            <div className="flex flex-col items-center gap-2 py-3 text-center">
              <span
                aria-hidden="true"
                className="mb-2 flex size-16 items-center justify-center rounded-full bg-foreground text-xl font-bold text-primary"
              >
                {getInitials(client.data.name)}
              </span>
              <h1 className="font-display text-[34px] leading-none font-bold tracking-tight">
                {client.data.name}
              </h1>
              {client.data.showroomName && (
                <p className="text-sm text-muted-foreground">
                  {client.data.showroomName}
                </p>
              )}
            </div>
            <SurfaceCard className="flex flex-col gap-3 p-4 text-sm">
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted-foreground">Nomor HP</span>
                <span className="text-right font-semibold">
                  {client.data.phone || "—"}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="text-muted-foreground">Alamat</span>
                <span className="text-right font-semibold">
                  {client.data.address || "—"}
                </span>
              </div>
            </SurfaceCard>
            {canEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(true)}
              >
                <Pencil data-icon="inline-start" />
                Ubah data client
              </Button>
            )}
            <section className="flex flex-col gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold">
                  Riwayat pekerjaan
                </h2>
                <p className="text-sm text-muted-foreground">
                  Hanya pekerjaan yang dapat kamu akses.
                </p>
                {branchScope.branches.length > 1 && (
                  <Tabs
                    value={String(branchScope.branchId ?? "")}
                    onValueChange={(value) =>
                      branchScope.setBranchId(Number(value))
                    }
                  >
                    <TabsList className="max-w-full justify-start overflow-x-auto">
                      {branchScope.branches.map((branch) => (
                        <TabsTrigger
                          key={branch.id}
                          value={String(branch.id)}
                          className="shrink-0 flex-none"
                        >
                          {branch.name}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                )}
              </div>
              {history.isLoading ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Memuat riwayat...
                </p>
              ) : history.isError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    Gagal memuat riwayat pekerjaan.
                  </AlertDescription>
                </Alert>
              ) : !workOrders.length ? (
                <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
                  Belum ada pekerjaan yang dapat ditampilkan.
                </SurfaceCard>
              ) : (
                <SurfaceCard className="divide-y divide-border/60">
                  {workOrders.map((wo) => (
                    <button
                      type="button"
                      key={wo.id}
                      onClick={() =>
                        navigate(`/work-orders/${wo.id}`, {
                          state: { from: `/clients/${id}` },
                        })
                      }
                      className="flex w-full cursor-pointer items-start gap-3 p-4 text-left transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-muted/30"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(wo.createdAt)}
                        </span>
                        <span className="mt-1 block truncate text-sm font-bold">
                          {wo.vehicleInfo ||
                            wo.plateNumber ||
                            `Pekerjaan #${wo.id}`}
                        </span>
                        {wo.description && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {wo.description}
                          </span>
                        )}
                        <span className="mt-2 flex flex-wrap items-center gap-2">
                          {wo.plateNumber && (
                            <span className="rounded-md bg-foreground px-2 py-0.5 font-display text-xs font-bold text-card">
                              {wo.plateNumber}
                            </span>
                          )}
                          <WorkStatusBadge status={wo.workStatus} />
                          {wo.workStatus === "DONE" && (
                            <PaymentStatusBadge status={wo.paymentStatus} />
                          )}
                        </span>
                      </span>
                      {wo.totalAmount !== null && (
                        <span className="shrink-0 font-display text-base font-semibold tabular-nums">
                          {formatRupiah(wo.totalAmount)}
                        </span>
                      )}
                    </button>
                  ))}
                </SurfaceCard>
              )}
              {history.hasNextPage && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={history.isFetchingNextPage}
                  onClick={() => history.fetchNextPage()}
                >
                  {history.isFetchingNextPage
                    ? "Memuat..."
                    : "Muat lebih banyak"}
                </Button>
              )}
            </section>
            {remove.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {getApiErrorMessage(
                    remove.error,
                    "Gagal menghapus client. Client yang digunakan pada pekerjaan tidak dapat dihapus.",
                  )}
                </AlertDescription>
              </Alert>
            )}
            {canDelete && (
              <Button
                type="button"
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => {
                  if (
                    id &&
                    window.confirm(`Hapus client ${client.data?.name}?`)
                  )
                    remove.mutate(id);
                }}
              >
                <Trash2 data-icon="inline-start" />
                {remove.isPending ? "Menghapus..." : "Hapus client"}
              </Button>
            )}
            <EditClientSheet
              client={editing ? client.data : null}
              onClose={() => setEditing(false)}
            />
          </>
        )}
      </div>
    </div>
  );
}
