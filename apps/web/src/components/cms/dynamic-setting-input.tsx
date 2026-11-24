import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export type SettingType = "boolean" | "string" | "number" | "json";

type DynamicSettingInputProps = {
  id?: string;
  type: SettingType;
  value: string;
  onChange: (value: string) => void;
  isInvalid?: boolean;
  placeholder?: string;
  disabled?: boolean;
};

function parseJsonList(raw: string): string[] {
  if (!raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) =>
        typeof item === "string" ? item : JSON.stringify(item)
      );
    }
    return [];
  } catch {
    return [];
  }
}

export function DynamicSettingInput({
  id,
  type,
  value,
  onChange,
  isInvalid,
  placeholder,
  disabled = false,
}: DynamicSettingInputProps) {
  if (type === "boolean") {
    return (
      <NativeSelect
        id={id}
        value={value === "true" ? "true" : "false"}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={isInvalid}
        disabled={disabled}
      >
        <NativeSelectOption value="true">true (Aktif / Ya)</NativeSelectOption>
        <NativeSelectOption value="false">false (Nonaktif / Tidak)</NativeSelectOption>
      </NativeSelect>
    );
  }

  if (type === "number") {
    return (
      <NumericInput
        id={id}
        value={value}
        allowNegative
        decimalScale={6}
        onValueChange={(values) => onChange(values.value)}
        aria-invalid={isInvalid}
        placeholder={placeholder ?? "0"}
        disabled={disabled}
      />
    );
  }

  if (type === "json") {
    if (disabled) {
      const lockedItems = parseJsonList(value);
      return (
        <div className="space-y-2">
          {lockedItems.map((item, idx) => (
            <Input key={idx} value={item} disabled readOnly />
          ))}
        </div>
      );
    }
    const items = parseJsonList(value);

    const updateItems = (next: string[]) => {
      onChange(JSON.stringify(next));
    };

    return (
      <div className="space-y-2.5">
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
            Belum ada item. Klik Tambah Item di bawah.
          </p>
        ) : (
          <div className="space-y-2">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  value={item}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx] = e.target.value;
                    updateItems(next);
                  }}
                  placeholder={`Item ${idx + 1}`}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => updateItems(items.filter((_, i) => i !== idx))}
                  aria-label="Hapus item"
                  className="h-13 w-13 shrink-0 rounded-xl text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => updateItems([...items, ""])}
          className="w-full rounded-xl"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Item</span>
        </Button>
      </div>
    );
  }

  return (
    <Input
      id={id}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={isInvalid}
      placeholder={placeholder ?? "Masukkan nilai..."}
      disabled={disabled}
    />
  );
}
