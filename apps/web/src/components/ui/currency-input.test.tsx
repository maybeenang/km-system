import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CurrencyInput, NumericInput } from "./currency-input";

afterEach(cleanup);

describe("CurrencyInput and NumericInput", () => {
  it("formats currency values with Rp prefix and Indonesian thousand separators", () => {
    const onValueChange = vi.fn();
    render(
      <CurrencyInput aria-label="Harga" value="" onValueChange={onValueChange} />,
    );

    const input = screen.getByRole("textbox", { name: "Harga" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "150000" } });
    expect(input.value).toBe("Rp 150.000");
    expect(onValueChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ floatValue: 150000, value: "150000" }),
      expect.anything(),
    );

    fireEvent.change(input, { target: { value: "2500000" } });
    expect(input.value).toBe("Rp 2.500.000");
    expect(onValueChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ floatValue: 2500000, value: "2500000" }),
      expect.anything(),
    );
  });

  it("ignores negative input by default and emits empty state when cleared", () => {
    const onValueChange = vi.fn();
    render(
      <CurrencyInput
        aria-label="Nominal"
        value={50000}
        onValueChange={onValueChange}
      />,
    );

    const input = screen.getByRole("textbox", { name: "Nominal" }) as HTMLInputElement;
    expect(input.value).toBe("Rp 50.000");

    fireEvent.change(input, { target: { value: "-75000" } });
    expect(input.value).toBe("Rp 75.000");

    fireEvent.change(input, { target: { value: "" } });
    expect(input.value).toBe("");
    expect(onValueChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ floatValue: undefined, value: "" }),
      expect.anything(),
    );
  });

  it("formats NumericInput without currency prefix", () => {
    const onValueChange = vi.fn();
    render(
      <NumericInput
        aria-label="Pembilang"
        value=""
        onValueChange={onValueChange}
      />,
    );

    const input = screen.getByRole("textbox", { name: "Pembilang" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "10000" } });
    expect(input.value).toBe("10.000");
    expect(onValueChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ floatValue: 10000, value: "10000" }),
      expect.anything(),
    );
  });
});
