import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import type { UserItem } from "@/services/user-service";
import { useUsersInfiniteQuery } from "@/hooks/use-users";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { Badge } from "@/components/ui/badge";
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
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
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
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
              >
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-foreground">
                  {u.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold text-foreground">
                      {u.name}
                    </p>
                    <Badge variant={u.isActive ? "success" : "neutral"}>
                      {u.isActive ? "Aktif" : "Nonaktif"}
                    </Badge>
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
