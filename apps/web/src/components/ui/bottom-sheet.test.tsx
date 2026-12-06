import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BottomSheet } from "./bottom-sheet";
import { Input } from "./input";

afterEach(cleanup);

describe("BottomSheet mobile input stability", () => {
  it("marks Input inside BottomSheet with swipe-ignore and select-text", () => {
    render(
      <BottomSheet open onOpenChange={() => {}} title="Form Test">
        <Input aria-label="Nomor Polisi" />
      </BottomSheet>,
    );

    const input = screen.getByRole("textbox", { name: "Nomor Polisi" });
    expect(input.hasAttribute("data-base-ui-swipe-ignore")).toBe(true);
    expect(input.className).toContain("select-text");
  });

  it("keeps focus on an Input inside BottomSheet instead of stealing focus to drawer-popup", async () => {
    render(
      <BottomSheet open onOpenChange={() => {}} title="Form Test">
        <Input aria-label="Nama Pelanggan" />
      </BottomSheet>,
    );

    const input = screen.getByRole("textbox", { name: "Nama Pelanggan" });
    input.focus();
    expect(document.activeElement).toBe(input);

    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(document.activeElement).toBe(input);
  });

  it("does not apply unconditional translate3d or will-change-transform on drawer-popup at rest", () => {
    render(
      <BottomSheet open onOpenChange={() => {}} title="Form Test">
        <Input aria-label="Catatan" />
      </BottomSheet>,
    );

    const popup = document.querySelector("[data-slot='drawer-popup']");
    expect(popup).not.toBeNull();
    const tokens = (popup?.className ?? "").split(/\s+/);
    expect(tokens).not.toContain("will-change-transform");
    expect(tokens).not.toContain(
      "transform-[translate3d(var(--translate-x,0px),var(--translate-y,0px),0)_scale(var(--stack-scale))]",
    );
  });
});
