import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Info, LogIn } from "lucide-react";
import { cn } from "../lib/utils";
import { api } from "../lib/api";
import { useAuthStore, type AuthUser } from "../stores/auth-store";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { FieldGroup } from "../components/ui/field";
import { FormField } from "../components/ui/form-field";
import { Alert, AlertDescription } from "../components/ui/alert";

const loginSchema = z.object({
  username: z.string().min(1, "Username wajib diisi"),
  password: z.string().min(1, "Sandi wajib diisi"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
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
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const res = await api.post<{ accessToken: string; user: AuthUser }>(
        "/api/auth/login",
        {
          username: values.username,
          password: values.password,
          rememberMe: true,
        }
      );
      setSession(res.data.accessToken, res.data.user);
      navigate("/", { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Gagal masuk. Periksa kembali akunmu.";
      setServerError(msg);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col pt-14 pb-10 sm:justify-center px-6">
      <div className="mx-auto w-full max-w-sm space-y-8">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-foreground bg-primary text-base font-extrabold tracking-tight text-primary-foreground">
            KM
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">
            KM-System
          </span>
        </div>

        {/* Heading */}
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-foreground">
            Masuk untuk mulai bertugas
          </h1>
          <p className="text-sm text-muted-foreground">
            Pakai akun yang dibuat admin cabangmu.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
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
                    aria-label={showPassword ? "Sembunyikan sandi" : "Lihat sandi"}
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
          </FieldGroup>

          <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
            <LogIn className="h-5 w-5" />
            <span>{isSubmitting ? "Memproses..." : "Masuk"}</span>
          </Button>
        </form>

        {/* Info Note */}
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Lupa sandi? Hubungi admin cabangmu untuk dibuatkan sandi sementara.
          </p>
        </div>
      </div>
    </div>
  );
}
