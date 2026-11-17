import { useEffect, useState } from "react";
import Zoom from "react-medium-image-zoom";
import "react-medium-image-zoom/dist/styles.css";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Fetches an auth-protected photo as a blob and exposes its object URL. */
function usePhotoObjectUrl(storageKey: string | null | undefined) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!storageKey) {
      setObjectUrl(null);
      return;
    }
    let revoked: string | null = null;
    async function load() {
      try {
        const res = await api.get<Blob>(`/api/files/${storageKey}`, {
          responseType: "blob",
        });
        const url = URL.createObjectURL(res.data);
        revoked = url;
        setObjectUrl(url);
      } catch {
        setObjectUrl(null);
      }
    }
    load();
    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [storageKey]);

  return objectUrl;
}

type PhotoViewProps = {
  label: string;
  storageKey?: string | null;
  timestamp?: string | null;
  className?: string;
};

/** Read-only photo display with caption and click-to-zoom. No input. */
export function PhotoView({
  label,
  storageKey,
  timestamp,
  className,
}: PhotoViewProps) {
  const objectUrl = usePhotoObjectUrl(storageKey);

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between px-0.5">
        <span className="text-xs font-semibold text-foreground">{label}</span>
        {timestamp && (
          <span className="font-mono text-[10px] text-muted-foreground">
            {timestamp}
          </span>
        )}
      </div>
      {objectUrl ? (
        <div className="overflow-hidden rounded-2xl bg-foreground/85">
          <Zoom zoomMargin={24}>
            <img
              src={objectUrl}
              alt={label}
              className="h-full w-full object-cover"
            />
          </Zoom>
        </div>
      ) : (
        <div className="flex aspect-[4/3] w-full items-center justify-center rounded-2xl border border-dashed border-border bg-muted/40">
          <span className="text-xs text-muted-foreground">
            Tidak ada foto
          </span>
        </div>
      )}
    </div>
  );
}
