import { useCallback, useEffect, useState } from "react";
import { triggerHaptic } from "@/lib/haptics";

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export type PwaPlatform = "ios" | "android" | "desktop";

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

function notifyPromptListeners() {
  for (const listener of promptListeners) {
    listener();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPromptGlobal = event as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredPromptGlobal = null;
    notifyPromptListeners();
  });
}

export function detectStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === "function") {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches
    );
  }
  return false;
}

export function detectPwaPlatform(): PwaPlatform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  const isTouchMac =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iphone|ipad|ipod/i.test(ua) || isTouchMac) return "ios";
  if (/android/i.test(ua)) return "android";
  return "desktop";
}

export function usePwaInstall() {
  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    detectStandaloneMode(),
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() => deferredPromptGlobal);
  const [isInstalling, setIsInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const platform = detectPwaPlatform();

  useEffect(() => {
    const syncState = () => {
      setIsStandalone(detectStandaloneMode());
      setDeferredPrompt(deferredPromptGlobal);
    };

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      deferredPromptGlobal = event as BeforeInstallPromptEvent;
      syncState();
    };

    const handleInstalled = () => {
      deferredPromptGlobal = null;
      setJustInstalled(true);
      syncState();
    };

    promptListeners.add(syncState);
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    document.addEventListener("visibilitychange", syncState);

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;
    mediaQuery?.addEventListener?.("change", syncState);

    syncState();

    return () => {
      promptListeners.delete(syncState);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
      document.removeEventListener("visibilitychange", syncState);
      mediaQuery?.removeEventListener?.("change", syncState);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const activePrompt = deferredPromptGlobal ?? deferredPrompt;
    if (!activePrompt || isInstalling) return false;
    triggerHaptic("medium");
    setIsInstalling(true);
    try {
      await activePrompt.prompt();
      const choice = await activePrompt.userChoice;
      if (choice.outcome === "accepted") {
        deferredPromptGlobal = null;
        setDeferredPrompt(null);
        setJustInstalled(true);
        triggerHaptic("success");
        return true;
      }
      return false;
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt, isInstalling]);

  return {
    isStandalone,
    platform,
    canPromptInstall: Boolean(deferredPrompt),
    isInstalling,
    justInstalled,
    promptInstall,
  };
}

export type PwaInstallModel = ReturnType<typeof usePwaInstall>;
