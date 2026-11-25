import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import Zoom from "react-medium-image-zoom";
import "react-medium-image-zoom/dist/styles.css";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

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
  /** Marks the slot as required. */
  required?: boolean;
  /** Whether the photo can be removed/cleared (defaults to `!required`). */
  canRemove?: boolean;
  /** Inline error message shown under the caption; tile gets a red ring. */
  error?: string | null;
  disabled?: boolean;
  onFileChange?: (file: File | null) => void;
  onRemove?: () => void;
  className?: string;
};

/**
 * Design-matched photo tile: caption above with optional timestamp,
 * zoomable preview with separate replace & remove buttons when filled.
 */
export function PhotoInput({
  label,
  storageKey,
  file,
  timestamp,
  required = false,
  canRemove,
  error = null,
  disabled = false,
  onFileChange,
  onRemove,
  className,
}: PhotoInputProps) {
  const remoteUrl = usePhotoObjectUrl(storageKey);
  const localUrl = useLocalFilePreview(file ?? null);
  const preview = localUrl ?? remoteUrl;
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const allowRemove = canRemove ?? !required;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between px-0.5">
        <span className="text-xs font-semibold text-foreground">
          {label}
          {required && <span className="ml-1 text-destructive">wajib</span>}
        </span>
        {timestamp && (
          <span className="font-mono text-[10px] text-muted-foreground">
            {timestamp}
          </span>
        )}
      </div>
      {preview ? (
        <div
          className={cn(
            "group relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-2xl bg-foreground/85",
            error && "ring-2 ring-destructive",
            disabled && "pointer-events-none opacity-60",
          )}
        >
          <Zoom zoomMargin={24}>
            <img
              src={preview}
              alt={label}
              className="h-full w-full object-cover"
            />
          </Zoom>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "group relative flex aspect-[16/9] w-full cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-muted/40 transition-colors hover:bg-muted",
            error && "ring-2 ring-destructive",
            disabled && "pointer-events-none opacity-60",
          )}
        >
          <span className="flex flex-col items-center gap-2 text-center text-xs font-semibold text-muted-foreground">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary/20 text-foreground">
              <ImagePlus className="size-5" />
            </span>
            Pilih foto
          </span>
        </button>
      )}
      {preview && !disabled && (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => inputRef.current?.click()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Ganti foto</span>
          </Button>
          {allowRemove && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 text-destructive hover:text-destructive"
              onClick={() => {
                if (onRemove) onRemove();
                else onFileChange?.(null);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Hapus foto</span>
            </Button>
          )}
        </div>
      )}
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/*"
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          onFileChange?.(e.target.files?.[0] ?? null);
          e.currentTarget.value = "";
        }}
      />
      {error && (
        <p className="px-0.5 text-[11px] font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
