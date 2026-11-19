import { LockKeyhole } from "lucide-react";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { PageHeader } from "@/components/ui/page-header";

export function ForgotPasswordPage() {
  return (
    <main className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <PageHeader title="Lupa sandi" backTo="/login" />
        <div className="flex flex-col gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/20 text-foreground">
            <LockKeyhole />
          </span>
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight">
            Atur ulang sandi
          </h1>
          <p className="text-sm text-muted-foreground">
            Masukkan email yang terdaftar pada akunmu untuk menerima kode
            verifikasi.
          </p>
        </div>
        <ForgotPasswordForm />
      </div>
    </main>
  );
}
