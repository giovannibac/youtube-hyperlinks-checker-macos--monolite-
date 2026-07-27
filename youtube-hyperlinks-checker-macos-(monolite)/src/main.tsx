// Safe LocalStorage Polyfill for Cloud Sandbox / Iframe environments where external cookies or local storage are blocked.
(function initSafeLocalStorage() {
  if (typeof window === "undefined") return;
  
  let storageWorks = false;
  try {
    const testKey = "__ls_test__";
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    storageWorks = true;
  } catch (e) {
    storageWorks = false;
  }

  if (!storageWorks) {
    console.warn("Cookies / LocalStorage are blocked or private in this context. Deploying in-memory fallback storage...");
    const memStore = new Map<string, string>();
    const mockStorage: Storage = {
      getItem(key: string): string | null {
        return memStore.has(key) ? memStore.get(key) : null;
      },
      setItem(key: string, value: string): void {
        memStore.set(key, value);
      },
      removeItem(key: string): void {
        memStore.delete(key);
      },
      clear(): void {
        memStore.clear();
      },
      get length(): number {
        return memStore.size;
      },
      key(index: number): string | null {
        return Array.from(memStore.keys())[index] || null;
      }
    };
    try {
      Object.defineProperty(window, "localStorage", {
        value: mockStorage,
        writable: true,
        configurable: true
      });
    } catch (e) {
      console.error("Could not override window.localStorage directly", e);
    }
  }
})();

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Mark React as loaded and remove the emergency fallback error screen
(window as any).__reactAppLoaded = true;
const fallbackErrorEl = document.getElementById('fallback-error');
if (fallbackErrorEl) {
  fallbackErrorEl.remove();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
