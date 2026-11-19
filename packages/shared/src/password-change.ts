import { z } from "zod";

export const passwordChangeConfirmSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Kode harus terdiri dari 6 angka"),
  newPassword: z
    .string()
    .min(8, "Sandi minimal 8 karakter")
    .refine(
      (value) => new TextEncoder().encode(value).length <= 72,
      "Sandi maksimal 72 byte",
    ),
});
export type PasswordChangeConfirm = z.infer<typeof passwordChangeConfirmSchema>;

export const passwordRecoveryRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Email tidak valid")
    .max(254)
    .transform((value) => value.toLowerCase()),
});
export const passwordRecoveryConfirmSchema = passwordChangeConfirmSchema.extend(
  {
    email: passwordRecoveryRequestSchema.shape.email,
  },
);
export type PasswordRecoveryRequest = z.infer<
  typeof passwordRecoveryRequestSchema
>;
export type PasswordRecoveryConfirm = z.infer<
  typeof passwordRecoveryConfirmSchema
>;
