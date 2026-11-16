import { z } from "zod";

export const accessIdentifierSchema = z
  .string()
  .min(1, "Nama wajib diisi")
  .regex(
    /^[a-z0-9_-]+$/,
    "Gunakan huruf kecil, angka, tanda hubung (-), atau garis bawah (_) saja",
  );
