import { PageRefreshButton } from "@/components/layout/page-refresh";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { cn } from "../lib/utils";
import { authService } from "../services/auth-service";
import { getApiErrorMessage } from "../lib/error";
import { useAuthStore } from "../stores/auth-store";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { FieldGroup } from "../components/ui/field";
import { FormField } from "../components/ui/form-field";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Checkbox } from "../components/ui/checkbox";

const loginSchema = z.object({
  username: z.string().min(1, "Email, username, atau nomor HP wajib diisi"),
  password: z.string().min(1, "Sandi wajib diisi"),
  rememberMe: z.boolean(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const setSession = useAuthStore((s) => s.setSession);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
      rememberMe: true,
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const data = await authService.login({
        username: values.username,
        password: values.password,
        rememberMe: values.rememberMe,
      });
      setSession(data.accessToken, data.user);
      navigate("/", { replace: true });
    } catch (err: unknown) {
      setServerError(
        getApiErrorMessage(err, "Gagal masuk. Periksa kembali akunmu."),
      );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background px-5 pt-16 pb-10 sm:justify-center">
      <div className="mx-auto w-full max-w-sm space-y-10">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-13 items-center justify-center rounded-lg border-2 border-foreground bg-primary font-display text-xl font-bold text-primary-foreground">
            KM
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            KM-System
          </span>
          <PageRefreshButton className="ml-auto" />
        </div>

        {/* Heading */}
        <div className="space-y-2">
          <h1 className="font-display text-[40px] leading-[1.05] font-bold tracking-tight text-foreground">
            Masuk untuk mulai bertugas
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Pakai akun yang dibuat admin cabangmu.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {location.state?.passwordChanged && (
            <Alert>
              <AlertDescription>
                Sandi berhasil diubah. Silakan masuk kembali.
              </AlertDescription>
            </Alert>
          )}
          {serverError && (
            <Alert variant="destructive">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <FieldGroup className="gap-5">
            <FormField
              control={control}
              name="username"
              label="Email, username, atau nomor HP"
              type="text"
              autoComplete="username"
              placeholder="budi.santoso"
              forceInvalid={Boolean(serverError)}
            />

            <FormField
              control={control}
              name="password"
              label="Sandi"
              forceInvalid={Boolean(serverError)}
              renderInput={({ field, isInvalid, id }) => (
                <div className="relative">
                  <Input
                    {...field}
                    id={id}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••••"
                    aria-invalid={isInvalid}
                    className={cn("pr-11", !showPassword && "tracking-widest")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Sembunyikan sandi" : "Lihat sandi"
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-5 w-5" />
                    ) : (
                      <Eye className="h-5 w-5" />
                    )}
                  </button>
                </div>
              )}
            />
            <FormField
              control={control}
              name="rememberMe"
              label="Remember me"
              orientation="horizontal"
              renderInput={({ field, id }) => (
                <Checkbox
                  id={id}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  onBlur={field.onBlur}
                  ref={field.ref}
                />
              )}
            />
          </FieldGroup>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            <LogIn className="h-5 w-5" />
            <span>{isSubmitting ? "Memproses..." : "Masuk"}</span>
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Lupa sandi?{" "}
          <Link
            to="/forgot-password"
            className="font-semibold text-foreground underline underline-offset-4"
          >
            Atur ulang sandi
          </Link>
        </p>
      </div>
    </div>
  );
}
