import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectStandaloneMode,
  usePwaInstall,
  type BeforeInstallPromptEvent,
} from "@/hooks/use-pwa-install";
import { PwaInstallGate } from "./pwa-install-gate";

function GateHarness() {
  const pwa = usePwaInstall();
  if (pwa.isStandalone) return <div>App Standalone Active</div>;
  return <PwaInstallGate pwa={pwa} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: undefined,
  });
});

describe("PwaInstallGate & usePwaInstall", () => {
  it("blocks browser access and triggers beforeinstallprompt when Install button is clicked", async () => {
    render(<GateHarness />);

    expect(
      screen.getByText("Instal aplikasi untuk mulai bertugas"),
    ).toBeTruthy();

    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const installEvent = new Event("beforeinstallprompt") as BeforeInstallPromptEvent;
    installEvent.prompt = promptSpy;
    installEvent.userChoice = Promise.resolve({
      outcome: "accepted",
      platform: "web",
    });

    act(() => {
      window.dispatchEvent(installEvent);
    });

    const installBtn = await screen.findByRole("button", {
      name: "Instal aplikasi sekarang",
    });
    fireEvent.click(installBtn);

    await waitFor(() => expect(promptSpy).toHaveBeenCalledOnce());
    expect(await screen.findByText("Aplikasi sudah terpasang")).toBeTruthy();
  });

  it("shows iOS Safari Add to Home Screen instructions on iPhone/iPad", () => {
    vi.stubGlobal("navigator", {
      ...window.navigator,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      maxTouchPoints: 5,
    });

    render(<GateHarness />);

    expect(
      screen.getByText("1. Ketuk tombol Bagikan (Share)"),
    ).toBeTruthy();
    expect(
      screen.getByText('2. Pilih "Tambah ke Layar Utama"'),
    ).toBeTruthy();
  });

  it("allows access when running in standalone PWA mode", () => {
    Object.defineProperty(window.navigator, "standalone", {
      configurable: true,
      value: true,
    });
    expect(detectStandaloneMode()).toBe(true);

    render(<GateHarness />);
    expect(screen.getByText("App Standalone Active")).toBeTruthy();
  });
});
