import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import Zoom from "react-medium-image-zoom";
import "react-medium-image-zoom/dist/styles.css";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Fetches an auth-protected photo as a blob and exposes its object URL. */
function usePhotoObjectUrl(storageKey: string | null | undefined) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let revoked: string | null = null;
    async function load() {
      if (!storageKey) {
        setObjectUrl(null);
        return;
      }
      try {
        const res = await api.get(`/api/files/${storageKey}`, {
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

/**
 * Local preview URL for a File chosen via the file picker (no auth needed).
 * Downloads already-loaded remote photos as local Files when handed a key.
 */
function useLocalFilePreview(file: File | null) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return objectUrl;
}

type PhotoInputProps = {
  label: string;
  /** Remote photo key already stored for this slot (edit mode). */
  storageKey?: string | null;
  /** Newly picked local file (create mode / replacement preview). */
  file?: File | null;
  timestamp?: string | null;
  /** Marks the slot as required (red asterisk in the caption). */
  required?: boolean;
  /** Inline error message shown under the caption; tile gets a red ring. */
  error?: string | null;
  disabled?: boolean;
  onFileChange?: (file: File | null) => void;
  onClearExisting?: () => void;
  className?: string;
};

/**
 * Design-matched photo tile: caption above with optional timestamp,
 * dark rounded slot with preview when filled, tap to pick an image.
 */
export function PhotoInput({
  label,
  storageKey,
  file,
  timestamp,
  required = false,
  error = null,
  disabled = false,
  onFileChange,
  className,
}: PhotoInputProps) {
  const remoteUrl = usePhotoObjectUrl(storageKey);
  const localUrl = useLocalFilePreview(file ?? null);
  const preview = localUrl ?? remoteUrl;

  const inputId = `photo-input-${label.replace(/\s+/g, "-").toLowerCase()}`;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between px-0.5">
        <span className="text-xs font-semibold text-foreground">
          {label}
          {required && <span className="ml-0.5 text-destructive">*</span>}
        </span>
        {timestamp && (
          <span className="font-mono text-[10px] text-muted-foreground">
            {timestamp}
          </span>
        )}
      </div>
      <label
        htmlFor={inputId}
        className={cn(
          "group relative flex aspect-[16/9] w-full cursor-pointer items-center justify-center overflow-hidden rounded-2xl transition-colors",
          preview
            ? "bg-foreground/85"
            : "border border-dashed border-border bg-muted/40 hover:bg-muted",
          error && "ring-2 ring-destructive",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        {preview ? (
          <Zoom zoomMargin={24}>
            <img
              src={preview}
              alt={label}
              className="h-full w-full object-cover"
            />
          </Zoom>
        ) : (
          <span className="flex flex-col items-center gap-2 text-center text-xs font-semibold text-muted-foreground">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/20 text-foreground">
              <ImagePlus className="size-5" />
            </span>
            Pilih foto
          </span>
        )}
        <input
          id={inputId}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => onFileChange?.(e.target.files?.[0] ?? null)}
        />
      </label>
      {error && (
        <p className="px-0.5 text-[11px] font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
