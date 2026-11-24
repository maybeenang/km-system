import { z } from "zod";

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama wajib diisi")
      .max(100, "Nama maksimal 100 karakter"),
    username: z
      .string()
      .trim()
      .min(3, "Username minimal 3 karakter")
      .max(50, "Username maksimal 50 karakter")
      .regex(
        /^[A-Za-z0-9._-]+$/,
        "Username hanya boleh berisi huruf, angka, titik, garis bawah, dan tanda hubung",
      ),
    email: z.union([
      z
        .string()
        .trim()
        .email("Email tidak valid")
        .max(254, "Email maksimal 254 karakter"),
      z.literal(""),
    ]),
    phone: z.union([
      z
        .string()
        .trim()
        .regex(/^\+?[0-9][0-9 ()-]{5,24}$/, "Nomor HP tidak valid"),
      z.literal(""),
    ]),
  })
  .strict();
export type UpdateProfile = z.infer<typeof updateProfileSchema>;
