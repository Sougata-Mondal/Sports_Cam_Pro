import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as BeforeInstallPromptEvent;
    listeners.forEach((fn) => fn());
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    listeners.forEach((fn) => fn());
  });
}

export function usePwaInstall() {
  const [canInstall, setCanInstall] = useState<boolean>(() => Boolean(deferredInstallPrompt));
  const [isInstalled, setIsInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone)
    );
  });

  useEffect(() => {
    const sync = () => {
      setCanInstall(Boolean(deferredInstallPrompt));
      setIsInstalled(
        window.matchMedia?.('(display-mode: standalone)').matches ||
          Boolean((window.navigator as { standalone?: boolean }).standalone)
      );
    };
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredInstallPrompt) return false;
    const ev = deferredInstallPrompt;
    deferredInstallPrompt = null;
    listeners.forEach((fn) => fn());
    await ev.prompt();
    const choice = await ev.userChoice;
    return choice.outcome === 'accepted';
  }, []);

  return {
    canInstall: canInstall && !isInstalled,
    isInstalled,
    promptInstall
  };
}
