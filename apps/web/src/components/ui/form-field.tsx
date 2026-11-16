import type * as React from "react";
import {
  Controller,
  type Control,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "./field";
import { Input } from "./input";

type FormFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> = {
  control: Control<TFieldValues>;
  name: TName;
  label: string;
  description?: string;
  forceInvalid?: boolean;
  /** Renders a red asterisk next to the label (visual only; validation is Zod's job). */
  required?: boolean;
  renderInput?: (params: {
    field: ControllerRenderProps<TFieldValues, TName>;
    isInvalid: boolean;
    id: string;
  }) => React.ReactNode;
} & Omit<
  React.ComponentProps<typeof Input>,
  "name" | "value" | "onChange" | "onBlur" | "ref"
>;

export function FormField<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
>({
  control,
  name,
  label,
  description,
  forceInvalid = false,
  required = false,
  renderInput,
  id,
  ...inputProps
}: FormFieldProps<TFieldValues, TName>) {
  const fieldId = id ?? String(name);

  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const isInvalid = fieldState.invalid || forceInvalid;

        return (
          <Field data-invalid={isInvalid || undefined}>
            <FieldLabel htmlFor={fieldId}>
              {label}
              {required && <span className="ml-0.5 text-destructive">*</span>}
            </FieldLabel>
            {renderInput ? (
              renderInput({ field, isInvalid, id: fieldId })
            ) : (
              <Input
                {...field}
                {...inputProps}
                id={fieldId}
                aria-invalid={isInvalid}
              />
            )}
            {description && <FieldDescription>{description}</FieldDescription>}
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        );
      }}
    />
  );
}
