import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  passwordRecoveryRequestSchema,
  passwordChangeConfirmSchema,
} from "@bengkel/shared";
import {
  useConfirmPasswordRecovery,
  useRequestPasswordRecovery,
} from "@/hooks/use-password-change";
import { getApiErrorMessage } from "@/lib/error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";

const confirmSchema = passwordChangeConfirmSchema
  .extend({ confirmPassword: z.string() })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Sandi belum sama",
  });

export function ForgotPasswordForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const request = useRequestPasswordRecovery();
  const confirm = useConfirmPasswordRecovery(() =>
    navigate("/login", { replace: true, state: { passwordChanged: true } }),
  );
  const emailForm = useForm<
    z.input<typeof passwordRecoveryRequestSchema>,
    unknown,
    z.output<typeof passwordRecoveryRequestSchema>
  >({
    resolver: zodResolver(passwordRecoveryRequestSchema),
    defaultValues: { email: "" },
  });
  const form = useForm<z.infer<typeof confirmSchema>>({
    resolver: zodResolver(confirmSchema),
    defaultValues: { code: "", newPassword: "", confirmPassword: "" },
  });

  return (
    <div className="flex flex-col gap-5">
      {request.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {getApiErrorMessage(request.error, "Gagal mengirim permintaan.")}
          </AlertDescription>
        </Alert>
      )}
      {!email ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={emailForm.handleSubmit((values) =>
            request.mutate(values, { onSuccess: () => setEmail(values.email) }),
          )}
        >
          <FormField
            control={emailForm.control}
            name="email"
            label="Email akun"
            type="email"
            autoComplete="email"
            placeholder="nama@email.com"
            required
          />
          <Button type="submit" size="lg" disabled={request.isPending}>
            {request.isPending ? "Mengirim..." : "Kirim kode verifikasi"}
          </Button>
        </form>
      ) : (
        <>
          <Alert>
            <AlertDescription>
              Jika email terdaftar pada satu akun aktif, kode verifikasi akan
              dikirim. Periksa juga folder spam. Kode berlaku 10 menit.
            </AlertDescription>
          </Alert>
          <form
            className="flex flex-col gap-5"
            onSubmit={form.handleSubmit((values) =>
              confirm.mutate({
                email,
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
                request.mutate(
                  { email },
                  { onSuccess: () => form.setValue("code", "") },
                )
              }
            >
              {request.isPending ? "Mengirim..." : "Kirim ulang kode"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={request.isPending || confirm.isPending}
              onClick={() => {
                setEmail(null);
                request.reset();
                confirm.reset();
                form.reset();
              }}
            >
              Ganti email
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            Belum menerima kode? Tunggu sebentar sebelum mengirim ulang atau
            hubungi admin untuk memeriksa email akun.
          </p>
        </>
      )}
    </div>
  );
}
