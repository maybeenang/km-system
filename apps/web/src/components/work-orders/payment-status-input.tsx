import { cn } from "@/lib/utils";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

type PaymentStatus = "NA" | "LUNAS" | "HUTANG";
type Props = {
  value: PaymentStatus;
  onChange: (value: PaymentStatus) => void;
  onBlur?: () => void;
  canLunas: boolean;
  canHutang: boolean;
  allowNa?: boolean;
};

export function PaymentStatusInput({
  value,
  onChange,
  onBlur,
  canLunas,
  canHutang,
  allowNa = true,
}: Props) {
  const options: { value: PaymentStatus; label: string; allowed: boolean }[] = [
    { value: "NA", label: "N/A", allowed: allowNa },
    { value: "LUNAS", label: "Lunas", allowed: canLunas },
    { value: "HUTANG", label: "Hutang", allowed: canHutang },
  ];
  return (
    <RadioGroup
      aria-label="Status pembayaran"
      value={value}
      onValueChange={(next) => onChange(next as PaymentStatus)}
      onBlur={onBlur}
      className="flex gap-0 rounded-[14px] bg-muted p-1"
    >
      {options
        .filter((option) => option.allowed || option.value === value)
        .map((option) => (
          <label
            key={option.value}
            className={cn(
              "relative flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-[10px] px-2 text-sm font-semibold text-muted-foreground transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
              option.value === value && "bg-card text-foreground shadow-sm",
              option.value === value &&
                option.value === "LUNAS" &&
                "text-success",
              option.value === value &&
                option.value === "HUTANG" &&
                "text-warning",
            )}
          >
            <RadioGroupItem
              value={option.value}
              disabled={!option.allowed && option.value !== value}
              className="sr-only hidden"
            />
            {option.label}
          </label>
        ))}
    </RadioGroup>
  );
}
