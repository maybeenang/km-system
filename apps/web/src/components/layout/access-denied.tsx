import { PageRefreshButton } from "@/components/layout/page-refresh";
import { LockKeyhole } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function AccessDenied() {
  const navigate = useNavigate();

  return (
    <main className="min-h-screen bg-background px-5 pt-6 pb-10">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight text-foreground">
            Akses ditolak
          </h1>
          <PageRefreshButton />
        </div>
        <Alert>
          <LockKeyhole />
          <AlertTitle>Halaman tidak dapat diakses</AlertTitle>
          <AlertDescription>
            Akun Anda tidak memiliki izin untuk membuka halaman ini. Hubungi
            administrator jika Anda memerlukan akses.
          </AlertDescription>
        </Alert>
        <Button
          type="button"
          size="lg"
          onClick={() => navigate("/", { replace: true })}
        >
          Kembali ke beranda
        </Button>
      </div>
    </main>
  );
}
