import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
} from "lucide-react";
import type { PwaInstallModel } from "@/hooks/use-pwa-install";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/surface-card";

export function PwaInstallGate({ pwa }: { pwa: PwaInstallModel }) {
  const isIos = pwa.platform === "ios";

  return (
    <main className="flex min-h-screen flex-col bg-background px-5 pt-14 pb-10 sm:justify-center">
      <div className="mx-auto w-full max-w-sm space-y-7">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-13 items-center justify-center rounded-lg border-2 border-foreground bg-primary font-display text-xl font-bold text-primary-foreground">
            KM
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            KM-System
          </span>
        </div>

        {/* Heading */}
        <div className="space-y-2">
          <h1 className="font-display text-[38px] leading-[1.05] font-bold tracking-tight text-foreground">
            Instal aplikasi untuk mulai bertugas
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            KM-System hanya dapat digunakan melalui aplikasi PWA yang terinstal
            di perangkatmu, bukan dari tab browser.
          </p>
        </div>

        {pwa.justInstalled && (
          <Alert>
            <CheckCircle2 />
            <AlertTitle>Aplikasi sudah terpasang</AlertTitle>
            <AlertDescription>
              Tutup tab browser ini lalu buka ikon <strong>BengkelERP</strong>{" "}
              dari layar utama (Home Screen) perangkatmu.
            </AlertDescription>
          </Alert>
        )}

        {pwa.canPromptInstall && (
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={pwa.isInstalling}
            onClick={() => void pwa.promptInstall()}
          >
            <Download className="h-5 w-5" />
            <span>
              {pwa.isInstalling ? "Memasang..." : "Instal aplikasi sekarang"}
            </span>
          </Button>
        )}

        <SurfaceCard className="divide-y divide-border/60 p-4">
          {isIos ? (
            <>
              <div className="flex items-start gap-3.5 pb-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                  <Share className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground">
                    1. Ketuk tombol Bagikan (Share)
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Tekan ikon Bagikan di bilah bawah atau atas browser Safari.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 py-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                  <PlusSquare className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground">
                    2. Pilih "Tambah ke Layar Utama"
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Gulir menu lalu pilih{" "}
                    <strong>Add to Home Screen / Tambah ke Layar Utama</strong>{" "}
                    dan ketuk <strong>Tambah</strong>.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 pt-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground">
                    3. Buka dari Layar Utama
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Buka ikon aplikasi <strong>BengkelERP</strong> dari Home
                    Screen untuk masuk dan mulai bertugas.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3.5 pb-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                  {pwa.canPromptInstall ? (
                    <Download className="h-5 w-5" />
                  ) : (
                    <MoreVertical className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground">
                    {pwa.canPromptInstall
                      ? "1. Tekan tombol Instal di atas"
                      : "1. Buka menu browser"}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {pwa.canPromptInstall
                      ? 'Ketuk tombol "Instal aplikasi sekarang" lalu konfirmasi pemasangan.'
                      : "Ketuk ikon titik tiga (⋮) di pojok kanan atas atau ikon instal di bilah alamat browser."}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 py-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                  <PlusSquare className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground">
                    2. Pilih "Instal aplikasi"
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Pilih{" "}
                    <strong>Instal aplikasi / Tambahkan ke layar utama</strong>{" "}
                    pada dialog yang muncul.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5 pt-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground">
                    3. Buka aplikasi dari Home Screen
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Setelah terpasang, buka aplikasi <strong>BengkelERP</strong>{" "}
                    dari layar utama perangkatmu.
                  </p>
                </div>
              </div>
            </>
          )}
        </SurfaceCard>
      </div>
    </main>
  );
}
