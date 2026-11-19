import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LockKeyhole } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { passwordChangeConfirmSchema } from "@bengkel/shared";
import {
  useConfirmPasswordChange,
  useRequestPasswordChange,
} from "@/hooks/use-password-change";
import { getApiErrorMessage } from "@/lib/error";
import { useAuthStore } from "@/stores/auth-store";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { PageHeader } from "@/components/ui/page-header";

const schema = passwordChangeConfirmSchema
  .extend({ confirmPassword: z.string() })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Sandi belum sama",
  });
type Values = z.infer<typeof schema>;

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const clearSession = useAuthStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  const [destination, setDestination] = useState<string | null>(null);
  const request = useRequestPasswordChange();
  const confirm = useConfirmPasswordChange(() => {
    navigate("/login", { replace: true, state: { passwordChanged: true } });
    queryClient.clear();
    clearSession();
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { code: "", newPassword: "", confirmPassword: "" },
  });

  return (
    <main className="min-h-screen bg-background px-5 pt-4 pb-12">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <PageHeader title="Ganti sandi" backTo="/profile" />
        <div className="flex flex-col gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/20 text-foreground">
            <LockKeyhole />
          </span>
          <h1 className="font-display text-[34px] leading-none font-bold tracking-tight">
            Buat sandi baru
          </h1>
          <p className="text-sm text-muted-foreground">
            Kami akan mengirim kode verifikasi ke email yang terdaftar pada
            akunmu.
          </p>
        </div>
        {request.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {getApiErrorMessage(request.error, "Gagal mengirim kode.")}
            </AlertDescription>
          </Alert>
        )}
        {destination && (
          <Alert>
            <AlertDescription>
              Kode dikirim ke {destination}. Kode berlaku 10 menit.
            </AlertDescription>
          </Alert>
        )}
        {!destination ? (
          <Button
            type="button"
            size="lg"
            disabled={request.isPending}
            onClick={() =>
              request.mutate(undefined, {
                onSuccess: (data) => setDestination(data.destination),
              })
            }
          >
            {request.isPending ? "Mengirim..." : "Kirim kode verifikasi"}
          </Button>
        ) : (
          <form
            className="flex flex-col gap-5"
            onSubmit={form.handleSubmit((values) =>
              confirm.mutate({
                code: values.code,
                newPassword: values.newPassword,
              }),
            )}
          >
            {confirm.isError && (
              <Alert variant="destructive">
                <AlertDescription>
                  {getApiErrorMessage(confirm.error, "Gagal mengubah sandi.")}
                </AlertDescription>
              </Alert>
            )}
            <FieldGroup>
              <FormField
                control={form.control}
                name="code"
                label="Kode verifikasi"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="6 digit"
              />
              <FormField
                control={form.control}
                name="newPassword"
                label="Sandi baru"
                required
                type="password"
                autoComplete="new-password"
                description="Minimal 8 karakter."
              />
              <FormField
                control={form.control}
                name="confirmPassword"
                label="Ulangi sandi baru"
                required
                type="password"
                autoComplete="new-password"
              />
            </FieldGroup>
            <Button
              type="submit"
              size="lg"
              disabled={confirm.isPending || request.isPending}
            >
              {confirm.isPending ? "Menyimpan..." : "Simpan sandi baru"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={request.isPending || confirm.isPending}
              onClick={() =>
                request.mutate(undefined, {
                  onSuccess: (data) => {
                    setDestination(data.destination);
                    form.setValue("code", "");
                  },
                })
              }
            >
              {request.isPending ? "Mengirim..." : "Kirim ulang kode"}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
