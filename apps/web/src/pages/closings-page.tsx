import { Navigate } from "react-router-dom";
import { PERMISSIONS } from "@bengkel/shared";
import { useAuthStore } from "@/stores/auth-store";
import { useBranchScope } from "@/hooks/use-branch-scope";
import { PageHeader } from "@/components/ui/page-header";
import { ClosingsPanel } from "@/components/expenses/closings-panel";

export function ClosingsPage() {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canView = hasPermission(PERMISSIONS.REPORT_VIEW_PROFIT);
  const {
    branches,
    branchId,
    showAllOption,
    hasBranches,
    isLoading,
    isError,
    setBranchId,
  } = useBranchScope();

  if (!canView) return <Navigate to="/profile" replace />;

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <PageHeader title="Tutup buku" backTo="/profile" />
        {!hasBranches ? (
          <p className="text-sm text-muted-foreground">
            {isLoading
              ? "Memuat cabang..."
              : isError
                ? "Gagal memuat cabang."
                : "Tidak ada cabang yang tersedia untuk akun ini."}
          </p>
        ) : (
          <ClosingsPanel
            branchId={branchId}
            branches={branches}
            showAllOption={showAllOption}
            onBranchChange={setBranchId}
          />
        )}
      </div>
    </div>
  );
}
