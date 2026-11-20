import { WifiOff } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function OfflineNotice() {
  return (
    <Alert>
      <WifiOff />
      <AlertTitle>Tidak ada koneksi</AlertTitle>
      <AlertDescription>
        Data yang sudah terbuka mungkin tidak terbaru. Perubahan tidak dapat
        disimpan sampai koneksi kembali.
      </AlertDescription>
    </Alert>
  );
}
