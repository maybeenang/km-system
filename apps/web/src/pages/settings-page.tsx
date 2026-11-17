import { useNavigate } from "react-router-dom";
import {
  Building2,
  Database,
  History,
  KeyRound,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { SurfaceCard } from "@/components/ui/surface-card";
import { SettingsMenuItem } from "@/components/ui/settings-menu-item";

type SettingsSection = {
  title: string;
  items: Array<{
    icon: LucideIcon;
    title: string;
    description: string;
    path: string;
  }>;
};

const SETTINGS_SECTIONS: SettingsSection[] = [
  {
    title: "Data dasar",
    items: [
      {
        icon: Database,
        title: "CMS",
        description: "Kelola pengaturan dinamis aplikasi & opsi form",
        path: "/settings/cms",
      },
      {
        icon: Building2,
        title: "Cabang",
        description: "Kelola daftar cabang bengkel",
        path: "/settings/branches",
      },
    ],
  },
  {
    title: "Hak akses",
    items: [
      {
        icon: KeyRound,
        title: "Permission",
        description: "Daftar hak akses sistem",
        path: "/settings/permissions",
      },
      {
        icon: ShieldCheck,
        title: "Role",
        description: "Atur permission bawaan per role",
        path: "/settings/roles",
      },
      {
        icon: Users,
        title: "User",
        description: "Kelola akun, cabang, dan permission langsung",
        path: "/settings/users",
      },
    ],
  },
  {
    title: "Pemantauan",
    items: [
      {
        icon: History,
        title: "Audit log",
        description: "Catatan permanen aktivitas sistem",
        path: "/settings/audit-logs",
      },
    ],
  },
];

export function SettingsPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background px-5 pt-4 pb-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <PageHeader title="" backTo="/profile" />

        <div className="space-y-1.5">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Kontrol sistem
          </h1>
          <p className="text-sm text-muted-foreground">
            Pengaturan ini berlaku untuk semua cabang.
          </p>
        </div>

        {SETTINGS_SECTIONS.map((section) => (
          <section key={section.title} className="space-y-2.5">
            <h2 className="text-base font-bold tracking-tight text-foreground">
              {section.title}
            </h2>
            <SurfaceCard className="divide-y divide-border/60">
              {section.items.map((item) => (
                <SettingsMenuItem
                  key={item.path}
                  icon={item.icon}
                  title={item.title}
                  description={item.description}
                  onClick={() => navigate(item.path)}
                />
              ))}
            </SurfaceCard>
          </section>
        ))}
      </div>
    </div>
  );
}
