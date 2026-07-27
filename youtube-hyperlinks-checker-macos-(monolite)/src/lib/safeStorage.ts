// Safe localStorage/sessionStorage adapter to prevent DOMException / SecurityError crashes inside sandboxed iframe previews.
// Some browsers block third-party cookies & third-party storage in sandboxed iframes (like Google AI Studio preview).
// This adapter automatically falls back to an in-memory storage dictionary if window.localStorage is blocked or unavailable.

if (typeof window !== "undefined" && !(window as any).__fallback_memory_storage) {
  (window as any).__fallback_memory_storage = {};
}

export const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch (e) {
      console.warn(`[Safe Storage] getItem failed for key "${key}" (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      return (window as any).__fallback_memory_storage[key] || null;
    }
    return null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] setItem failed for key "${key}" (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      (window as any).__fallback_memory_storage[key] = value;
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] removeItem failed for key "${key}" (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      delete (window as any).__fallback_memory_storage[key];
    }
  },
  clear: (): void => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.clear();
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] clear failed (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      (window as any).__fallback_memory_storage = {};
    }
  }
};

export const safeSessionStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        return window.sessionStorage.getItem(key);
      }
    } catch (e) {
      console.warn(`[Safe Storage] sessionStorage.getItem failed for key "${key}" (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      return (window as any).__fallback_memory_storage[key] || null;
    }
    return null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.setItem(key, value);
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] sessionStorage.setItem failed for key "${key}" (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      (window as any).__fallback_memory_storage[key] = value;
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem(key);
        return;
      }
    } catch (e) {
      console.warn(`[Safe Storage] sessionStorage.removeItem failed for key "${key}" (falling back to in-memory):`, e);
    }
    if (typeof window !== "undefined") {
      delete (window as any).__fallback_memory_storage[key];
    }
  }
};

