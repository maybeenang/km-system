export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (!navigator.onLine) return "Tidak ada koneksi. Perubahan belum disimpan.";
  return (
    (err as { response?: { data?: { error?: string } } })?.response?.data
      ?.error || fallback
  );
}
