import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  LogIn,
  LogOut,
  MapPin,
  Pause,
  Play,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  useAttendanceMeQuery,
  useCheckInMutation,
  useCheckOutMutation,
  usePauseMutation,
} from "@/hooks/use-home";
import {
  useAcceptWorkOrderMutation,
  useWorkOrdersInfiniteQuery,
} from "@/hooks/use-work-orders";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";
import { BottomNav } from "@/components/layout/bottom-nav";
import { RejectWorkOrderSheet } from "@/components/work-orders/reject-work-order-sheet";
import { CompleteWorkOrderSheet } from "@/components/work-orders/complete-work-order-sheet";
import type { WorkOrderItem } from "@/services/work-order-service";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function KaryawanHomePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { data: attendance } = useAttendanceMeQuery();
  const checkInMutation = useCheckInMutation();
  const pauseMutation = usePauseMutation();
  const checkOutMutation = useCheckOutMutation();
  const acceptWoMutation = useAcceptWorkOrderMutation();
  const [rejectingWo, setRejectingWo] = useState<WorkOrderItem | null>(null);
  const [completingWo, setCompletingWo] = useState<WorkOrderItem | null>(null);

  const { data: assignedPages } = useWorkOrdersInfiniteQuery(
    { workStatus: "PENDING", assignedTo: user?.id },
    10
  );
  const { data: doingPages } = useWorkOrdersInfiniteQuery(
    { workStatus: "DOING", assignedTo: user?.id },
    10
  );
  const { data: donePages } = useWorkOrdersInfiniteQuery(
    { workStatus: "DONE", assignedTo: user?.id },
    10
  );

  const assignedWos = assignedPages?.pages.flatMap((p) => p.data) ?? [];
  const doingWos = doingPages?.pages.flatMap((p) => p.data) ?? [];
  const doneWos = donePages?.pages.flatMap((p) => p.data) ?? [];

  if (!user) return null;

  const defaultBranchId = user.branchIds[0] ?? 1;
  const status = attendance?.status ?? "CHECKED_OUT";

  return (
    <div className="min-h-screen bg-background px-5 pt-6 pb-28">
      <div className="mx-auto w-full max-w-md space-y-6">
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Selamat pagi,</p>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              {user.name}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => navigate("/profile")}
            aria-label="Profil"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-bold text-primary cursor-pointer"
          >
            {getInitials(user.name)}
          </button>
        </header>

        {/* Attendance Card */}
        <SurfaceCard className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                status === "CHECKED_IN"
                  ? "bg-primary/30 text-foreground"
                  : status === "PAUSED"
                    ? "bg-muted text-foreground"
                    : "bg-muted text-muted-foreground"
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  status === "CHECKED_IN"
                    ? "bg-foreground"
                    : "bg-muted-foreground"
                )}
              />
              {status === "CHECKED_IN"
                ? "Sedang bertugas"
                : status === "PAUSED"
                  ? "Sedang jeda"
                  : "Belum bertugas"}
            </span>
          </div>

          <div className="flex items-baseline gap-3">
            <span className="text-4xl font-extrabold text-muted-foreground">
              {doneWos.length}
            </span>
            <div>
              <p className="text-sm font-bold text-foreground">
                Selesai bulan ini
              </p>
              <p className="text-xs text-muted-foreground">
                Periode berjalan
              </p>
            </div>
          </div>

          {status === "CHECKED_OUT" ? (
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={checkInMutation.isPending}
              onClick={() => checkInMutation.mutate(defaultBranchId)}
            >
              <LogIn className="h-5 w-5" />
              <span>
                {checkInMutation.isPending
                  ? "Memproses..."
                  : "Check-in sekarang"}
              </span>
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1"
                disabled={pauseMutation.isPending}
                onClick={() => pauseMutation.mutate()}
              >
                {status === "PAUSED" ? (
                  <>
                    <Play className="h-4 w-4" />
                    <span>Lanjut</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>Jeda</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="lg"
                className="flex-1"
                disabled={checkOutMutation.isPending}
                onClick={() => checkOutMutation.mutate()}
              >
                <LogOut className="h-4 w-4" />
                <span>Check-out</span>
              </Button>
            </div>
          )}

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>
              {status === "CHECKED_IN"
                ? "Pelacakan lokasi aktif"
                : status === "PAUSED"
                  ? "Pelacakan lokasi dijeda"
                  : "Lokasi baru dibagikan setelah kamu check-in"}
            </span>
          </div>
        </SurfaceCard>

        {/* Tugas: menunggu konfirmasi + sedang dikerjakan */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-foreground">Tugas</h2>
            {assignedWos.length + doingWos.length > 0 && (
              <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-bold text-card">
                {assignedWos.length + doingWos.length}
              </span>
            )}
          </div>

          {assignedWos.length + doingWos.length === 0 ? (
            <SurfaceCard className="p-5 text-sm text-muted-foreground">
              Belum ada tugas baru. Check-in dulu, lalu terima tugas atau mulai
              pekerjaan lewat tombol tambah.
            </SurfaceCard>
          ) : (
            <div className="space-y-3">
              {doingWos.map((wo) => (
                <SurfaceCard key={wo.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-primary/30 px-2.5 py-0.5 text-xs font-semibold text-foreground">
                      Sedang dikerjakan
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{wo.id}
                    </span>
                  </div>
                  <div>
                    <p className="text-base font-bold text-foreground">
                      {wo.plateNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {wo.vehicleInfo || wo.description || "-"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="w-full"
                    onClick={() => setCompletingWo(wo)}
                  >
                    <span>Selesaikan</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </SurfaceCard>
              ))}
              {assignedWos.map((wo) => (
                <SurfaceCard key={wo.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                      Menunggu konfirmasi
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{wo.id}
                    </span>
                  </div>
                  <div>
                    <p className="text-base font-bold text-foreground">
                      {wo.plateNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {wo.vehicleInfo || wo.description || "-"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      disabled={acceptWoMutation.isPending}
                      onClick={() => setRejectingWo(wo)}
                    >
                      Tolak
                    </Button>
                    <Button
                      type="button"
                      className="flex-1"
                      disabled={acceptWoMutation.isPending}
                      onClick={() => acceptWoMutation.mutate(wo.id)}
                    >
                      <span>Terima tugas</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          )}
        </section>
      </div>

      <BottomNav />

      <RejectWorkOrderSheet
        workOrder={rejectingWo}
        onClose={() => setRejectingWo(null)}
      />
      <CompleteWorkOrderSheet
        workOrder={completingWo}
        onClose={() => setCompletingWo(null)}
      />
    </div>
  );
}
