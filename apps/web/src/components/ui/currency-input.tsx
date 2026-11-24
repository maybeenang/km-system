import type * as React from "react";
import {
  NumericFormat,
  type NumberFormatValues,
  type NumericFormatProps,
} from "react-number-format";
import { cn } from "cn";
import { Input } from "./input";

const TypedNumericFormat = NumericFormat as React.ComponentType<
  NumericFormatProps<React.ComponentProps<typeof Input>>
>;

type NumericInputProps = Omit<
  React.ComponentProps<typeof Input>,
  "value" | "defaultValue" | "onChange" | "type"
> & {
  value?: number | string | null;
  onValueChange?: (values: NumberFormatValues) => void;
  prefix?: string;
  suffix?: string;
  decimalScale?: number;
  allowNegative?: boolean;
  getInputRef?: React.Ref<HTMLInputElement>;
};

export function NumericInput({
  value,
  onValueChange,
  decimalScale = 0,
  allowNegative = false,
  inputMode = "numeric",
  className,
  ...props
}: NumericInputProps) {
  return (
    <TypedNumericFormat
      {...props}
      customInput={Input}
      value={value ?? ""}
      onValueChange={onValueChange}
      thousandSeparator="."
      decimalSeparator=","
      decimalScale={decimalScale}
      allowNegative={allowNegative}
      inputMode={inputMode}
      className={cn("tabular-nums", className)}
    />
  );
}

export function CurrencyInput({
  prefix = "Rp ",
  placeholder = "Rp 0",
  ...props
}: NumericInputProps) {
  return <NumericInput {...props} prefix={prefix} placeholder={placeholder} />;
}
