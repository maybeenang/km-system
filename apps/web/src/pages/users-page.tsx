import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UserItem } from "@/services/user-service";
import { useUsersInfiniteQuery } from "@/hooks/use-users";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { CreateUserSheet } from "@/components/users/create-user-sheet";
import { EditUserSheet } from "@/components/users/edit-user-sheet";

export function UsersPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);

  const {
    data,
    isLoading,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useUsersInfiniteQuery(20);

  const users = data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            User
          </h1>
          <p className="text-sm text-muted-foreground">
            {users.length} user terdaftar
          </p>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat user...
          </p>
        ) : users.length === 0 ? (
          <SurfaceCard className="p-6 text-center text-sm text-muted-foreground">
            Belum ada user.
          </SurfaceCard>
        ) : (
          <SurfaceCard className="divide-y divide-border/60">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setEditingUser(u)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold text-foreground">
                      {u.name}
                    </p>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        u.isActive
                          ? "bg-primary/30 text-foreground"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {u.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    @{u.username} · {u.roleName}
                  </p>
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
          <span>Tambah user</span>
        </Button>

        <CreateUserSheet open={showCreate} onOpenChange={setShowCreate} />
        <EditUserSheet
          user={editingUser}
          onClose={() => setEditingUser(null)}
        />
      </div>
    </div>
  );
}
