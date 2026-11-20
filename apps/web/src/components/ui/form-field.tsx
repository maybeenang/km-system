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
  FieldContent,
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
  orientation?: "vertical" | "horizontal";
  /** Displays the required indicator; validation is handled by Zod. */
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
  orientation = "vertical",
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
        const input = renderInput ? (
          renderInput({ field, isInvalid, id: fieldId })
        ) : (
          <Input
            {...field}
            {...inputProps}
            id={fieldId}
            aria-invalid={isInvalid}
          />
        );
        const labelContent = (
          <>
            <FieldLabel htmlFor={fieldId}>
              {label}
              {required && <span className="text-destructive">wajib</span>}
            </FieldLabel>
            {description && <FieldDescription>{description}</FieldDescription>}
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </>
        );

        if (orientation === "horizontal") {
          return (
            <Field
              orientation="horizontal"
              data-invalid={isInvalid || undefined}
            >
              {input}
              <FieldContent>{labelContent}</FieldContent>
            </Field>
          );
        }

        return (
          <Field data-invalid={isInvalid || undefined}>
            <FieldLabel htmlFor={fieldId}>
              {label}
              {required && <span className="text-destructive">wajib</span>}
            </FieldLabel>
            {input}
            {description && <FieldDescription>{description}</FieldDescription>}
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        );
      }}
    />
  );
}
