import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import type { Branch } from "@/services/branch-service";
import { useBranchesInfiniteQuery } from "@/hooks/use-branches";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { CreateBranchSheet } from "@/components/branches/create-branch-sheet";
import { EditBranchSheet } from "@/components/branches/edit-branch-sheet";

export function BranchesPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  const {
    data,
    isLoading,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useBranchesInfiniteQuery(20);

  const branches = data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="space-y-1">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Cabang
          </h1>
          <p className="text-sm text-muted-foreground">
            {branches.length} cabang terdaftar
          </p>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat cabang...
          </p>
        ) : branches.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Belum ada cabang.
          </SurfaceCard>
        ) : (
          <SurfaceCard className="divide-y divide-border/60">
            {branches.map((branch) => (
              <button
                key={branch.id}
                type="button"
                onClick={() => setEditingBranch(branch)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
              >
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm font-bold text-foreground">
                    {branch.name}
                  </p>
                  <span className="inline-block rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                    ID #{branch.id}
                  </span>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </SurfaceCard>
        )}

        {hasNextPage && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={isFetchingNextPage}
            onClick={() => fetchNextPage()}
          >
            {isFetchingNextPage ? "Memuat..." : "Muat lebih banyak"}
          </Button>
        )}

        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() => setShowCreate(true)}
        >
          <Plus className="h-5 w-5" />
          <span>Tambah cabang</span>
        </Button>

        <CreateBranchSheet open={showCreate} onOpenChange={setShowCreate} />
        <EditBranchSheet
          branch={editingBranch}
          onClose={() => setEditingBranch(null)}
        />
      </div>
    </div>
  );
}
