import { useState } from "react";
import { ChevronRight, Info, Plus } from "lucide-react";
import type { RoleItem } from "@/services/user-service";
import { usePermissionsQuery, useRolesQuery } from "@/hooks/use-users";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { CreateRoleSheet } from "@/components/roles/create-role-sheet";
import { EditRolePermissionsSheet } from "@/components/roles/edit-role-permissions-sheet";

export function RolesPage() {
  const [showCreate, setShowCreate] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const { data: roles = [], isLoading: loadingRoles } = useRolesQuery();
  const { data: permissions = [] } = usePermissionsQuery();

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto w-full max-w-md space-y-5">
        <PageHeader title="" backTo="/settings" />

        <div className="space-y-1.5">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Role
          </h1>
          <p className="text-sm text-muted-foreground">
            Template permission. Pengecualian per orang diatur di halaman user.
          </p>
        </div>

        {loadingRoles ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Memuat role...
          </p>
        ) : (
          <SurfaceCard className="divide-y divide-border/60">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => setEditingRole(role)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-muted/30 cursor-pointer first:rounded-t-[22px] last:rounded-b-[22px]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-foreground">
                      {role.name}
                    </p>
                    {["super-admin", "owner", "karyawan"].includes(
                      role.name,
                    ) && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        Sistem
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-foreground">
                    {role.permissionIds.length} dari {permissions.length}{" "}
                    permission
                  </p>
                  {role.description && (
                    <p className="text-xs text-muted-foreground">
                      {role.description}
                    </p>
                  )}
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </SurfaceCard>
        )}

        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={() => setShowCreate(true)}
        >
          <Plus className="h-5 w-5" />
          <span>Tambah role</span>
        </Button>

        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Role sistem tidak bisa dihapus. Role buatan sendiri dapat dihapus
            jika tidak digunakan user.
          </p>
        </div>

        <CreateRoleSheet
          open={showCreate}
          onOpenChange={setShowCreate}
          permissions={permissions}
        />
        <EditRolePermissionsSheet
          role={editingRole}
          permissions={permissions}
          onClose={() => setEditingRole(null)}
        />
      </div>
    </div>
  );
}
