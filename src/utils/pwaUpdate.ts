export type UpdateCheckStatus =
  | 'updated'
  | 'up-to-date'
  | 'offline'
  | 'unsupported'
  | 'error';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  message: string;
}

function extractEntryScript(html: string): string | null {
  const match = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

function getCurrentEntryScript(): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  return el ? el.getAttribute('src') : null;
}

export async function clearAppCachesOnly(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // ignore cache clear errors
  }
}

export async function forceRefreshApp(): Promise<UpdateCheckResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'offline',
      message: 'You are offline. Reconnect before refreshing so offline cache stays intact.',
    };
  }

  try {
    await clearAppCachesOnly();
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister().catch(() => false)));
    }
    window.location.replace(`${window.location.origin}${window.location.pathname}?v=${Date.now()}`);
    return { status: 'updated', message: 'Refreshing app to load the latest version...' };
  } catch {
    return {
      status: 'error',
      message: 'Could not refresh right now. Please close and reopen the app.',
    };
  }
}

function waitForWorkerActivation(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const done = () => resolve();
    const timer = window.setTimeout(done, 4000);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') {
        window.clearTimeout(timer);
        done();
      }
    });
  });
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  if (typeof navigator === 'undefined') {
    return { status: 'unsupported', message: 'Updates are only supported in a browser.' };
  }
  if (!navigator.onLine) {
    return {
      status: 'offline',
      message: 'You are offline. Connect to the internet to check for updates.',
    };
  }

  try {
    // 1. Compare currently loaded entry bundle with fresh /index.html from the server.
    const currentScript = getCurrentEntryScript();
    try {
      const resp = await fetch(`/index.html?ts=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (resp.ok) {
        const html = await resp.text();
        const latestScript = extractEntryScript(html);
        if (currentScript && latestScript && latestScript !== currentScript) {
          await forceRefreshApp();
          return {
            status: 'updated',
            message: 'New version found! Loading latest update now...',
          };
        }
      }
    } catch {
      // Fall through to service worker check
    }

    // 2. Ask the active Service Worker to check for updates immediately.
    if (!('serviceWorker' in navigator)) {
      return {
        status: 'up-to-date',
        message: 'You are running the latest version.',
      };
    }

    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) {
      return {
        status: 'up-to-date',
        message: 'You are running the latest version.',
      };
    }

    await registration.update();

    if (registration.installing) {
      await waitForWorkerActivation(registration.installing);
    }

    if (registration.waiting) {
      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      window.setTimeout(() => {
        window.location.reload();
      }, 600);
      return {
        status: 'updated',
        message: 'New update ready! Reloading app...',
      };
    }

    return {
      status: 'up-to-date',
      message: 'You are already on the latest version.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Failed to check for updates. Please try again in a moment.',
    };
  }
}
