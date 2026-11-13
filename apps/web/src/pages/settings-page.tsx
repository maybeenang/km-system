import { useNavigate } from "react-router-dom";
import {
  Building2,
  Database,
  History,
  KeyRound,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { SettingsMenuItem } from "@/components/ui/settings-menu-item";

export function SettingsPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <PageHeader title="" backTo="/profile" />

        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Kontrol sistem
          </h1>
          <p className="text-sm text-muted-foreground">
            Pengaturan ini berlaku untuk semua cabang.
          </p>
        </div>

        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-foreground">Data dasar</h2>
          <SurfaceCard className="divide-y divide-border/60">
            <SettingsMenuItem
              icon={Database}
              title="CMS"
              description="Kelola pengaturan dinamis aplikasi & opsi form"
              onClick={() => navigate("/settings/cms")}
            />
            <SettingsMenuItem
              icon={Building2}
              title="Cabang"
              description="Kelola daftar cabang bengkel"
              onClick={() => navigate("/settings/branches")}
            />
          </SurfaceCard>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-foreground">Hak akses</h2>
          <SurfaceCard className="divide-y divide-border/60">
            <SettingsMenuItem
              icon={Users}
              title="User"
              description="Kelola akun, cabang, dan permission langsung"
              onClick={() => navigate("/settings/users")}
            />
            <SettingsMenuItem
              icon={ShieldCheck}
              title="Role"
              description="Atur permission bawaan per role"
              onClick={() => navigate("/settings/roles")}
            />
            <SettingsMenuItem
              icon={KeyRound}
              title="Permission"
              description="Daftar hak akses sistem"
              onClick={() => navigate("/settings/permissions")}
            />
          </SurfaceCard>
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-foreground">Pemantauan</h2>
          <SurfaceCard>
            <SettingsMenuItem
              icon={History}
              title="Audit log"
              description="Catatan permanen aktivitas sistem"
              onClick={() => navigate("/settings/audit-logs")}
            />
          </SurfaceCard>
        </section>
      </div>
    </div>
  );
}
